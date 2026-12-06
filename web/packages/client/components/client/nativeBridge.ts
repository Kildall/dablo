type DabloNative = {
  setBadgeCount?(count: number): void;
  flashFrame?(flash?: boolean): void;
};

function native(): DabloNative | undefined {
  return (window as unknown as { native?: DabloNative }).native;
}

/**
 * Set the desktop app badge count (no-op outside the desktop app)
 */
export function setDesktopBadge(count: number): void {
  native()?.setBadgeCount?.(count);
}

/**
 * Start or stop flashing the desktop window frame (no-op where unsupported)
 */
export function flashDesktopFrame(flash: boolean): void {
  native()?.flashFrame?.(flash);
}
