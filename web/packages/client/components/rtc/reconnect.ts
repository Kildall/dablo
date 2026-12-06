import { DisconnectReason } from "livekit-client";

/**
 * How often and how fast to retry a dropped voice call
 */
export interface ReconnectPolicy {
  maxAttempts: number;
  baseDelayMs: number;
  maxDelayMs: number;
}

export const RECONNECT_POLICY: ReconnectPolicy = {
  maxAttempts: 5,
  baseDelayMs: 1000,
  maxDelayMs: 16000,
};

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
 * The attempt count only goes back to zero through `succeeded()` or
 * `cancel()`, never through the path that retries, so a call that keeps
 * failing gives up after `maxAttempts`.
 */
export class Reconnector {
  #attempt: (n: number) => Promise<boolean>;
  #policy: ReconnectPolicy;
  #attempts = 0;
  #timer: ReturnType<typeof setTimeout> | undefined;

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
   * Attempts made or waiting since the last success or cancel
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
   * The call is connected again: start counting from zero
   */
  succeeded() {
    this.#attempts = 0;
  }

  /**
   * Drop any waiting attempt and start counting from zero
   */
  cancel() {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    this.#attempts = 0;
  }
}
