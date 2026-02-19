import { join } from "node:path";

import {
  BrowserWindow,
  Menu,
  MenuItem,
  app,
  desktopCapturer,
  ipcMain,
  nativeImage,
  session,
} from "electron";

import windowIconAsset from "../../assets/desktop/icon.png?asset";

import { config } from "./config";
import { updateTrayMenu } from "./tray";

// ── Module-level state ──────────────────────────────────────────────

let activeServerOrigin: string | null = null;
let activeChatWindow: BrowserWindow | null = null;
let selectorWindow: BrowserWindow | null = null;
let shouldQuit = false;
let transitioning = false;
let pendingScreenSourceId: string | null = null;

const windowIcon = nativeImage.createFromDataURL(windowIconAsset);

// ── Getter exports ──────────────────────────────────────────────────

export function getActiveServerOrigin(): string | null {
  return activeServerOrigin;
}

export function getActiveChatWindow(): BrowserWindow | null {
  return activeChatWindow;
}

export function getSelectorWindow(): BrowserWindow | null {
  return selectorWindow;
}

export function isTransitioning(): boolean {
  return transitioning;
}

// ── Selector window ─────────────────────────────────────────────────

/**
 * Create the server-selector window.
 * Uses the default session (no partition).
 */
export function createSelectorWindow(): BrowserWindow {
  const win = new BrowserWindow({
    minWidth: 300,
    minHeight: 300,
    width: 1280,
    height: 720,
    backgroundColor: "#191919",
    frame: !config.customFrame,
    icon: windowIcon,
    webPreferences: {
      preload: join(__dirname, "selectorPreload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.setMenu(null);

  // Resolve selector HTML – copied into `.vite/build/selector/` by vite.main.config.ts
  const selectorPath = join(__dirname, "selector", "index.html");
  win.loadFile(selectorPath);

  selectorWindow = win;

  win.on("closed", () => {
    selectorWindow = null;
  });
  win.on("show", updateTrayMenu);
  win.on("hide", updateTrayMenu);

  return win;
}

// ── Chat window ─────────────────────────────────────────────────────

/**
 * Create a chat window for a specific server.
 * Each server gets its own persisted Electron session partition.
 */
export async function createChatWindow(
  server: ServerEntry,
): Promise<BrowserWindow> {
  transitioning = true;

  // Set origin BEFORE loadURL so any early checks can reference it
  activeServerOrigin = new URL(server.appUrl).origin;

  try {

  const partitionName = `persist:server-${server.id}`;

  const win = new BrowserWindow({
    minWidth: 300,
    minHeight: 300,
    width: 1280,
    height: 720,
    backgroundColor: "#191919",
    frame: !config.customFrame,
    icon: windowIcon,
    webPreferences: {
      preload: join(__dirname, "preload.js"),
      partition: partitionName,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: config.spellchecker,
    },
  });

  win.setMenu(null);

  // ── Configure partition session ─────────────────────────────────

  const sess = session.fromPartition(partitionName);

  sess.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = new URL(webContents.getURL());
    if (url.origin !== new URL(server.appUrl).origin) {
      callback(false);
      return;
    }
    callback(
      ["media", "display-capture", "mediaKeySystem", "notifications", "fullscreen"].includes(
        permission,
      ),
    );
  });

  sess.setPermissionCheckHandler((_webContents, permission) => {
    return ["media", "display-capture", "mediaKeySystem", "fullscreen"].includes(permission);
  });

  sess.setDisplayMediaRequestHandler(async (_request, callback) => {
    const sources = await desktopCapturer.getSources({
      types: ["screen", "window"],
    });
    if (pendingScreenSourceId) {
      const selected = sources.find((s) => s.id === pendingScreenSourceId);
      pendingScreenSourceId = null;
      if (selected) {
        callback({ video: selected, audio: "loopback" });
        return;
      }
    }
    if (sources.length > 0) {
      callback({ video: sources[0], audio: "loopback" });
    } else {
      callback(null);
    }
  });

  sess.setSpellCheckerEnabled(config.spellchecker);

  if (config.windowState.isMaximised) {
    win.maximize();
  }

  win.loadURL(server.appUrl);

  // ── Zoom controls ───────────────────────────────────────────────

  win.webContents.on("before-input-event", (event, input) => {
    if (input.control && input.key === "=") {
      event.preventDefault();
      win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 1);
    } else if (input.control && input.key === "-") {
      event.preventDefault();
      win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 1);
    } else if (input.control && input.shift && input.key === "S") {
      event.preventDefault();
      switchToSelector();
    }
  });

  // ── Spellcheck context menu ─────────────────────────────────────

  win.webContents.on("context-menu", (_, params) => {
    const menu = new Menu();

    for (const suggestion of params.dictionarySuggestions) {
      menu.append(
        new MenuItem({
          label: suggestion,
          click: () => win.webContents.replaceMisspelling(suggestion),
        }),
      );
    }

    if (params.misspelledWord) {
      menu.append(
        new MenuItem({
          label: "Add to dictionary",
          click: () =>
            win.webContents.session.addWordToSpellCheckerDictionary(
              params.misspelledWord,
            ),
        }),
      );
    }

    menu.append(
      new MenuItem({
        label: "Toggle spellcheck",
        click() {
          config.spellchecker = !config.spellchecker;
        },
      }),
    );

    if (menu.items.length > 0) {
      menu.popup();
    }
  });

  // ── Close-to-tray ───────────────────────────────────────────────

  win.on("close", (event) => {
    if (!shouldQuit && config.minimiseToTray) {
      event.preventDefault();
      win.hide();
    }
  });

  // ── Tray updates ────────────────────────────────────────────────

  win.on("show", updateTrayMenu);
  win.on("hide", updateTrayMenu);

  // ── Window-state tracking ───────────────────────────────────────

  const generateState = () => {
    config.windowState = { isMaximised: win.isMaximized() };
  };
  win.on("maximize", generateState);
  win.on("unmaximize", generateState);

  // ── Sync config on load ─────────────────────────────────────────

  win.webContents.on("did-finish-load", () => config.sync());

  // ── Store reference ─────────────────────────────────────────────

  activeChatWindow = win;

  win.on("closed", () => {
    activeChatWindow = null;
    activeServerOrigin = null;
  });

  transitioning = false;
  return win;

  } catch (err) {
    activeServerOrigin = null;
    transitioning = false;
    throw err;
  }
}

// ── Window switching ────────────────────────────────────────────────

/**
 * Destroy the chat window and show the selector.
 */
export function switchToSelector(): void {
  if (transitioning) return;
  transitioning = true;

  const chatWin = activeChatWindow;
  activeServerOrigin = null;
  activeChatWindow = null;

  // Create/show the selector BEFORE destroying chat to avoid
  // window-all-closed firing and quitting the app on Windows.
  if (!selectorWindow) {
    createSelectorWindow();
  } else {
    selectorWindow.show();
    selectorWindow.focus();
  }

  if (chatWin) {
    chatWin.destroy();
  }

  transitioning = false;
}

// ── Quit ────────────────────────────────────────────────────────────

/**
 * Quit the entire app.
 */
export function quitApp() {
  shouldQuit = true;
  app.quit();
}

app.on("before-quit", () => {
  shouldQuit = true;
});

// ── IPC handlers (registered once at module level) ──────────────────

ipcMain.on("minimise", () => {
  const win = getActiveChatWindow() ?? getSelectorWindow();
  win?.minimize();
});

ipcMain.on("maximise", () => {
  const win = getActiveChatWindow() ?? getSelectorWindow();
  if (win) {
    win.isMaximized() ? win.unmaximize() : win.maximize();
  }
});

ipcMain.on("close", () => {
  const win = getActiveChatWindow() ?? getSelectorWindow();
  win?.close();
});

ipcMain.on("switchServer", () => switchToSelector());

ipcMain.handle("screen:selectSource", (_event, sourceId: string) => {
  pendingScreenSourceId = sourceId;
});

ipcMain.on("flashFrame", () => {
  const win = getActiveChatWindow();
  win?.flashFrame(true);
});
