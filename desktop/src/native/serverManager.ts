import { randomUUID } from "crypto";

import { ipcMain, net, session } from "electron";

import { ServerStore } from "./serverStore";

/**
 * Manages server lifecycle: validation, CRUD, and IPC handler registration.
 */
export class ServerManager {
  private store: ServerStore;

  constructor(store: ServerStore) {
    this.store = store;
  }

  /**
   * Validate a server URL by probing its API endpoint.
   * Returns normalized URLs, server version, and label.
   */
  async validateServer(url: string): Promise<{
    baseUrl: string;
    appUrl: string;
    serverVersion: string;
    label: string;
  }> {
    // Normalize URL: prepend https:// if no protocol, strip trailing slashes
    let normalized = url.trim();
    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }
    normalized = normalized.replace(/\/+$/, "");

    // Check for duplicates
    const existing = this.store.getServers();
    const isDuplicate = existing.some((s) => s.baseUrl === normalized);
    if (isDuplicate) {
      throw new Error("DUPLICATE_URL");
    }

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);

    let data: Record<string, unknown>;

    try {
      const apiUrl = `${normalized}/api/`;
      let response: Response;

      try {
        response = await net.fetch(apiUrl, {
          signal: controller.signal,
        });
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          throw new Error("TIMEOUT");
        }
        // Fall back to root
        try {
          response = await net.fetch(`${normalized}/`, {
            signal: controller.signal,
          });
        } catch (fallbackErr) {
          if ((fallbackErr as Error).name === "AbortError") {
            throw new Error("TIMEOUT");
          }
          throw new Error("NETWORK_ERROR");
        }
      }

      if (!response.ok) {
        // Fall back to root on non-2xx from /api/
        try {
          const fallback = await net.fetch(`${normalized}/`, {
            signal: controller.signal,
          });
          data = (await fallback.json()) as Record<string, unknown>;
        } catch {
          throw new Error("NETWORK_ERROR");
        }
      } else {
        data = (await response.json()) as Record<string, unknown>;
      }
    } finally {
      clearTimeout(timeout);
    }

    // Validate required fields
    if (
      typeof data.revolt !== "string" ||
      data.revolt.length === 0 ||
      typeof data.ws !== "string" ||
      !isValidUrl(data.ws) ||
      typeof data.features !== "object" ||
      data.features === null
    ) {
      throw new Error("INVALID_RESPONSE");
    }

    const appUrl =
      typeof data.app === "string" && data.app.length > 0
        ? data.app
        : normalized;

    const label = new URL(normalized).hostname;

    return {
      baseUrl: normalized,
      appUrl,
      serverVersion: data.revolt,
      label,
    };
  }

  /**
   * Validate and persist a new server entry.
   */
  async addServer(url: string): Promise<ServerEntry> {
    const { baseUrl, appUrl, serverVersion, label } =
      await this.validateServer(url);

    const entry: ServerEntry = {
      id: randomUUID(),
      label,
      baseUrl,
      appUrl,
      serverVersion,
      addedAt: new Date().toISOString(),
      hasSession: false,
    };

    this.store.addServer(entry);
    return entry;
  }

  /**
   * Remove a server and clear its persisted session data.
   */
  async removeServer(id: string): Promise<void> {
    this.store.removeServer(id);
    await session.fromPartition(`persist:server-${id}`).clearStorageData();
  }

  /**
   * Return all persisted server entries.
   */
  listServers(): ServerEntry[] {
    return this.store.getServers();
  }

  /**
   * Update connection metadata and invoke the onConnect callback.
   */
  async connectToServer(
    id: string,
    onConnect: (server: ServerEntry) => Promise<void>,
  ): Promise<void> {
    const servers = this.store.getServers();
    const server = servers.find((s) => s.id === id);

    if (!server) {
      throw new Error(`Server not found: ${id}`);
    }

    this.store.updateServer(id, {
      lastConnectedAt: new Date().toISOString(),
    });
    this.store.setLastServerId(id);

    await onConnect(server);
  }

  /**
   * Register IPC handlers for server management.
   * NOTE: This method is defined but not called in Sprint 1.
   * It will be wired up in Sprint 2.
   */
  registerIpcHandlers(
    onConnect: (server: ServerEntry) => Promise<void>,
  ): void {
    ipcMain.handle("server:list", () => this.listServers());

    ipcMain.handle("server:add", (_event, url: string) =>
      this.addServer(url),
    );

    ipcMain.handle("server:remove", (_event, id: string) =>
      this.removeServer(id),
    );

    ipcMain.handle("server:connect", (_event, id: string) =>
      this.connectToServer(id, onConnect),
    );

    ipcMain.handle("server:getLastServerId", () =>
      this.store.getLastServerId(),
    );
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
