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

/**
 * Fetches users that are not cached yet through one small queue, so a long
 * list cannot burst the users route. Every id is fetched at most once:
 * resolved, failed and in-flight ids are never requested again.
 */
export function createUserResolver(options: {
  isCached: (id: string) => boolean;
  fetch: (id: string) => Promise<unknown>;
  concurrency?: number;
  onError?: (id: string, error: unknown) => void;
}) {
  const limit = Math.max(1, options.concurrency ?? 2);
  const seen = new Set<string>();
  const started: string[] = [];
  const queue: string[] = [];
  let running = 0;

  function pump() {
    while (running < limit && queue.length > 0) {
      const id = queue.shift()!;
      started.push(id);
      running++;
      Promise.resolve()
        .then(() => options.fetch(id))
        .catch((error) => options.onError?.(id, error))
        .finally(() => {
          running--;
          pump();
        });
    }
  }

  return {
    /** Queue the ids that are neither cached nor already handled */
    request(ids: string[]) {
      for (const id of ids) {
        if (seen.has(id) || options.isCached(id)) continue;
        seen.add(id);
        queue.push(id);
      }
      pump();
    },
    /** Ids fetched so far, in order (for tests) */
    requested: () => [...started],
  };
}
