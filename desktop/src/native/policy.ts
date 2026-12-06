/** Origin of an http(s) URL, or null for anything else. Never throws. */
export function originOf(url: string | null | undefined): string | null {
  if (typeof url !== "string" || url.length === 0) return null;
  try {
    const u = new URL(url);
    return u.protocol === "http:" || u.protocol === "https:" ? u.origin : null;
  } catch {
    return null;
  }
}

/** Permissions the active server's own page may use. */
export const GRANTED_PERMISSIONS: readonly string[] = [
  "media",
  "display-capture",
  "mediaKeySystem",
  "notifications",
  "clipboard-read",
  "clipboard-sanitized-write",
  "speaker-selection",
];

export function decidePermission(q: {
  permission: string;
  topOrigin: string | null;
  requestingOrigin: string | null;
  activeOrigin: string | null;
}): boolean {
  if (q.activeOrigin === null || q.topOrigin !== q.activeOrigin) return false;
  if (q.permission === "fullscreen") return true;
  return (
    GRANTED_PERMISSIONS.includes(q.permission) &&
    q.requestingOrigin === q.activeOrigin
  );
}

export function allowNavigation(
  targetUrl: string,
  activeOrigin: string | null,
): boolean {
  return activeOrigin !== null && originOf(targetUrl) === activeOrigin;
}

/**
 * Whether a redirect may be followed: in the main frame it is a navigation
 * to its target, so a 302 from the server's origin cannot leave that origin.
 * Frames embedded in the page may redirect freely.
 */
export function allowRedirect(
  targetUrl: string,
  isMainFrame: boolean,
  activeOrigin: string | null,
): boolean {
  return !isMainFrame || allowNavigation(targetUrl, activeOrigin);
}

export function isTrustedSender(
  frameUrl: string | null | undefined,
  isMainFrame: boolean,
  activeOrigin: string | null,
): boolean {
  return (
    isMainFrame && activeOrigin !== null && originOf(frameUrl) === activeOrigin
  );
}

function isFileUrl(url: string | null | undefined): boolean {
  return typeof url === "string" && url.startsWith("file:");
}

/**
 * Whether an IPC message may be acted on. "chat" channels belong to the
 * active server's page; "window" channels (minimise, maximise, close) also to
 * the selector page. Either way the sender is the main frame of the main
 * window, never another window, an embedded frame or a page of another origin.
 */
export function allowIpc(q: {
  audience: "chat" | "window";
  inMainWindow: boolean;
  isMainFrame: boolean;
  frameUrl: string | null | undefined;
  activeOrigin: string | null;
  selectorShown: boolean;
}): boolean {
  if (!q.inMainWindow || !q.isMainFrame) return false;
  if (isTrustedSender(q.frameUrl, true, q.activeOrigin)) return true;
  return (
    q.audience === "window" &&
    q.selectorShown &&
    q.activeOrigin === null &&
    isFileUrl(q.frameUrl)
  );
}

/**
 * Settings a server's page may change: the ones the web client's desktop
 * settings set (web `settings/user/Native.tsx`), all booleans. `firstLaunch`
 * and `windowState` belong to the app.
 */
export const PAGE_CONFIG_KEYS = [
  "minimiseToTray",
  "startMinimisedToTray",
  "customFrame",
  "discordRpc",
  "spellchecker",
  "hardwareAcceleration",
] as const;

export type PageConfigKey = (typeof PAGE_CONFIG_KEYS)[number];

/** The part of a page's `config` message that may be applied. */
export function pageConfigUpdate(
  input: unknown,
): Partial<Record<PageConfigKey, boolean>> {
  const update: Partial<Record<PageConfigKey, boolean>> = {};
  if (typeof input !== "object" || input === null) return update;
  for (const key of PAGE_CONFIG_KEYS) {
    if (!Object.hasOwn(input, key)) continue;
    const value = (input as Record<string, unknown>)[key];
    if (typeof value === "boolean") update[key] = value;
  }
  return update;
}

/**
 * The URL to hand to the system for a `window.open`, or null: only web
 * pages and mail addresses, never a local file or another app's scheme.
 */
export function externalUrl(url: unknown): string | null {
  if (typeof url !== "string") return null;
  let protocol: string;
  try {
    protocol = new URL(url).protocol;
  } catch {
    return null;
  }
  return ["http:", "https:", "mailto:"].includes(protocol) ? url : null;
}

/** At most `max` takes in any `windowMs` (a page cannot flood the system). */
export class RateLimit {
  private max: number;
  private windowMs: number;
  private taken: number[] = [];

  constructor(max: number, windowMs: number) {
    this.max = max;
    this.windowMs = windowMs;
  }

  /** True, and counted, if one more fits at time `now` (ms). */
  take(now: number): boolean {
    this.taken = this.taken.filter((t) => now - t < this.windowMs);
    if (this.taken.length >= this.max) return false;
    this.taken.push(now);
    return true;
  }
}

export function flashAction(
  flash: unknown,
  focused: boolean,
): "start" | "stop" | "none" {
  if (flash === false) return "stop";
  return focused ? "none" : "start";
}

export type StartTarget =
  | { kind: "forced"; url: string }
  | { kind: "server"; server: ServerEntry; probe: boolean }
  | { kind: "selector" };

export function resolveStartTarget(i: {
  forced: string | null;
  current: ServerEntry | null;
  autoConnect: ServerEntry | null;
}): StartTarget {
  if (i.forced) return { kind: "forced", url: i.forced };
  if (i.current) return { kind: "server", server: i.current, probe: false };
  if (i.autoConnect) {
    return { kind: "server", server: i.autoConnect, probe: true };
  }
  return { kind: "selector" };
}
