/**
 * Shared AudioContext singleton for volume boosting (volume > 1.0).
 *
 * Instead of each AudioTrack creating its own AudioContext when boosting,
 * all boosted tracks share this single context with individual GainNodes.
 * This stays well within browser AudioContext limits (typically 6).
 *
 * Audio pipeline per boosted track:
 *   MediaStreamTrack -> MediaStreamAudioSourceNode -> GainNode -> AudioContext.destination
 */
class BoostAudioContext {
  #context: AudioContext | null = null;
  #nodes = new Map<
    string,
    { gain: GainNode; source: MediaStreamAudioSourceNode }
  >();

  #ensureContext(): AudioContext {
    if (!this.#context || this.#context.state === "closed") {
      this.#context = new AudioContext();
    }
    return this.#context;
  }

  add(
    trackId: string,
    mediaStreamTrack: MediaStreamTrack,
    volume: number,
  ): GainNode {
    this.remove(trackId);

    const ctx = this.#ensureContext();
    const source = ctx.createMediaStreamSource(
      new MediaStream([mediaStreamTrack]),
    );
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(ctx.destination);

    this.#nodes.set(trackId, { gain, source });
    return gain;
  }

  setVolume(trackId: string, volume: number): void {
    const node = this.#nodes.get(trackId);
    if (node) {
      node.gain.gain.value = volume;
    }
  }

  remove(trackId: string): void {
    const node = this.#nodes.get(trackId);
    if (node) {
      node.source.disconnect();
      node.gain.disconnect();
      this.#nodes.delete(trackId);
    }
  }

  async setSinkId(deviceId: string): Promise<void> {
    if (this.#context && "setSinkId" in AudioContext.prototype) {
      await (
        this.#context as unknown as {
          setSinkId: (id: string) => Promise<void>;
        }
      )
        .setSinkId(deviceId)
        .catch(() => {});
    }
  }

  dispose(): void {
    for (const [id] of this.#nodes) {
      this.remove(id);
    }
    this.#context?.close();
    this.#context = null;
  }
}

export const boostAudioContext = new BoostAudioContext();
