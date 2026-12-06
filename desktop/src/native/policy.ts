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

export function isTrustedSender(
  frameUrl: string | null | undefined,
  isMainFrame: boolean,
  activeOrigin: string | null,
): boolean {
  return (
    isMainFrame && activeOrigin !== null && originOf(frameUrl) === activeOrigin
  );
}

function withoutQueryAndHash(url: string): string | null {
  try {
    const u = new URL(url);
    u.search = "";
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

/** True when the frame is the selector page itself (query and hash ignored). */
export function isSelectorSender(
  frameUrl: string | null | undefined,
  selectorFileUrl: string,
): boolean {
  if (typeof frameUrl !== "string") return false;
  const a = withoutQueryAndHash(frameUrl);
  const b = withoutQueryAndHash(selectorFileUrl);
  return a !== null && a === b;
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
