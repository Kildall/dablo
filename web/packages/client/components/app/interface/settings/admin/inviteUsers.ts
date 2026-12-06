import type { RegistrationInvite } from "@stoat/lib/dablo/types";

/** User ids are 26-character ULIDs (Crockford base32) */
const USER_ID = /^[0-9A-HJKMNP-TV-Z]{26}$/i;

/**
 * Whether a value is a user id. `created_by` can also be free text,
 * e.g. "CLI" for invites made with the admin CLI.
 */
export function isUserId(id: string): boolean {
  return USER_ID.test(id);
}

/**
 * Distinct user ids across creators and claimants of all invites,
 * in first-seen order. Non-user creators are skipped.
 */
export function collectUserIds(invites: RegistrationInvite[]): string[] {
  const ids = new Set<string>();
  for (const invite of invites) {
    if (isUserId(invite.created_by)) ids.add(invite.created_by);
    for (const claim of invite.claims) ids.add(claim.user_id);
  }
  return [...ids];
}

/**
 * Text to show for a creator or claimant: the user's name when known,
 * otherwise the raw id (also covers non-user creators such as "CLI").
 */
export function userLabel(
  id: string,
  nameOf: (id: string) => string | undefined,
): string {
  return (isUserId(id) ? nameOf(id) : undefined) ?? id;
}

const MIN_RETRY_MS = 250;
const MAX_RETRY_MS = 15_000;
const DEFAULT_RETRY_MS = 5_000;

/**
 * Milliseconds to wait before retrying if `error` is a rate-limit response.
 *
 * The API client rejects with the raw response body, and the server's 429
 * body is `{"retry_after": <ms until the bucket resets>}`. Returns undefined
 * for any other error.
 */
export function parseRetryAfter(error: unknown): number | undefined {
  let value: unknown = error;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (typeof value !== "object" || value === null) return undefined;

  const { retry_after, status } = value as {
    retry_after?: unknown;
    status?: unknown;
  };
  if (typeof retry_after === "number" && isFinite(retry_after)) {
    return Math.min(MAX_RETRY_MS, Math.max(MIN_RETRY_MS, retry_after));
  }
  return status === 429 ? DEFAULT_RETRY_MS : undefined;
}

/**
 * Fetches users that are not cached yet, sequentially and paced under the
 * server's `users` bucket (20 requests per 10 s window, shared with every
 * other `GET /users/<id>`): by default at most 15 requests per 10 s, leaving
 * headroom for the rest of the app. A 429 pauses the whole queue for the
 * server's `retry_after` and retries the same id (bounded); any other failure
 * is permanent. Every id is owned by the queue at most once, and ids added
 * later are served before the older backlog (the newest rows come first).
 */
export function createUserResolver(options: {
  isCached: (id: string) => boolean;
  fetch: (id: string) => Promise<unknown>;
  /** Requests started per window (server allows 20 per 10 s) */
  maxPerWindow?: number;
  windowMs?: number;
  /** Retries of a single id after a 429 */
  maxRetries?: number;
  /** Called once per id that could not be resolved */
  onError?: (id: string, error: unknown) => void;
}) {
  const maxPerWindow = Math.max(1, options.maxPerWindow ?? 15);
  const windowMs = options.windowMs ?? 10_000;
  const maxRetries = options.maxRetries ?? 3;

  const seen = new Set<string>();
  const retries = new Map<string, number>();
  const starts: number[] = [];
  let queue: string[] = [];
  let running = false;
  let disposed = false;
  let pausedUntil = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  function wakeIn(ms: number) {
    if (timer !== undefined) return;
    timer = setTimeout(
      () => {
        timer = undefined;
        pump();
      },
      Math.max(0, ms),
    );
  }

  function pump() {
    if (disposed || running) return;

    const now = Date.now();
    while (starts.length > 0 && starts[0] <= now - windowMs) starts.shift();

    // drop ids that reached the cache in the meantime
    while (queue.length > 0 && options.isCached(queue[0])) queue.shift();
    if (queue.length === 0) return;

    if (now < pausedUntil) return wakeIn(pausedUntil - now);
    if (starts.length >= maxPerWindow)
      return wakeIn(starts[0] + windowMs - now);

    const id = queue.shift()!;
    starts.push(now);
    running = true;

    Promise.resolve()
      .then(() => options.fetch(id))
      .catch((error) => {
        const wait = parseRetryAfter(error);
        const attempt = (retries.get(id) ?? 0) + 1;
        if (wait !== undefined && attempt <= maxRetries && !disposed) {
          retries.set(id, attempt);
          pausedUntil = Date.now() + wait;
          queue.unshift(id);
        } else {
          options.onError?.(id, error);
        }
      })
      .finally(() => {
        running = false;
        pump();
      });
  }

  return {
    /**
     * Queue ids (in display order) that are neither cached nor already
     * owned by the queue. They go ahead of the existing backlog.
     */
    request(ids: string[]) {
      if (disposed) return;
      const fresh = ids.filter((id) => {
        if (seen.has(id) || options.isCached(id)) return false;
        seen.add(id);
        return true;
      });
      queue = [...fresh, ...queue];
      pump();
    },
    /** Stop fetching (page unmounted) */
    dispose() {
      disposed = true;
      queue = [];
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
