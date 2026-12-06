import { originOf } from "./policy.ts";
import type { ServerStore } from "./serverStore.ts";

export type ServerManagerDeps = {
  fetch(
    url: string,
    init: { signal: AbortSignal },
  ): Promise<{ ok: boolean; json(): Promise<unknown> }>;
  clearServerData(id: string): Promise<void>;
  newId(): string;
  now(): Date;
  /** Per-request timeout of validateServer, default 10000. */
  timeoutMs?: number;
};

/** An answer; `data` is the JSON body of an ok one (NOT_JSON if unparsable). */
type Probe = { ok: boolean; data: unknown };

const NOT_JSON = Symbol("not json");

/** Normalise user input to a base URL, or throw INVALID_URL. */
function normalise(input: string): string {
  let s = input.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]*:\d+(\/|$)/.test(s)) {
    // An explicit scheme: only http(s) is acceptable.
    if (!/^https?:\/\//i.test(s)) throw new Error("INVALID_URL");
  } else {
    s = `https://${s.replace(/^\/\//, "")}`;
  }
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new Error("INVALID_URL");
  }
  if (u.username !== "" || u.password !== "") throw new Error("INVALID_URL");
  if (u.search !== "" || u.hash !== "") throw new Error("INVALID_URL");
  // lower-case scheme and host from the parser, path without trailing slashes
  return u.origin + u.pathname.replace(/\/+$/, "");
}

/**
 * Where a server's configuration may be, in the order tried: under `/api/`
 * when the user gave the site's address, at the root when they gave the API's.
 * Adding a server and the auto-connect probe both go through this.
 */
export function configUrls(baseUrl: string): [api: string, root: string] {
  return [`${baseUrl}/api/`, `${baseUrl}/`];
}

/** Waits after each failed auto-connect probe (30 s in all). */
export const RETRY_DELAYS_MS: readonly number[] = [
  1000, 2000, 4000, 8000, 15_000,
];

/** Time auto-connect may spend waiting before it gives up. */
export const RETRY_BUDGET_MS = 30_000;

export type RetryOptions = {
  /** One probe, given its timeout; true once the server answers. */
  attempt(timeoutMs: number): Promise<boolean>;
  /** True once the result no longer matters (the user went elsewhere). */
  cancelled?(): boolean;
  /** Called once, after the first failure, before the first wait. */
  onWaiting?(): void;
  delays?: readonly number[];
  budgetMs?: number;
  /** Longest single probe, default 5000. */
  attemptTimeoutMs?: number;
  sleep?(ms: number): Promise<void>;
  now?(): number;
};

/**
 * Probe until the server answers, waiting `delays` between failures and
 * giving up when they run out or the budget is spent (a probe that times
 * out uses the budget too). Always probes at least once.
 */
export async function probeWithRetry(
  o: RetryOptions,
): Promise<"reachable" | "unreachable" | "cancelled"> {
  const delays = o.delays ?? RETRY_DELAYS_MS;
  const budgetMs = o.budgetMs ?? RETRY_BUDGET_MS;
  const attemptTimeoutMs = o.attemptTimeoutMs ?? 5000;
  const now = o.now ?? (() => Date.now());
  const sleep =
    o.sleep ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
  const cancelled = () => o.cancelled?.() === true;

  const start = now();
  const left = () => budgetMs - (now() - start);
  for (let i = 0; ; i++) {
    // the last probe of a spent budget still gets a second
    const timeoutMs = Math.max(1000, Math.min(attemptTimeoutMs, left()));
    const reachable = await o.attempt(timeoutMs);
    if (cancelled()) return "cancelled";
    if (reachable) return "reachable";
    if (i >= delays.length || left() <= 0) return "unreachable";
    if (i === 0) o.onWaiting?.();
    await sleep(Math.min(delays[i], left()));
    if (cancelled()) return "cancelled";
  }
}

function isValidUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

type ServerConfig = {
  revolt: string;
  ws: string;
  features: object;
  app?: unknown;
};

/** Whether a JSON body is a Revolt/Stoat server's configuration. */
function isServerConfig(value: unknown): value is ServerConfig {
  if (typeof value !== "object" || value === null) return false;
  const data = value as Record<string, unknown>;
  return (
    typeof data.revolt === "string" &&
    data.revolt.length > 0 &&
    typeof data.ws === "string" &&
    isValidUrl(data.ws) &&
    typeof data.features === "object" &&
    data.features !== null
  );
}

/** Server lifecycle: validation and CRUD, with all I/O injected. */
export class ServerManager {
  private store: ServerStore;
  private deps: ServerManagerDeps;

  constructor(store: ServerStore, deps: ServerManagerDeps) {
    this.store = store;
    this.deps = deps;
  }

  /**
   * One request, body included, that fails with TIMEOUT or NETWORK_ERROR and
   * never hangs: the timeout covers the headers and the body read.
   */
  private async request(
    url: string,
    timeoutMs: number,
  ): Promise<Probe | Error> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<Error>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve(new Error("TIMEOUT"));
      }, timeoutMs);
    });
    const answer = this.deps
      .fetch(url, { signal: controller.signal })
      .then(async (res): Promise<Probe> => {
        if (!res.ok) return { ok: false, data: null };
        const data = await res.json().catch(() => NOT_JSON);
        return { ok: true, data };
      })
      .catch((err: unknown) =>
        (err as Error | undefined)?.name === "AbortError"
          ? new Error("TIMEOUT")
          : new Error("NETWORK_ERROR"),
      );
    try {
      return await Promise.race([answer, timedOut]);
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * The server's configuration answer: `/api/` first, then the root unless
   * `/api/` timed out. The one place that decides where a server is asked.
   */
  private async fetchConfig(
    baseUrl: string,
    timeoutMs: number,
  ): Promise<Probe | Error> {
    const [api, root] = configUrls(baseUrl);
    const res = await this.request(api, timeoutMs);
    if (res instanceof Error && res.message === "TIMEOUT") return res;
    if (!(res instanceof Error) && res.ok) return res;
    const atRoot = await this.request(root, timeoutMs);
    if (!(atRoot instanceof Error) && !atRoot.ok) {
      return new Error("NETWORK_ERROR");
    }
    return atRoot;
  }

  async validateServer(url: string): Promise<{
    baseUrl: string;
    appUrl: string;
    serverVersion: string;
    label: string;
  }> {
    const baseUrl = normalise(url);
    const origin = new URL(baseUrl).origin.toLowerCase();
    const duplicate = this.store
      .getServers()
      .some((s) => originOf(s.baseUrl)?.toLowerCase() === origin);
    if (duplicate) throw new Error("DUPLICATE_URL");

    const timeoutMs = this.deps.timeoutMs ?? 10_000;
    const res = await this.fetchConfig(baseUrl, timeoutMs);
    if (res instanceof Error) throw res;
    if (!isServerConfig(res.data)) throw new Error("INVALID_RESPONSE");
    const data = res.data;

    const app = typeof data.app === "string" ? data.app : null;
    return {
      baseUrl,
      appUrl: originOf(app) !== null ? (app as string) : baseUrl,
      serverVersion: data.revolt,
      label: new URL(baseUrl).hostname,
    };
  }

  async addServer(url: string): Promise<ServerEntry> {
    const { baseUrl, appUrl, serverVersion, label } =
      await this.validateServer(url);
    const entry: ServerEntry = {
      id: this.deps.newId(),
      label,
      baseUrl,
      appUrl,
      serverVersion,
      addedAt: this.deps.now().toISOString(),
      hasSession: false,
    };
    this.store.addServer(entry);
    return entry;
  }

  async removeServer(id: string): Promise<void> {
    this.store.removeServer(id);
    if (this.store.getLastServerId() === id) this.store.setLastServerId(null);
    if (this.store.getAutoConnectServerId() === id) {
      this.store.setAutoConnectServerId(null);
    }
    await this.deps.clearServerData(id);
  }

  listServers(): ServerEntry[] {
    return this.store.getServers();
  }

  /** The auto-connect server, or null when unset or stale (then cleared). */
  getAutoConnectServer(): ServerEntry | null {
    const id = this.store.getAutoConnectServerId();
    if (!id) return null;
    const server = this.store.getServers().find((s) => s.id === id);
    if (!server) {
      this.store.setAutoConnectServerId(null);
      return null;
    }
    return server;
  }

  setAutoConnect(id: string | null): void {
    if (id !== null && !this.store.getServers().some((s) => s.id === id)) {
      throw new Error("SERVER_NOT_FOUND");
    }
    this.store.setAutoConnectServerId(id);
  }

  markConnected(id: string): ServerEntry {
    const server = this.store.getServers().find((s) => s.id === id);
    if (!server) throw new Error("SERVER_NOT_FOUND");
    const lastConnectedAt = this.deps.now().toISOString();
    this.store.updateServer(id, { lastConnectedAt });
    this.store.setLastServerId(id);
    return { ...server, lastConnectedAt };
  }

  /**
   * Whether the server answers with its configuration now, asked the same
   * way as when it was added
   */
  async isReachable(server: ServerEntry, timeoutMs = 5000): Promise<boolean> {
    const res = await this.fetchConfig(server.baseUrl, timeoutMs);
    return !(res instanceof Error) && isServerConfig(res.data);
  }
}
