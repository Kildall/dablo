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

type Probe = { ok: boolean; json(): Promise<unknown> };

/** Normalise user input to a base URL, or throw INVALID_URL. */
function normalise(input: string): string {
  let s = input.trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(s) && !/^[^/]*:\d+(\/|$)/.test(s)) {
    // An explicit scheme: only http(s) is acceptable.
    if (!/^https?:\/\//i.test(s)) throw new Error("INVALID_URL");
  } else {
    s = `https://${s.replace(/^\/\//, "")}`;
  }
  s = s.replace(/\/+$/, "");
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    throw new Error("INVALID_URL");
  }
  if (u.username !== "" || u.password !== "") throw new Error("INVALID_URL");
  return s;
}

function isValidUrl(value: string): boolean {
  try {
    new URL(value);
    return true;
  } catch {
    return false;
  }
}

/** Server lifecycle: validation and CRUD, with all I/O injected. */
export class ServerManager {
  private store: ServerStore;
  private deps: ServerManagerDeps;

  constructor(store: ServerStore, deps: ServerManagerDeps) {
    this.store = store;
    this.deps = deps;
  }

  /** One request that fails with TIMEOUT or NETWORK_ERROR, never hangs. */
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
    try {
      return await Promise.race([
        this.deps
          .fetch(url, { signal: controller.signal })
          .catch((err: unknown) =>
            (err as Error | undefined)?.name === "AbortError"
              ? new Error("TIMEOUT")
              : new Error("NETWORK_ERROR"),
          ),
        timedOut,
      ]);
    } finally {
      clearTimeout(timer);
    }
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
    let res = await this.request(`${baseUrl}/api/`, timeoutMs);
    if (res instanceof Error && res.message === "TIMEOUT") throw res;
    if (res instanceof Error || !res.ok) {
      res = await this.request(`${baseUrl}/`, timeoutMs);
      if (res instanceof Error) throw res;
      if (!res.ok) throw new Error("NETWORK_ERROR");
    }

    let data: Record<string, unknown>;
    try {
      data = (await res.json()) as Record<string, unknown>;
    } catch {
      throw new Error("INVALID_RESPONSE");
    }
    if (
      typeof data !== "object" ||
      data === null ||
      typeof data.revolt !== "string" ||
      data.revolt.length === 0 ||
      typeof data.ws !== "string" ||
      !isValidUrl(data.ws) ||
      typeof data.features !== "object" ||
      data.features === null
    ) {
      throw new Error("INVALID_RESPONSE");
    }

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

  async isReachable(server: ServerEntry, timeoutMs = 5000): Promise<boolean> {
    const res = await this.request(`${server.baseUrl}/api/`, timeoutMs);
    return !(res instanceof Error) && res.ok;
  }
}
