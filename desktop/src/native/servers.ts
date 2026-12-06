import { Notification, app, ipcMain, net, session } from "electron";
import Store from "electron-store";

import { setBadgeCount } from "./badges";
import { isTrustedSender, resolveStartTarget } from "./policy";
import { ServerManager } from "./serverManager";
import {
  type KeyValue,
  SERVER_STORE_DEFAULTS,
  SERVER_STORE_NAME,
  ServerStore,
  partitionFor,
} from "./serverStore";
import { activeOrigin, currentView, mainWindow, showView } from "./window";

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

// set when `servers.json` cannot be read; the file is then left untouched
// and the selector's calls fail with STORE_UNAVAILABLE
let storeUnavailable = false;
const UNAVAILABLE: KeyValue = {
  get: () => undefined,
  set: () => {
    throw new Error("STORE_UNAVAILABLE");
  },
};

// the server the window is connected to, if any
let current: ServerEntry | null = null;

// the start window being resolved (the auto-connect probe takes a while)
let starting: Promise<void> | undefined;

/**
 * Whether an IPC call comes from the selector page shown in the main window
 *
 * Checked by identity rather than by comparing URL text, which can differ
 * from Chromium's spelling of the install path.
 */
function fromSelector(event: Electron.IpcMainInvokeEvent): boolean {
  if (
    currentView.kind !== "selector" ||
    !mainWindow ||
    mainWindow.isDestroyed()
  ) {
    return false;
  }
  const { webContents } = mainWindow;
  const frame = event.senderFrame;
  return (
    event.sender.id === webContents.id &&
    frame !== null &&
    frame === webContents.mainFrame &&
    frame.url.startsWith("file:")
  );
}

/**
 * Register a `server:*` handler that only the selector page may call
 */
function handleFromSelector(
  channel: string,
  handler: (arg: unknown) => unknown,
) {
  ipcMain.handle(channel, (event, arg: unknown) => {
    if (!fromSelector(event)) throw new Error("FORBIDDEN");
    if (storeUnavailable) throw new Error("STORE_UNAVAILABLE");
    return handler(arg);
  });
}

function stringArg(value: unknown): string {
  if (typeof value !== "string") throw new Error("INVALID_INPUT");
  return value;
}

/**
 * Open the server list, or a stand-in that fails every write if it cannot
 * be read (never overwriting the user's file)
 */
function openServerList(): KeyValue {
  try {
    const file = new Store({
      name: SERVER_STORE_NAME,
      defaults: { ...SERVER_STORE_DEFAULTS },
    });
    return file as never as KeyValue;
  } catch (err) {
    console.error("Could not read the server list", err);
    storeUnavailable = true;
    return UNAVAILABLE;
  }
}

/**
 * Set up the server list and the selector's IPC (once, when ready)
 */
export function initServers() {
  store = new ServerStore(openServerList());
  manager = new ServerManager(store, {
    fetch: (url, init) => net.fetch(url, init),
    clearServerData: (id) =>
      session.fromPartition(partitionFor(id)).clearStorageData(),
    newId: () => crypto.randomUUID(),
    now: () => new Date(),
  });

  handleFromSelector("server:list", () => manager.listServers());
  handleFromSelector("server:add", (url) => manager.addServer(stringArg(url)));
  handleFromSelector("server:remove", (id) =>
    manager.removeServer(stringArg(id)),
  );
  // a second connect from the same page finds the chat on screen (FORBIDDEN)
  handleFromSelector("server:connect", (id) => {
    const serverId = stringArg(id);
    const server = manager.listServers().find((s) => s.id === serverId);
    if (!server) throw new Error("SERVER_NOT_FOUND");
    connectTo(server);
  });
  handleFromSelector("server:getLastServerId", () => store.getLastServerId());
  handleFromSelector("server:getAutoConnectServerId", () =>
    store.getAutoConnectServerId(),
  );
  handleFromSelector("server:setAutoConnect", (id) =>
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
  const before = mainWindow;
  try {
    const target = resolveStartTarget({
      forced: FORCED_URL,
      current,
      autoConnect: manager.getAutoConnectServer(),
    });

    if (target.kind === "forced") {
      showView({ kind: "chat", url: target.url });
    } else if (target.kind === "server") {
      const reachable =
        !target.probe || (await manager.isReachable(target.server));
      // the user connected somewhere while the probe ran: keep that
      if (mainWindow !== before && currentView.kind === "chat") return;
      if (!reachable) {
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
  current = manager.markConnected(server.id);
  showView({
    kind: "chat",
    url: server.appUrl,
    partition: partitionFor(server.id),
  });
}

/**
 * Leave the chat for the server selector
 */
export function switchToSelector() {
  if (currentView.kind === "selector") return;
  current = null;
  setBadgeCount(0);
  // visible and focused even when asked from the tray while hidden
  showView({ kind: "selector" }, true);
  mainWindow.focus();
}

/**
 * Whether the window shows a chat it can leave for the selector
 */
export function canSwitchServer(): boolean {
  return currentView.kind === "chat";
}
