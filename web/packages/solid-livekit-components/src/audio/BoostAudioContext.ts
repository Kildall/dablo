/**
 * Shared AudioContext for volume boosting (volume > 1.0).
 *
 * All boosted tracks share one context with a GainNode each, which stays well
 * within the browser's limit on AudioContexts.
 *
 * Audio pipeline per boosted track:
 *   MediaStreamTrack -> MediaStreamAudioSourceNode -> GainNode -> destination
 *
 * The context is created lazily, so importing this module never touches the
 * Web Audio API (safe under SSR and in tests). It is closed when its last
 * boosted track is removed, so none stays open between calls.
 */

/** `AudioContext#setSinkId` is not part of every browser's or TS lib's typings. */
type SinkAudioContext = AudioContext & {
  setSinkId?: (sinkId: string) => Promise<void>
}

class BoostAudioContext {
  #context: AudioContext | null = null
  #sinkId: string | undefined
  /** Whether the live context was routed to a specific (non-default) device */
  #routed = false
  #nodes = new Map<string, { gain: GainNode; source: MediaStreamAudioSourceNode }>()

  /**
   * Route the live context to the stored output device. The default device needs no routing
   * unless the context was routed to a specific device before.
   */
  #applySink(context: AudioContext): Promise<void> {
    const sinkContext = context as SinkAudioContext
    const sinkId = !this.#sinkId || this.#sinkId === 'default' ? '' : this.#sinkId
    if (!sinkId && !this.#routed) {
      return Promise.resolve()
    }
    if (typeof sinkContext.setSinkId !== 'function') {
      console.warn('Browser does not support AudioContext#setSinkId')
      return Promise.resolve()
    }

    this.#routed = !!sinkId
    return sinkContext.setSinkId(sinkId).catch((error) => {
      console.warn('Failed to set the audio output device for boosted tracks', error)
    })
  }

  #ensureContext(): AudioContext {
    if (!this.#context || this.#context.state === 'closed') {
      this.#context = new AudioContext()
      this.#routed = false
      // issued before any source connects to it
      void this.#applySink(this.#context)
    }
    return this.#context
  }

  add(trackSid: string, track: MediaStreamTrack, volume: number): GainNode {
    // not remove(): replacing the only track must not close the context
    this.#disconnect(trackSid)

    const context = this.#ensureContext()
    // A boosted track's element is silent (volume 0), so a context that is not
    // running means no sound at all: browsers suspend one created without a
    // user gesture, or after an interruption
    if (context.state !== 'running') {
      void context.resume().catch(error => {
        console.warn('Failed to resume the audio context for boosted tracks', error)
      })
    }
    const source = context.createMediaStreamSource(new MediaStream([track]))
    const gain = context.createGain()
    gain.gain.value = volume
    source.connect(gain)
    gain.connect(context.destination)

    this.#nodes.set(trackSid, { gain, source })
    return gain
  }

  setVolume(trackSid: string, volume: number): void {
    const node = this.#nodes.get(trackSid)
    if (node) {
      node.gain.gain.value = volume
    }
  }

  #disconnect(trackSid: string): boolean {
    const node = this.#nodes.get(trackSid)
    if (!node) {
      return false
    }
    node.source.disconnect()
    node.gain.disconnect()
    this.#nodes.delete(trackSid)
    return true
  }

  /** Stop boosting a track; the context is closed with its last track. */
  remove(trackSid: string): void {
    if (this.#disconnect(trackSid) && this.#nodes.size === 0) {
      this.dispose()
    }
  }

  /** Remember the output device, and re-route the live context if there is one. */
  async setSinkId(deviceId: string): Promise<void> {
    this.#sinkId = deviceId
    if (this.#context && this.#context.state !== 'closed') {
      await this.#applySink(this.#context)
    }
  }

  /** Close the context; the stored output device is kept for the next one. */
  dispose(): void {
    for (const trackSid of [...this.#nodes.keys()]) {
      this.#disconnect(trackSid)
    }
    if (this.#context && this.#context.state !== 'closed') {
      void this.#context.close().catch(() => {})
    }
    this.#context = null
  }
}

export { BoostAudioContext }

export const boostAudioContext = new BoostAudioContext()
