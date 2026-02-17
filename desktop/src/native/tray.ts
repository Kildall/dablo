import { Menu, Tray, nativeImage } from "electron";

import trayIconAsset from "../../assets/desktop/icon.png?asset";
import { version } from "../../package.json";

import {
  getActiveChatWindow,
  getSelectorWindow,
  quitApp,
  switchToSelector,
} from "./window";

// internal tray state
let tray: Tray = null;

// Create and resize tray icon for macOS
function createTrayIcon() {
  const image = nativeImage.createFromDataURL(trayIconAsset);
  const resized = image.resize({ width: 20, height: 20 });

  // Mark as template image so it adapts to dark/light mode
  resized.setTemplateImage(true);

  return resized;
}

export function initTray() {
  const trayIcon = createTrayIcon();
  tray = new Tray(trayIcon);
  updateTrayMenu();
  tray.setToolTip("Stoat for Desktop");
  tray.setImage(trayIcon);
  tray.on("click", () => {
    const win = getActiveChatWindow() ?? getSelectorWindow();
    win?.show();
    win?.focus();
  });
}

export function updateTrayMenu() {
  if (!tray) return;
  const win = getActiveChatWindow() ?? getSelectorWindow();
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
        enabled: !!getActiveChatWindow(),
        click: () => switchToSelector(),
      },
      { type: "separator" },
      {
        label: win?.isVisible() ? "Hide App" : "Show App",
        type: "normal",
        click() {
          const current = getActiveChatWindow() ?? getSelectorWindow();
          if (current?.isVisible()) {
            current.hide();
          } else {
            current?.show();
          }
        },
      },
      {
        label: "Quit App",
        type: "normal",
        click: quitApp,
      },
    ]),
  );
}
