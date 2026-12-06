/**
 * Whether the browser can capture a screen or window to share
 */
export function isScreenShareSupported(): boolean {
  return typeof navigator.mediaDevices?.getDisplayMedia === "function";
}
