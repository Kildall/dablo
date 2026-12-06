import { Notification, app, ipcMain, net, session } from "electron";
import Store from "electron-store";

import { setBadgeCount } from "./badges";
import {
  isSelectorSender,
  isTrustedSender,
  resolveStartTarget,
} from "./policy";
import { ServerManager } from "./serverManager";
import {
  type KeyValue,
  SERVER_STORE_DEFAULTS,
  SERVER_STORE_NAME,
  ServerStore,
  partitionFor,
} from "./serverStore";
import {
  activeOrigin,
  currentView,
  mainWindow,
  selectorFileUrl,
  showView,
} from "./window";

function forcedUrl(): string | null {
  const { commandLine } = app;
  return commandLine.hasSwitch("force-server")
    ? commandLine.getSwitchValue("force-server")
    : null;
}

/**
 * Server to open instead of the selector (`--force-server=<url>`)
 */
export const FORCED_URL = forcedUrl();

// server list (1.1.13's `servers.json`) and its manager, set by initServers
let store: ServerStore;
let manager: ServerManager;

// the server the window is connected to, if any
let current: ServerEntry | null = null;

// guards against a second connect while one is being handled
let connecting = false;

// the start window being resolved (the auto-connect probe takes a while)
let starting: Promise<void> | undefined;

/**
 * Register a `server:*` handler that only the selector page may call
 */
function handleFromSelector(
  channel: string,
  handler: (event: Electron.IpcMainInvokeEvent, arg: unknown) => unknown,
) {
  ipcMain.handle(channel, (event, arg: unknown) => {
    if (!isSelectorSender(event.senderFrame?.url, selectorFileUrl())) {
      throw new Error("FORBIDDEN");
    }
    return handler(event, arg);
  });
}

function stringArg(value: unknown): string {
  if (typeof value !== "string") throw new Error("INVALID_INPUT");
  return value;
}

/**
 * Set up the server list and the selector's IPC (once, when ready)
 */
export function initServers() {
  const file = new Store({
    name: SERVER_STORE_NAME,
    defaults: { ...SERVER_STORE_DEFAULTS },
  });
  store = new ServerStore(file as never as KeyValue);
  manager = new ServerManager(store, {
    fetch: (url, init) => net.fetch(url, init),
    clearServerData: (id) =>
      session.fromPartition(partitionFor(id)).clearStorageData(),
    newId: () => crypto.randomUUID(),
    now: () => new Date(),
  });

  handleFromSelector("server:list", () => manager.listServers());
  handleFromSelector("server:add", (_event, url) =>
    manager.addServer(stringArg(url)),
  );
  handleFromSelector("server:remove", (_event, id) =>
    manager.removeServer(stringArg(id)),
  );
  handleFromSelector("server:connect", (event, id) => {
    const serverId = stringArg(id);
    // only the selector on screen connects, and only once
    if (
      connecting ||
      currentView.kind !== "selector" ||
      !mainWindow ||
      mainWindow.isDestroyed() ||
      event.sender.id !== mainWindow.webContents.id
    ) {
      return;
    }
    const server = manager.listServers().find((s) => s.id === serverId);
    if (!server) throw new Error("SERVER_NOT_FOUND");
    connectTo(server);
  });
  handleFromSelector("server:getLastServerId", () => store.getLastServerId());
  handleFromSelector("server:getAutoConnectServerId", () =>
    store.getAutoConnectServerId(),
  );
  handleFromSelector("server:setAutoConnect", (_event, id) =>
    manager.setAutoConnect(id === null ? null : stringArg(id)),
  );

  // the chat page's way back to the selector
  ipcMain.on("switchServer", (event) => {
    if (
      isTrustedSender(
        event.senderFrame?.url,
        event.senderFrame === event.sender.mainFrame,
        activeOrigin(),
      )
    ) {
      switchToSelector();
    }
  });
}

/**
 * Show what the app starts with: the forced server, the server the window
 * was connected to (macOS re-open), the auto-connect server if it answers,
 * else the selector. Never leaves the app without a window.
 */
export function openStartWindow(): Promise<void> {
  starting ??= openStart().finally(() => {
    starting = undefined;
  });
  return starting;
}

async function openStart() {
  try {
    const target = resolveStartTarget({
      forced: FORCED_URL,
      current,
      autoConnect: manager.getAutoConnectServer(),
    });

    if (target.kind === "forced") {
      showView({ kind: "chat", url: target.url });
    } else if (target.kind === "server") {
      if (target.probe && !(await manager.isReachable(target.server))) {
        showView({
          kind: "selector",
          error: `Could not connect to ${target.server.label}. The server may be unreachable.`,
        });
        return;
      }

      connectTo(target.server);
      if (target.probe && !store.getSwitchHintShown()) {
        showSwitchHint();
        store.setSwitchHintShown();
      }
    } else {
      showView({ kind: "selector" });
    }
  } catch (err) {
    console.error("Could not open the start window", err);
    showView({ kind: "selector" });
  }
}

/**
 * Tell the user once how to get back to the selector
 */
function showSwitchHint() {
  const keys = process.platform === "darwin" ? "Cmd+Shift+S" : "Ctrl+Shift+S";
  new Notification({
    title: "Stoat",
    body: `Press ${keys} to switch servers. Also in the tray menu.`,
    silent: true,
  }).show();
}

/**
 * Open a server's chat in its own session
 */
export function connectTo(server: ServerEntry) {
  if (connecting) return;
  connecting = true;
  try {
    current = manager.markConnected(server.id);
    showView({
      kind: "chat",
      url: server.appUrl,
      partition: partitionFor(server.id),
    });
  } finally {
    connecting = false;
  }
}

/**
 * Leave the chat for the server selector
 */
export function switchToSelector() {
  if (currentView.kind === "selector") return;
  current = null;
  setBadgeCount(0);
  showView({ kind: "selector" });
}

/**
 * Whether the window shows a chat it can leave for the selector
 */
export function canSwitchServer(): boolean {
  return currentView.kind === "chat";
}
