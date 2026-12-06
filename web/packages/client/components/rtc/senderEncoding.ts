import type { VideoEncoding } from "livekit-client";

/**
 * The part of an `RTCRtpSender` used to set a screen share's encoding
 */
type Sender = Pick<RTCRtpSender, "getParameters" | "setParameters">;

/**
 * Give the full-size layer of a screen share's send parameters the chosen
 * quality's encoding
 *
 * livekit-client recomputes a sender's encodings after a capture change
 * only when the capture size changed, and then skips the layers dynacast
 * has paused, so a frame-rate-only change, or a full-size layer paused at
 * that moment, kept the quality the share was published with. Simulcast
 * layers are ordered by increasing size (q, h, f), so the last encoding is
 * the full-size one, the one carrying the quality's own bitrate and frame
 * rate; the smaller layers are left to livekit.
 *
 * Firefox cannot pause a layer: livekit gives a paused one a token bitrate
 * instead and restores its own copy of the encodings when the layer is
 * resumed, so a paused layer is left alone there.
 *
 * @returns whether the parameters were changed
 */
export function applyEncodingToParameters(
  parameters: { encodings?: RTCRtpEncodingParameters[] },
  encoding: VideoEncoding,
  firefox: boolean,
): boolean {
  const top = parameters.encodings?.at(-1);
  if (!top || (firefox && top.active === false)) return false;

  const maxFramerate = encoding.maxFramerate ?? top.maxFramerate;
  if (
    top.maxBitrate === encoding.maxBitrate &&
    top.maxFramerate === maxFramerate
  ) {
    return false;
  }

  top.maxBitrate = encoding.maxBitrate;
  top.maxFramerate = maxFramerate;
  return true;
}

/**
 * Give a screen share's sender the chosen quality's encoding (see
 * `applyEncodingToParameters`). A share that has no sender yet, or a
 * browser refusing the parameters, keeps what livekit set: the failure is
 * logged, never thrown.
 *
 * @returns whether the sender's parameters were changed
 */
export async function applyScreenShareEncoding(
  track: { sender?: Sender },
  encoding: VideoEncoding,
): Promise<boolean> {
  const sender = track.sender;
  if (!sender) return false;

  try {
    const parameters = sender.getParameters();
    if (!applyEncodingToParameters(parameters, encoding, isFirefox())) {
      return false;
    }

    await sender.setParameters(parameters);
    return true;
  } catch (error) {
    console.warn("Could not apply the screen share's encoding", error);
    return false;
  }
}

/**
 * Whether the browser is Firefox, from its user agent
 */
function isFirefox() {
  return (
    typeof navigator !== "undefined" && /firefox/i.test(navigator.userAgent)
  );
}
