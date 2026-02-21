import Store from "electron-store";

/**
 * Persistence adapter for server list state using electron-store.
 * Stores data in a separate `servers.json` file.
 */
export class ServerStore {
  private store: Store;

  constructor() {
    this.store = new Store({
      name: "servers",
      defaults: {
        servers: [],
        lastServerId: null,
        autoConnectServerId: null,
      } as ServerStoreSchema,
    });
  }

  getServers(): ServerEntry[] {
    return (
      this.store as never as { get(k: string): ServerEntry[] }
    ).get("servers");
  }

  addServer(entry: ServerEntry): void {
    const servers = this.getServers();
    (
      this.store as never as { set(k: string, v: ServerEntry[]): void }
    ).set("servers", [...servers, entry]);
  }

  removeServer(id: string): void {
    const servers = this.getServers();
    (
      this.store as never as { set(k: string, v: ServerEntry[]): void }
    ).set("servers", servers.filter((s) => s.id !== id));
  }

  updateServer(id: string, partial: Partial<ServerEntry>): void {
    const servers = this.getServers();
    (
      this.store as never as { set(k: string, v: ServerEntry[]): void }
    ).set(
      "servers",
      servers.map((s) => (s.id === id ? { ...s, ...partial } : s)),
    );
  }

  getLastServerId(): string | null {
    return (
      this.store as never as { get(k: string): string | null }
    ).get("lastServerId");
  }

  setLastServerId(id: string | null): void {
    (
      this.store as never as { set(k: string, v: string | null): void }
    ).set("lastServerId", id);
  }

  getAutoConnectServerId(): string | null {
    return (
      this.store as never as { get(k: string): string | null }
    ).get("autoConnectServerId");
  }

  setAutoConnectServerId(id: string | null): void {
    (
      this.store as never as { set(k: string, v: string | null): void }
    ).set("autoConnectServerId", id);
  }
}

let _serverStore: ServerStore | null = null;

export function getServerStore(): ServerStore {
  if (_serverStore === null) {
    _serverStore = new ServerStore();
  }
  return _serverStore;
}
