import {
  RnnoiseWorkletNode,
  loadRnnoise,
} from "@sapphi-red/web-noise-suppressor";
import type { Track } from "livekit-client";
import type {
  AudioProcessorOptions,
  TrackProcessor,
} from "livekit-client/dist/src/room/track/processor/types";

// Vite static asset imports (resolved to URLs at build time)
import rnnoiseWasmPath from "@sapphi-red/web-noise-suppressor/rnnoise.wasm?url";
import rnnoiseWasmSimdPath from "@sapphi-red/web-noise-suppressor/rnnoise_simd.wasm?url";
import rnnoiseWorkletPath from "@sapphi-red/web-noise-suppressor/rnnoiseWorklet.js?url";

// Cache WASM binary across instances; invalidate on rejection so transient
// network errors don't permanently disable noise suppression.
let wasmBinaryPromise: Promise<ArrayBuffer> | null = null;

export class RNNoiseProcessor
  implements TrackProcessor<Track.Kind.Audio, AudioProcessorOptions>
{
  name = "rnnoise-processor";
  processedTrack?: MediaStreamTrack;

  #audioContext: AudioContext | null = null;
  #source: MediaStreamAudioSourceNode | null = null;
  #rnnoiseNode: RnnoiseWorkletNode | null = null;
  #destination: MediaStreamAudioDestinationNode | null = null;

  async init(opts: AudioProcessorOptions): Promise<void> {
    const { track } = opts;
    // LiveKit's Track.setMediaStreamTrack() calls processor.restart()
    // without passing audioContext. Fall back to the cached context from
    // the initial setProcessor() call so device switches don't break.
    const audioContext = opts.audioContext ?? this.#audioContext!;
    this.#audioContext = audioContext;

    // Load WASM binary (cached, with SIMD auto-detection)
    if (!wasmBinaryPromise) {
      wasmBinaryPromise = loadRnnoise({
        url: rnnoiseWasmPath,
        simdUrl: rnnoiseWasmSimdPath,
      }).catch((err) => {
        wasmBinaryPromise = null; // Allow retry on next attempt
        throw err;
      });
    }
    const wasmBinary = await wasmBinaryPromise;

    // Register worklet processor — always call addModule() since it is
    // cheap if already registered and must be called for a new context.
    await audioContext.audioWorklet.addModule(rnnoiseWorkletPath);

    // Create RNNoise worklet node
    this.#rnnoiseNode = new RnnoiseWorkletNode(audioContext, {
      wasmBinary,
      maxChannels: 1,
    });
    // Force mono downmix so stereo mics don't lose the right channel.
    this.#rnnoiseNode.channelCount = 1;
    this.#rnnoiseNode.channelCountMode = "explicit";

    // Wire up: source → rnnoise → destination
    const stream = new MediaStream([track]);
    this.#source = audioContext.createMediaStreamSource(stream);
    this.#destination = audioContext.createMediaStreamDestination();

    this.#source.connect(this.#rnnoiseNode);
    this.#rnnoiseNode.connect(this.#destination);

    this.processedTrack = this.#destination.stream.getAudioTracks()[0];
  }

  async restart(opts: AudioProcessorOptions): Promise<void> {
    await this.destroy();
    await this.init(opts);
  }

  async destroy(): Promise<void> {
    this.#rnnoiseNode?.destroy();
    this.#rnnoiseNode?.disconnect();
    this.#source?.disconnect();

    // Don't stop processedTrack here — LiveKit's internalStopProcessor
    // already stops it before calling destroy(), and stopping it early
    // can interfere with the sender track transition.
    this.processedTrack = undefined;

    this.#source = null;
    this.#rnnoiseNode = null;
    this.#destination = null;
  }
}
