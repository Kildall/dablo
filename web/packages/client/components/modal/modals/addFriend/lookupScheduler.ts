export type LookupState<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "found"; user: T }
  | { status: "not_found" }
  | { status: "error"; error: unknown };

/**
 * Whether the inputs are complete enough to look a user up
 */
export function isLookupReady(username: string, discriminator: string) {
  return username.trim().length > 0 && /^\d{4}$/.test(discriminator);
}

/**
 * Debounced user lookup which drops stale responses
 */
export function createLookupScheduler<T>(opts: {
  lookup: (username: string, discriminator: string) => Promise<T | undefined>;
  onState: (state: LookupState<T>) => void;
  delayMs?: number;
}) {
  const delayMs = opts.delayMs ?? 300;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let latest = 0;

  function cancelTimer() {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  return {
    update(username: string, discriminator: string) {
      cancelTimer();
      const id = ++latest;

      if (!isLookupReady(username, discriminator)) {
        opts.onState({ status: "idle" });
        return;
      }

      opts.onState({ status: "loading" });
      timer = setTimeout(() => {
        timer = undefined;
        opts
          .lookup(username, discriminator)
          .then(
            (user): LookupState<T> =>
              user === undefined
                ? { status: "not_found" }
                : { status: "found", user },
            (error): LookupState<T> => ({ status: "error", error }),
          )
          .then((state) => {
            if (id === latest) opts.onState(state);
          });
      }, delayMs);
    },

    dispose() {
      cancelTimer();
      latest++;
    },
  };
}
