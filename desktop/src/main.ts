import { updateElectronApp } from "update-electron-app";

import { BrowserWindow, app, shell } from "electron";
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
  app.on("ready", () => {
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

    createSelectorWindow();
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
