import { DisconnectReason } from "livekit-client";

/**
 * How often and how fast to retry a dropped voice call
 */
export interface ReconnectPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
  /**
   * How long a reconnected call must stay connected before the attempts are
   * counted from zero again
   */
  stableMs: number;
}

export const RECONNECT_POLICY: ReconnectPolicy = {
  maxAttempts: 5,
  baseDelayMs: 1000,
  maxDelayMs: 16000,
  stableMs: 30000,
};

/**
 * Longest a reconnect attempt waits for each request it makes before
 * connecting (the latency probe, the token)
 */
export const RECONNECT_STEP_TIMEOUT_MS = 10000;

/**
 * Run a request, rejecting if it has not settled within the limit. The
 * request gets a signal that aborts when the limit passes.
 * @param run Start the request
 * @param ms Limit in milliseconds; none when left out
 */
export function withTimeout<T>(
  run: (signal: AbortSignal) => Promise<T>,
  ms?: number,
): Promise<T> {
  const controller = new AbortController();
  if (ms === undefined) return run(controller.signal);

  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      const error = new Error(`Timed out after ${ms} ms`);
      controller.abort(error);
      reject(error);
    }, ms);
  });

  return Promise.race([run(controller.signal), timeout]).finally(() =>
    clearTimeout(timer),
  );
}

/**
 * Delay before the given attempt (1-based): doubles from the base delay up
 * to the maximum, i.e. 1, 2, 4, 8, 16 seconds
 */
export function reconnectDelay(
  attempt: number,
  policy: ReconnectPolicy = RECONNECT_POLICY,
) {
  return Math.min(policy.baseDelayMs * 2 ** (attempt - 1), policy.maxDelayMs);
}

/**
 * Whether a room that disconnected for this reason should be rebuilt;
 * not when the user left, was kicked or replaced, or the room is gone
 */
export function shouldReconnect(reason: DisconnectReason | undefined) {
  switch (reason) {
    case DisconnectReason.CLIENT_INITIATED:
    case DisconnectReason.DUPLICATE_IDENTITY:
    case DisconnectReason.PARTICIPANT_REMOVED:
    case DisconnectReason.ROOM_DELETED:
    case DisconnectReason.USER_REJECTED:
      return false;
    default:
      return true;
  }
}

/**
 * Runs reconnect attempts with capped exponential backoff.
 *
 * The attempt count only goes back to zero through `cancel()`, or once the
 * call has stayed connected for `stableMs` after `succeeded()`; never
 * through the path that retries. So a call that keeps failing, or that
 * connects and drops again every time, gives up after `maxAttempts`.
 */
export class Reconnector {
  #attempt: (n: number) => Promise<boolean>;
  #policy: ReconnectPolicy;
  #attempts = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;
  #stableTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * @param attempt Make attempt `n`, resolving `true` when the room connected
   * @param policy Attempt limit and backoff delays
   */
  constructor(
    attempt: (n: number) => Promise<boolean>,
    policy: ReconnectPolicy = RECONNECT_POLICY,
  ) {
    this.#attempt = attempt;
    this.#policy = policy;
  }

  /**
   * Attempts made or waiting since the last stable connection or cancel
   */
  get attempts() {
    return this.#attempts;
  }

  /**
   * Whether an attempt is waiting for its backoff delay
   */
  get pending() {
    return this.#timer !== undefined;
  }

  /**
   * Run the next attempt after its backoff delay. Does nothing while an
   * attempt is already waiting, so a failure reported twice counts once.
   * @returns false when every attempt has been used up
   */
  schedule(): boolean {
    if (this.pending) return true;

    // dropped again before the connection proved stable: keep counting
    clearTimeout(this.#stableTimer);
    this.#stableTimer = undefined;

    if (this.#attempts >= this.#policy.maxAttempts) return false;

    const n = ++this.#attempts;
    const delay = reconnectDelay(n, this.#policy);
    this.#timer = setTimeout(() => this.#run(n), delay);

    return true;
  }

  /**
   * Make attempt `n` now that its delay has passed
   */
  async #run(n: number) {
    this.#timer = undefined;
    const connected = await this.#attempt(n).catch(() => false);
    if (connected) this.succeeded();
  }

  /**
   * The call is connected again: count from zero once it has stayed
   * connected for `stableMs`, that is unless `schedule()` is called first
   */
  succeeded() {
    if (this.#attempts === 0) return;

    clearTimeout(this.#stableTimer);
    this.#stableTimer = setTimeout(() => {
      this.#stableTimer = undefined;
      this.#attempts = 0;
    }, this.#policy.stableMs);
  }

  /**
   * Drop any waiting attempt and start counting from zero
   */
  cancel() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    clearTimeout(this.#stableTimer);
    this.#stableTimer = undefined;
    this.#attempts = 0;
  }
}
