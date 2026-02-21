import { updateElectronApp } from "update-electron-app";

import { BrowserWindow, app, net, shell } from "electron";
import started from "electron-squirrel-startup";

import { autoLaunch } from "./native/autoLaunch";
import { config } from "./native/config";
import { initDiscordRpc } from "./native/discordRpc";
import { initScreenCapture } from "./native/screenCapture";
import { initTray } from "./native/tray";
import { ServerManager } from "./native/serverManager";
import { getServerStore } from "./native/serverStore";
import {
  getActiveServerOrigin,
  getActiveChatWindow,
  getSelectorWindow,
  createSelectorWindow,
  createChatWindow,
} from "./native/window";

// Squirrel-specific logic
// create/remove shortcuts on Windows when installing / uninstalling
// we just need to close out of the app immediately
if (started) {
  app.quit();
}

// disable hw-accel if so requested
if (!config.hardwareAcceleration) {
  app.disableHardwareAcceleration();
}

// ensure only one copy of the application can run
const acquiredLock = app.requestSingleInstanceLock();

if (acquiredLock) {
  // start auto update logic
  try {
    updateElectronApp();
  } catch {
    // Squirrel not available (e.g. unpacked build)
  }

  // create and configure the app when electron is ready
  app.on("ready", async () => {
    // enable auto start on Windows and MacOS
    if (config.firstLaunch) {
      if (process.platform === "win32" || process.platform === "darwin") {
        autoLaunch.enable();
      }
    }

    // instantiate server infrastructure
    const serverStore = getServerStore();
    const serverManager = new ServerManager(serverStore);

    let isConnecting = false;
    serverManager.registerIpcHandlers(async (server) => {
      if (isConnecting) return;
      isConnecting = true;
      try {
        const sel = getSelectorWindow();
        sel?.hide();
        try {
          await createChatWindow(server);
          sel?.destroy();
        } catch (err) {
          sel?.show();
          if (!sel) createSelectorWindow();
          throw err;
        }
      } finally {
        isConnecting = false;
      }
    });

    function showSelectorWithError(label: string) {
      const sel = createSelectorWindow();
      sel.webContents.once("did-finish-load", () => {
        sel.webContents.executeJavaScript(
          `window.showAutoConnectError(${JSON.stringify(`Could not connect to ${label}. The server may be unreachable.`)})`
        );
      });
    }

    // Auto-connect: skip selector if a server is configured and reachable
    const autoConnectServer = serverManager.getAutoConnectServer();
    if (autoConnectServer) {
      // Reachability check — BrowserWindow.loadURL doesn't reject on network errors
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);
      let reachable = false;
      try {
        const res = await net.fetch(`${autoConnectServer.baseUrl}/api/`, {
          signal: controller.signal,
        });
        reachable = res.ok;
      } catch {
        reachable = false;
      } finally {
        clearTimeout(timeout);
      }

      if (reachable) {
        try {
          await createChatWindow(autoConnectServer);
          serverStore.setLastServerId(autoConnectServer.id);
          serverStore.updateServer(autoConnectServer.id, {
            lastConnectedAt: new Date().toISOString(),
          });
          // Show toast reminding user about server switcher keybind
          const chatWin = getActiveChatWindow();
          if (chatWin) {
            const injectToast = () => {
              chatWin.webContents.executeJavaScript(`
                (() => {
                  const toast = document.createElement("div");
                  toast.textContent = "Press Ctrl+Shift+S to switch servers";
                  Object.assign(toast.style, {
                    position: "fixed",
                    bottom: "20px",
                    left: "50%",
                    transform: "translateX(-50%)",
                    background: "#2a2a2a",
                    color: "#e0e0e0",
                    padding: "10px 20px",
                    borderRadius: "8px",
                    fontSize: "13px",
                    fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
                    zIndex: "99999",
                    boxShadow: "0 4px 12px rgba(0,0,0,0.4)",
                    border: "1px solid #3a3a3a",
                    opacity: "0",
                    transition: "opacity 0.3s ease",
                    pointerEvents: "none",
                  });
                  document.body.appendChild(toast);
                  requestAnimationFrame(() => { toast.style.opacity = "1"; });
                  setTimeout(() => {
                    toast.style.opacity = "0";
                    toast.addEventListener("transitionend", () => toast.remove());
                  }, 4000);
                })();
              `);
            };
            if (chatWin.webContents.isLoading()) {
              chatWin.webContents.once("did-finish-load", injectToast);
            } else {
              injectToast();
            }
          }
        } catch {
          // Chat window creation failed — fall back to selector
          showSelectorWithError(autoConnectServer.label);
        }
      } else {
        // Server unreachable — fall back to selector with error
        showSelectorWithError(autoConnectServer.label);
      }
    } else {
      createSelectorWindow();
    }

    initScreenCapture();
    initTray();
    initDiscordRpc();

    // Windows specific fix for notifications
    if (process.platform === "win32") {
      app.setAppUserModelId("chat.stoat.notifications");
    }
  });

  // focus the window if we try to launch again
  app.on("second-instance", () => {
    const win = getActiveChatWindow() ?? getSelectorWindow();
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
  });

  // macOS specific behaviour to keep app active in dock:
  // (irrespective of the minimise-to-tray option)

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createSelectorWindow();
    } else {
      const win = getActiveChatWindow() ?? getSelectorWindow();
      win?.show();
      win?.focus();
    }
  });

  // ensure URLs launch in external context
  app.on("web-contents-created", (_, contents) => {
    // prevent navigation out of active server origin
    contents.on("will-navigate", (event, navigationUrl) => {
      try {
        const origin = new URL(navigationUrl).origin;
        if (getActiveServerOrigin() && origin === getActiveServerOrigin()) return;
        if (origin === "file://") return;
      } catch {
        // Malformed URL -- block navigation
      }
      event.preventDefault();
    });

    // handle links externally
    contents.setWindowOpenHandler(({ url }) => {
      if (
        url.startsWith("http:") ||
        url.startsWith("https:") ||
        url.startsWith("mailto:")
      ) {
        setImmediate(() => {
          shell.openExternal(url);
        });
      }

      return { action: "deny" };
    });
  });
} else {
  app.quit();
}
