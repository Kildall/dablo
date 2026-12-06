import fs from "node:fs";
import path from "node:path";
import {
  IUpdateInfo,
  UpdateSourceType,
  updateElectronApp,
} from "update-electron-app";

import { BrowserWindow, Notification, app, shell } from "electron";
import started from "electron-squirrel-startup";

import { initAutoLaunch } from "./native/autoLaunch";
import { initBadges } from "./native/badges";
import { config } from "./native/config";
import {
  findDeepLink,
  initDeepLinks,
  openDeepLink,
  registerProtocol,
} from "./native/deepLink";
import { initDiscordRpc } from "./native/discordRpc";
import {
  RateLimit,
  allowNavigation,
  allowRedirect,
  externalUrl,
} from "./native/policy";
import {
  initServers,
  openStartWindow,
  revealStartWindow,
} from "./native/servers";
import { initTray } from "./native/tray";
import { destroyVirtualMic, initVirtualMic } from "./native/virtualMic";
import { activeOrigin, mainWindow } from "./native/window";

// In Flatpak, we have to update the temp dir to a shared directory across host and sandbox;
// otherwise, the icon will not show up in the tray when using app indicators.
if (process.platform === "linux" && process.env.FLATPAK_ID) {
  const runtimeDir = process.env.XDG_RUNTIME_DIR;
  if (runtimeDir) {
    try {
      const sharedTmpDir = path.join(runtimeDir, "app", process.env.FLATPAK_ID);
      fs.mkdirSync(sharedTmpDir, { recursive: true });
      process.env.TMPDIR = sharedTmpDir;
    } catch (error) {
      console.error("Failed to set up host-visible TMPDIR:", error);
    }
  }
}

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

const onNotifyUser = (_info: IUpdateInfo) => {
  const notification = new Notification({
    title: "Update Available",
    body: "Restart the app to install the update.",
    silent: true,
  });

  notification.show();
};

if (acquiredLock) {
  if (process.platform === "linux") {
    app.setDesktopName("chat.stoat.StoatDesktop");
  } else {
    // start auto update logic; a missing or broken updater (an unpackaged
    // run, a platform without one) must never stop the app from starting
    try {
      updateElectronApp({
        updateSource: {
          type: UpdateSourceType.ElectronPublicUpdateService,
          repo: "Kildall/dablo",
        },
        onNotifyUser,
      });
    } catch (error) {
      console.error("auto-update unavailable:", error);
    }
  }

  // facilitate stoat:// links
  registerProtocol();

  // necessary macOS glue
  let pendingDeepLink = findDeepLink(process.argv);
  // links wait until the start window exists (the auto-connect probe takes a
  // while), so they never open a window of their own meanwhile
  let startWindowOpen = false;
  app.on("open-url", (event, url) => {
    event.preventDefault();
    // openDeepLink recreates the window if macOS closed it
    if (startWindowOpen) {
      openDeepLink(url);
    } else {
      pendingDeepLink = url;
    }
  });

  // create and configure the app when electron is ready
  app.on("ready", async () => {
    // Windows specific fix for notifications (before the auto-connect hint)
    if (process.platform === "win32") {
      app.setAppUserModelId("chat.stoat.notifications");
    }

    // create window and application contexts
    initDeepLinks();
    initServers();
    // before the start window: an auto-connect server that does not answer
    // is retried for a while, and the tray shows the app is running
    initTray();
    await openStartWindow();
    startWindowOpen = true;

    // save first launch state
    if (config.firstLaunch) {
      // Doesn't do anything right now. Used to enable auto start, but that behaviour was removed.
      // Left in case it gets used in the future.
      config.firstLaunch = false;
    }

    initDiscordRpc();
    initVirtualMic();
    initAutoLaunch();
    initBadges();

    // follow the link the app was started with; after the tray exists, as
    // showing the window updates the tray menu
    if (pendingDeepLink) {
      openDeepLink(pendingDeepLink);
      pendingDeepLink = undefined;
    }
  });

  // Focus the window if we try to launch again, following any stoat:// link
  // it was launched with (Windows and Linux)
  app.on("second-instance", (_event, argv) => {
    const link = findDeepLink(argv);
    if (link && startWindowOpen) {
      openDeepLink(link);
      return;
    }
    // a link waits for the start window
    if (link) pendingDeepLink = link;

    // the auto-connect server may still be probed, with no window yet: show
    // the selector saying so
    revealStartWindow();
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    mainWindow.restore();
    mainWindow.focus();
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
      void openStartWindow();
    } else {
      mainWindow.show();
      mainWindow.focus();
    }
  });

  // a page may open a few links in the browser, not flood it: 5 per 10 s
  const externalOpens = new RateLimit(5, 10_000);

  // ensure URLs launch in external context
  app.on("web-contents-created", (_, contents) => {
    // prevent navigation out of the active server's origin
    contents.on("will-navigate", (event, navigationUrl) => {
      if (!allowNavigation(navigationUrl, activeOrigin())) {
        event.preventDefault();
      }
    });

    // a redirect is a navigation to where it leads: a 302 from the server's
    // own origin must not take the window elsewhere
    contents.on("will-redirect", (event) => {
      if (!allowRedirect(event.url, event.isMainFrame, activeOrigin())) {
        event.preventDefault();
      }
    });

    // handle links externally
    contents.setWindowOpenHandler(({ url }) => {
      const target = externalUrl(url);
      if (target !== null && externalOpens.take(Date.now())) {
        setImmediate(() => {
          shell.openExternal(target);
        });
      }

      return { action: "deny" };
    });
  });

  let readyToQuit = false;
  app.on("will-quit", (e) => {
    if (readyToQuit) return;
    e.preventDefault();
    destroyVirtualMic().finally(() => {
      readyToQuit = true;
      // Electron runs the microtasks queued by will-quit before it clears
      // its "quitting" flag, and ignores quit() until then: an immediate
      // teardown (every platform but Wayland) would leave the app running
      setImmediate(() => app.quit());
    });
  });
} else {
  app.quit();
}
