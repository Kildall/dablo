/**
 * An audio element that may be able to pick its output device
 * (`setSinkId` is not available in every browser)
 */
type SinkCapableAudio = HTMLAudioElement & {
  setSinkId?: (sinkId: string) => Promise<void>;
};

/**
 * Route an audio element to the selected output device before it plays.
 * Never rejects: playing on the default device beats not playing at all.
 *
 * @param node Audio element to route
 * @param deviceId Selected output device, if any
 */
export async function routeToOutputDevice(
  node: HTMLAudioElement,
  deviceId: string | undefined,
): Promise<void> {
  const target = node as SinkCapableAudio;
  if (!deviceId || deviceId === "default" || !target.setSinkId) return;

  try {
    await target.setSinkId(deviceId);
  } catch (error) {
    console.warn("Could not route sound to the output device", error);
  }
}
