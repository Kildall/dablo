declare interface ServerEntry {
  /** Unique identifier generated via crypto.randomUUID */
  id: string;
  /** Human-readable label, defaults to hostname */
  label: string;
  /** Base URL of the server */
  baseUrl: string;
  /** App URL from RevoltConfig.app or baseUrl */
  appUrl: string;
  /** Version string of the remote server */
  serverVersion: string;
  /** ISO 8601 timestamp of when the server was added */
  addedAt: string;
  /** ISO 8601 timestamp of the last successful connection */
  lastConnectedAt?: string;
  /** Whether the user has an active session on this server */
  hasSession: boolean;
}

declare interface ServerStoreSchema {
  servers: ServerEntry[];
  lastServerId: string | null;
  autoConnectServerId: string | null;
  switchHintShown?: boolean;
}

declare interface ServerSelectorAPI {
  listServers(): Promise<ServerEntry[]>;
  addServer(url: string): Promise<ServerEntry>;
  removeServer(id: string): Promise<void>;
  connectToServer(id: string): Promise<void>;
  getLastServerId(): Promise<string | null>;
  getAutoConnectServerId(): Promise<string | null>;
  setAutoConnect(id: string | null): Promise<void>;
  platform: string;
  minimise(): void;
  maximise(): void;
  close(): void;
}

declare interface Window {
  serverSelector?: ServerSelectorAPI;
}

declare type WindowView =
  | { kind: "selector"; error?: string; connecting?: string }
  | { kind: "chat"; url: string; partition?: string };
