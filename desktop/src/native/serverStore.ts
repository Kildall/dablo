import { originOf } from "./policy.ts";

/** Minimal key/value surface of electron-store, injected for testability. */
export interface KeyValue {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
}

/** electron-store file name: keeps 1.1.13's `servers.json`. */
export const SERVER_STORE_NAME = "servers";

export const SERVER_STORE_DEFAULTS: ServerStoreSchema = {
  servers: [],
  lastServerId: null,
  autoConnectServerId: null,
};

/** Session partition of a server; unchanged from 1.1.13. */
export function partitionFor(id: string): string {
  return `persist:server-${id}`;
}

function isEntry(value: unknown): value is ServerEntry {
  if (typeof value !== "object" || value === null) return false;
  const e = value as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    originOf(e.appUrl as string) !== null &&
    originOf(e.baseUrl as string) !== null
  );
}

export class ServerStore {
  private kv: KeyValue;

  constructor(kv: KeyValue) {
    this.kv = kv;
  }

  getServers(): ServerEntry[] {
    const value = this.kv.get("servers");
    return Array.isArray(value) ? value.filter(isEntry) : [];
  }

  addServer(entry: ServerEntry): void {
    this.kv.set("servers", [...this.getServers(), entry]);
  }

  removeServer(id: string): void {
    this.kv.set(
      "servers",
      this.getServers().filter((s) => s.id !== id),
    );
  }

  updateServer(id: string, partial: Partial<ServerEntry>): void {
    this.kv.set(
      "servers",
      this.getServers().map((s) => (s.id === id ? { ...s, ...partial } : s)),
    );
  }

  getLastServerId(): string | null {
    return this.idOf("lastServerId");
  }

  setLastServerId(id: string | null): void {
    this.kv.set("lastServerId", id);
  }

  getAutoConnectServerId(): string | null {
    return this.idOf("autoConnectServerId");
  }

  setAutoConnectServerId(id: string | null): void {
    this.kv.set("autoConnectServerId", id);
  }

  getSwitchHintShown(): boolean {
    return this.kv.get("switchHintShown") === true;
  }

  setSwitchHintShown(): void {
    this.kv.set("switchHintShown", true);
  }

  private idOf(key: string): string | null {
    const value = this.kv.get(key);
    return typeof value === "string" ? value : null;
  }
}
