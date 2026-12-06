import { afterEach, describe, expect, test, vi } from "vitest";

import { routeToOutputDevice } from "./soundOutput";

/**
 * Build a stand-in for an audio element
 *
 * @param setSinkId Implementation of `setSinkId`, or none for old browsers
 * @returns The fake element
 */
function fakeNode(setSinkId?: (sinkId: string) => Promise<void>) {
  return { setSinkId } as unknown as HTMLAudioElement;
}

describe("routeToOutputDevice", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("sets the sink before playing", async () => {
    const setSinkId = vi.fn(async () => undefined);

    await routeToOutputDevice(fakeNode(setSinkId), "spk");

    expect(setSinkId).toHaveBeenCalledTimes(1);
    expect(setSinkId).toHaveBeenCalledWith("spk");
  });

  test("skips default and empty ids", async () => {
    const setSinkId = vi.fn(async () => undefined);
    const node = fakeNode(setSinkId);

    await routeToOutputDevice(node, undefined);
    await routeToOutputDevice(node, "");
    await routeToOutputDevice(node, "default");

    expect(setSinkId).not.toHaveBeenCalled();
  });

  test("a rejected setSinkId still resolves", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const setSinkId = vi.fn(() =>
      Promise.reject(new DOMException("gone", "NotFoundError")),
    );

    await expect(
      routeToOutputDevice(fakeNode(setSinkId), "spk"),
    ).resolves.toBeUndefined();
    expect(setSinkId).toHaveBeenCalledWith("spk");
  });

  test("browsers without setSinkId are left alone", async () => {
    await expect(
      routeToOutputDevice(fakeNode(), "spk"),
    ).resolves.toBeUndefined();
  });
});
