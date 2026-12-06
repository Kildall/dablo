import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { BoostAudioContext } from "../../../solid-livekit-components/src/audio/BoostAudioContext";

/**
 * Stand-in for a Web Audio node: remembers what it was connected to
 */
class FakeNode {
  disconnect = vi.fn();
  connect = vi.fn();
  gain = { value: 1 };
}

/**
 * Stand-in for an AudioContext that records output device changes and the
 * nodes created from it
 */
class FakeAudioContext {
  static instances: FakeAudioContext[] = [];

  state = "running";
  destination = {};
  sinkIds: string[] = [];
  sources: FakeNode[] = [];
  gains: FakeNode[] = [];
  close = vi.fn(async () => {
    this.state = "closed";
  });

  /**
   * Construct a context and remember it for the assertions
   */
  constructor() {
    FakeAudioContext.instances.push(this);
  }

  /**
   * Record the chosen output device
   */
  async setSinkId(sinkId: string) {
    this.sinkIds.push(sinkId);
  }

  /**
   * Create a source node
   */
  createMediaStreamSource() {
    const node = new FakeNode();
    this.sources.push(node);
    return node;
  }

  /**
   * Create a gain node
   */
  createGain() {
    const node = new FakeNode();
    this.gains.push(node);
    return node;
  }
}

/**
 * Stand-in for a MediaStream
 */
class FakeMediaStream {
  tracks: unknown[];

  /**
   * Construct a stream from tracks
   */
  constructor(tracks: unknown[]) {
    this.tracks = tracks;
  }
}

/**
 * A stand-in media track
 */
function fakeTrack() {
  return {} as MediaStreamTrack;
}

describe("BoostAudioContext", () => {
  beforeEach(() => {
    FakeAudioContext.instances = [];
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("MediaStream", FakeMediaStream);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  test("a sink chosen before any boosted track exists is applied when the context is created", async () => {
    const b = new BoostAudioContext();
    await b.setSinkId("speaker-2");
    b.add("t1", fakeTrack(), 2);

    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].sinkIds).toEqual(["speaker-2"]);
  });

  test("the default device is not applied", async () => {
    const b = new BoostAudioContext();
    await b.setSinkId("default");
    b.add("t1", fakeTrack(), 2);
    await b.setSinkId("");

    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].sinkIds).toEqual([]);
  });

  test("returning to the default device re-routes a live context", async () => {
    const b = new BoostAudioContext();
    await b.setSinkId("speaker-2");
    b.add("t1", fakeTrack(), 2);
    await b.setSinkId("default");
    await b.setSinkId("speaker-3");
    await b.setSinkId("");

    expect(FakeAudioContext.instances[0].sinkIds).toEqual([
      "speaker-2",
      "",
      "speaker-3",
      "",
    ]);
  });

  test("a rejected setSinkId is logged and does not throw", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    vi.spyOn(FakeAudioContext.prototype, "setSinkId").mockRejectedValue(
      new Error("denied"),
    );
    const b = new BoostAudioContext();
    await b.setSinkId("speaker-2");

    expect(() => b.add("t1", fakeTrack(), 2)).not.toThrow();
    await expect(b.setSinkId("speaker-3")).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalled();
  });

  test("adding the same sid again replaces its nodes", () => {
    const b = new BoostAudioContext();
    b.add("t1", fakeTrack(), 2);
    b.add("t1", fakeTrack(), 3);

    const ctx = FakeAudioContext.instances[0];
    expect(ctx.sources[0].disconnect).toHaveBeenCalledTimes(1);
    expect(ctx.gains[0].disconnect).toHaveBeenCalledTimes(1);
    expect(ctx.sources).toHaveLength(2);
    expect(ctx.sources[1].disconnect).not.toHaveBeenCalled();
  });

  test("all boosted tracks share one context", () => {
    const b = new BoostAudioContext();
    b.add("t1", fakeTrack(), 2);
    b.add("t2", fakeTrack(), 3);

    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(
      FakeAudioContext.instances[0].gains.map((g) => g.gain.value),
    ).toEqual([2, 3]);
  });

  test("remove disconnects that track's nodes only", () => {
    const b = new BoostAudioContext();
    b.add("t1", fakeTrack(), 2);
    b.add("t2", fakeTrack(), 2);
    b.remove("t1");

    const ctx = FakeAudioContext.instances[0];
    expect(ctx.sources[0].disconnect).toHaveBeenCalledTimes(1);
    expect(ctx.gains[0].disconnect).toHaveBeenCalledTimes(1);
    expect(ctx.sources[1].disconnect).not.toHaveBeenCalled();
    expect(ctx.gains[1].disconnect).not.toHaveBeenCalled();
    expect(ctx.close).not.toHaveBeenCalled();
  });

  test("changing the sink later re-routes the live context", async () => {
    const b = new BoostAudioContext();
    await b.setSinkId("speaker-1");
    b.add("t1", fakeTrack(), 2);
    await b.setSinkId("speaker-2");

    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(FakeAudioContext.instances[0].sinkIds).toEqual([
      "speaker-1",
      "speaker-2",
    ]);
  });

  test("dispose closes the context and a later add creates a new one with the stored sink", async () => {
    const b = new BoostAudioContext();
    await b.setSinkId("speaker-2");
    b.add("t1", fakeTrack(), 2);
    b.dispose();

    expect(FakeAudioContext.instances[0].close).toHaveBeenCalledTimes(1);

    b.add("t1", fakeTrack(), 2);

    expect(FakeAudioContext.instances).toHaveLength(2);
    expect(FakeAudioContext.instances[1].sinkIds).toEqual(["speaker-2"]);
  });
});
