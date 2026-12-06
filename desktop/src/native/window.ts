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
import { decidePermission, originOf } from "./policy";
import { switchToSelector } from "./servers";
import { updateTrayMenu } from "./tray";
import { startVirtualMic } from "./virtualMic";

// global reference to main window
export let mainWindow: BrowserWindow;

// what the main window shows: the server selector or a server's chat
export let currentView: WindowView = { kind: "selector" };

/**
 * Origin of the chat the window shows, or null on the selector
 */
export function activeOrigin(): string | null {
  return currentView.kind === "chat" ? originOf(currentView.url) : null;
}

// the selector page, copied into `.vite/build/selector` by vite.main.config.ts
const selectorFile = join(__dirname, "selector", "index.html");

// internal window state
let shouldQuit = false;
let createdWindow = false;

// load the window icon
const windowIcon = nativeImage.createFromDataURL(windowIconAsset);

// windowIcon.setTemplateImage(true);

/**
 * Create the main application window, showing the given view
 *
 * `visible` is given for a window that replaces another one (showView);
 * otherwise only the first window of the process may start hidden.
 */
export function createMainWindow(
  view: WindowView = currentView,
  visible?: boolean,
) {
  // (CLI arg --hidden or config)
  let startHidden =
    app.commandLine.hasSwitch("hidden") || config.startMinimisedToTray;
  if (visible !== undefined) startHidden = !visible;
  else if (createdWindow) startHidden = false;
  createdWindow = true;
  const isMacOS = process.platform === "darwin";
  const isSelector = view.kind === "selector";
  currentView = view;

  // create the window
  mainWindow = new BrowserWindow({
    minWidth: 300,
    minHeight: 300,
    width: 1280,
    height: 720,
    backgroundColor: "#191919",
    frame: isMacOS ? true : !config.customFrame,
    titleBarStyle: isMacOS ? "hidden" : "default",
    trafficLightPosition: isMacOS ? { x: 8, y: 8 } : undefined,
    icon: windowIcon,
    show: !startHidden,
    webPreferences: {
      // relative to `.vite/build`
      preload: join(
        __dirname,
        isSelector ? "selectorPreload.js" : "preload.js",
      ),
      // each server keeps its logins in a session of its own
      ...(view.kind === "chat" && view.partition
        ? { partition: view.partition }
        : {}),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: !isSelector && config.spellchecker,
    },
  });

  // permissions: only the page of the active server may use them; the
  // handlers sit on this window's own session and read the view at call time
  const windowSession = mainWindow.webContents.session;
  windowSession.setPermissionRequestHandler(
    (wc, permission, callback, details) => {
      callback(
        decidePermission({
          permission,
          topOrigin: originOf(wc.getURL()),
          requestingOrigin: originOf(details.requestingUrl),
          activeOrigin: activeOrigin(),
        }),
      );
    },
  );
  windowSession.setPermissionCheckHandler(
    (wc, permission, requestingOrigin) =>
      decidePermission({
        permission,
        topOrigin: originOf(wc?.getURL() ?? requestingOrigin),
        requestingOrigin: originOf(requestingOrigin),
        activeOrigin: activeOrigin(),
      }),
  );
  windowSession.setSpellCheckerEnabled(!isSelector && config.spellchecker);

  // hide the options
  mainWindow.setMenu(null);

  // restore last position if it was moved previously
  if (config.windowState.x > 0 || config.windowState.y > 0) {
    mainWindow.setPosition(
      config.windowState.x ?? 0,
      config.windowState.y ?? 0,
    );
  }

  // restore last size if it was resized previously
  if (config.windowState.width > 0 && config.windowState.height > 0) {
    mainWindow.setSize(
      config.windowState.width ?? 1280,
      config.windowState.height ?? 720,
    );
  }

  // maximise the window if it was maximised before
  if (config.windowState.isMaximised && !startHidden) {
    mainWindow.maximize();
  }

  // load the entrypoint
  const win = mainWindow;
  if (view.kind === "selector") {
    win
      .loadFile(selectorFile, {
        query: view.error ? { error: view.error } : {},
      })
      .catch((err) => console.error("Could not load the selector", err));
  } else {
    win
      .loadURL(view.url)
      .then(() => {
        if (!win.isDestroyed()) win.webContents.reload();
      })
      .catch((err) => console.error(`Could not load ${view.url}`, err));
  }

  // minimise window to tray
  mainWindow.on("close", (event) => {
    if (!shouldQuit && config.minimiseToTray) {
      event.preventDefault();
      mainWindow.hide();
    }
  });

  // update tray menu when window is shown/hidden
  mainWindow.on("show", updateTrayMenu);
  mainWindow.on("hide", updateTrayMenu);

  // keep track of window state
  function generateState() {
    config.windowState = {
      x: mainWindow.getPosition()[0],
      y: mainWindow.getPosition()[1],
      width: mainWindow.getSize()[0],
      height: mainWindow.getSize()[1],
      isMaximised: mainWindow.isMaximized(),
    };
  }

  mainWindow.on("maximize", generateState);
  mainWindow.on("unmaximize", generateState);
  mainWindow.on("moved", generateState);
  mainWindow.on("resized", generateState);

  // rebind zoom controls to be more sensible
  mainWindow.webContents.on("before-input-event", (event, input) => {
    if (input.control && (input.key === "=" || input.key === "+")) {
      // zoom in (+)
      event.preventDefault();
      mainWindow.webContents.setZoomLevel(
        mainWindow.webContents.getZoomLevel() + 1,
      );
    } else if (input.control && input.key === "-") {
      // zoom out (-)
      event.preventDefault();
      mainWindow.webContents.setZoomLevel(
        mainWindow.webContents.getZoomLevel() - 1,
      );
    } else if (input.control && input.key === "0") {
      // reset zoom to default.
      event.preventDefault();
      mainWindow.webContents.setZoomLevel(0);
    } else if (
      input.key === "F5" ||
      ((input.control || input.meta) && input.key.toLowerCase() === "r")
    ) {
      event.preventDefault();
      mainWindow.webContents.reload();
    } else if (
      (input.control || input.meta) &&
      input.shift &&
      input.key.toLowerCase() === "s"
    ) {
      // switch server (Ctrl+Shift+S, Cmd+Shift+S on macOS)
      event.preventDefault();
      if (input.type === "keyDown") switchToSelector();
    }
  });

  // send the config
  mainWindow.webContents.on("did-finish-load", () => config.sync());

  // configure spellchecker context menu
  mainWindow.webContents.on("context-menu", (_, params) => {
    const menu = new Menu();

    // add all suggestions
    for (const suggestion of params.dictionarySuggestions) {
      menu.append(
        new MenuItem({
          label: suggestion,
          click: () => mainWindow.webContents.replaceMisspelling(suggestion),
        }),
      );
    }

    // allow users to add the misspelled word to the dictionary
    if (params.misspelledWord) {
      menu.append(
        new MenuItem({
          label: "Add to dictionary",
          click: () =>
            mainWindow.webContents.session.addWordToSpellCheckerDictionary(
              params.misspelledWord,
            ),
        }),
      );
    }

    // add an option to toggle spellchecker
    menu.append(
      new MenuItem({
        label: "Toggle spellcheck",
        click() {
          config.spellchecker = !config.spellchecker;
        },
      }),
    );

    // show menu if we've generated enough entries
    if (menu.items.length > 0) {
      menu.popup();
    }
  });

  // Create display media request handler
  session.defaultSession.setDisplayMediaRequestHandler(
    (request, originalCallback) => {
      const callback = async (streams: Electron.Streams) => {
        try {
          if (streams.video) await startVirtualMic();
        } catch (e) {
          console.error("Virtual mic setup error", e);
        } finally {
          originalCallback(streams);
        }
      };
      desktopCapturer
        .getSources({ types: ["screen", "window"], fetchWindowIcons: true })
        .then((sources) => {
          // Shortcut for linux wayland.
          if (sources.length == 1) {
            if (request.audioRequested) {
              callback({
                video: sources[0],
                audio: "loopback",
              });
            } else {
              callback({
                video: sources[0],
              });
            }
            return;
          }
          ipcMain.once(
            "screenPickerCallback",
            (_, idx: number, audio: boolean) => {
              if (idx < 0 || idx > sources.length) {
                callback({});
              } else {
                if (audio) {
                  callback({
                    video: sources[idx],
                    audio: "loopback",
                  });
                } else {
                  callback({
                    video: sources[idx],
                  });
                }
              }
            },
          );
          mainWindow.webContents.send(
            "screenPicker",
            sources.map((source, idx) => {
              const image = source.appIcon;
              if (image) {
                if (image.getAspectRatio() > 1) {
                  image.resize({ width: 256 });
                } else {
                  image.resize({ height: 256 });
                }
              }
              return {
                idx: idx,
                name: source.name,
                isFullScreen: source.id.startsWith("screen"),
                image: image?.toDataURL(),
              };
            }),
          );
        })
        .catch(() => originalCallback(null));
    },
    { useSystemPicker: true },
  );

  // mainWindow.webContents.openDevTools();

  // let i = 0;
  // setInterval(() => {
  //   console.log(i);
  //   setBadgeCount((++i % 30) + 1);
  // }, 1000);
}

/**
 * Replace the main window with a new one showing the given view
 *
 * The new window exists before the old one goes, so `window-all-closed`
 * never fires in between, and the old one loses its listeners first so none
 * of them writes the new window's state. The new window is as visible as the
 * old one unless `visible` says otherwise.
 */
export function showView(view: WindowView, visible?: boolean) {
  const old = mainWindow;
  const alive = old !== undefined && !old.isDestroyed();
  createMainWindow(view, visible ?? (alive ? old.isVisible() : undefined));
  if (alive) {
    old.removeAllListeners();
    old.destroy();
  }
  updateTrayMenu();
}

// Push world events to the window
//
// The window can in theory be recreated, and this is done in practice on macOS,
// so this is registered app-wide
ipcMain.on("minimise", () => mainWindow?.minimize());
ipcMain.on("maximise", () =>
  mainWindow?.isMaximized() ? mainWindow.unmaximize() : mainWindow?.maximize(),
);
ipcMain.on("close", () => mainWindow?.close());

/**
 * Quit the entire app
 */
export function quitApp() {
  shouldQuit = true;
  mainWindow.close();
}

// Ensure global app quit works properly
app.on("before-quit", () => {
  shouldQuit = true;
});
