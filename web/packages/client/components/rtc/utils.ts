/**
 * Detect if the browser supports system audio capture during screen sharing.
 * Only Chromium-based browsers on Windows/ChromeOS support this.
 */
export function isSystemAudioCaptureSupported(): boolean {
  const isChromium = !!navigator.userAgent.match(/Chrome\/\d+/);
  const isWindows = navigator.platform.startsWith("Win");
  const isChromeOS = /\bCrOS\b/.test(navigator.userAgent);
  const isElectron =
    typeof window !== "undefined" && "native" in window;

  return isChromium && (isWindows || isChromeOS || isElectron);
}

/**
 * Detect if the browser supports screen sharing via getDisplayMedia.
 */
export function isScreenShareSupported(): boolean {
  return typeof navigator?.mediaDevices?.getDisplayMedia === "function";
}
