import { Menu, Tray, nativeImage } from "electron";

import trayIconAsset from "../../assets/desktop/icon.png?asset";
import macOsTrayIconAsset from "../../assets/desktop/iconTemplate.png?asset";
import { version } from "../../package.json";

import {
  canSwitchServer,
  revealStartWindow,
  switchToSelector,
} from "./servers";
import { mainWindow, quitApp } from "./window";

// internal tray state
let tray: Tray | undefined;

// The tray exists before the first window: while the auto-connect server is
// probed it may be all there is to see
function windowVisible(): boolean {
  return (
    Boolean(mainWindow) && !mainWindow.isDestroyed() && mainWindow.isVisible()
  );
}

/**
 * Hide the window if it is on screen, else show it; during the probe this
 * first opens the selector saying the app is connecting
 */
function toggleWindow(focus: boolean) {
  if (windowVisible()) {
    mainWindow.hide();
    return;
  }
  revealStartWindow();
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.show();
  if (focus) mainWindow.focus();
}

// Create and resize tray icon for macOS
function createTrayIcon() {
  if (process.platform === "darwin") {
    const image = nativeImage.createFromDataURL(macOsTrayIconAsset);
    const resized = image.resize({ width: 20, height: 20 });
    resized.setTemplateImage(true);
    return resized;
  } else {
    return nativeImage.createFromDataURL(trayIconAsset);
  }
}

export function initTray() {
  const trayIcon = createTrayIcon();
  tray = new Tray(trayIcon);
  updateTrayMenu();
  tray.setToolTip("Stoat for Desktop");
  tray.setImage(trayIcon);
  tray.on("click", () => toggleWindow(true));
}

export function updateTrayMenu() {
  // the window can change before the tray exists (start-up)
  if (!tray) return;
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Stoat for Desktop", type: "normal", enabled: false },
      {
        label: "Version",
        type: "submenu",
        submenu: Menu.buildFromTemplate([
          {
            label: version,
            type: "normal",
            enabled: false,
          },
        ]),
      },
      {
        label: "Switch Server",
        type: "normal",
        enabled: canSwitchServer(),
        click: switchToSelector,
      },
      { type: "separator" },
      {
        label: windowVisible() ? "Hide App" : "Show App",
        type: "normal",
        click: () => toggleWindow(false),
      },
      {
        label: "Quit App",
        type: "normal",
        click: quitApp,
      },
    ]),
  );
}
