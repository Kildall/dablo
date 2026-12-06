import { join } from "node:path";

import {
  BrowserWindow,
  Menu,
  MenuItem,
  app,
  desktopCapturer,
  ipcMain,
  nativeImage,
} from "electron";

import windowIconAsset from "../../assets/desktop/icon.png?asset";

import { config } from "./config";
import { allowIpc, decidePermission, flashAction, originOf } from "./policy";
import {
  PickSlot,
  THUMBNAIL_SIZE,
  once,
  resolvePick,
  toPickerSources,
} from "./screenPicker";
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

// the screen share request waiting for the page's pick (one at a time)
const pendingPick = new PickSlot();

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

  // a pick the old window asked for has nobody left to answer it
  pendingPick.cancel();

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
  windowSession.setPermissionCheckHandler((wc, permission, requestingOrigin) =>
    decidePermission({
      permission,
      topOrigin: originOf(wc?.getURL() ?? requestingOrigin),
      requestingOrigin: originOf(requestingOrigin),
      activeOrigin: activeOrigin(),
    }),
  );
  windowSession.setSpellCheckerEnabled(!isSelector && config.spellchecker);
  windowSession.setDisplayMediaRequestHandler(handleDisplayMedia, {
    useSystemPicker: true,
  });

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
    // what the page says on top: a failed auto-connect, or one under way
    const query: Record<string, string> = {};
    if (view.error) query.error = view.error;
    if (view.connecting) query.connecting = view.connecting;
    win
      .loadFile(selectorFile, { query })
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

  // a window that has the user's attention stops asking for it
  win.on("focus", () => win.flashFrame(false));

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

  // mainWindow.webContents.openDevTools();

  // let i = 0;
  // setInterval(() => {
  //   console.log(i);
  //   setBadgeCount((++i % 30) + 1);
  // }, 1000);
}

/** The sender of an IPC message, sent or invoked */
type IpcSource = Pick<Electron.IpcMainEvent, "sender" | "senderFrame">;

function allowedSender(event: IpcSource, audience: "chat" | "window") {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  const { webContents } = mainWindow;
  const frame = event.senderFrame;
  return allowIpc({
    audience,
    inMainWindow: event.sender.id === webContents.id,
    isMainFrame: frame !== null && frame === webContents.mainFrame,
    frameUrl: frame?.url,
    activeOrigin: activeOrigin(),
    selectorShown: currentView.kind === "selector",
  });
}

/**
 * Whether an IPC message comes from the main frame of the active server's
 * page in the main window
 */
export function fromActivePage(event: IpcSource): boolean {
  return allowedSender(event, "chat");
}

/**
 * Whether an IPC message comes from the page the main window shows: the
 * active server's page or the selector
 */
export function fromWindowPage(event: IpcSource): boolean {
  return allowedSender(event, "window");
}

/**
 * Whether a frame is in the given window's page (its top frame is the
 * window's main frame); false for a missing or disposed frame
 */
function inWindow(
  frame: Electron.WebFrameMain | null,
  win: BrowserWindow,
): boolean {
  try {
    return frame !== null && frame.top === win.webContents.mainFrame;
  } catch {
    return false;
  }
}

/**
 * Answer a getDisplayMedia request (installed on each window's session)
 *
 * Only the active server's page may capture. One source (Wayland's portal
 * has already asked the user) is shared at once; otherwise the page gets the
 * sources on `screenPicker` and answers on `screenPickerCallback`. Electron's
 * callback is called exactly once whatever happens: denied, picked,
 * cancelled, replaced by a newer request or a new window, or the page that
 * asked reloaded, navigated away, crashed or closed.
 */
function handleDisplayMedia(
  request: Electron.DisplayMediaRequestHandlerHandlerRequest,
  originalCallback: (streams: Electron.Streams | null) => void,
) {
  // null denies; `{}` would make Electron throw
  const answer = once((streams: Electron.Streams | null) => {
    void (async () => {
      try {
        if (streams?.video) await startVirtualMic();
      } catch (e) {
        console.error("Virtual mic setup error", e);
      } finally {
        try {
          originalCallback(streams);
        } catch (e) {
          console.error("Could not answer the screen share request", e);
        }
      }
    })();
  });

  // only the active server's page in the current window may capture
  const active = activeOrigin();
  const win = mainWindow;
  if (
    active === null ||
    originOf(request.securityOrigin) !== active ||
    !win ||
    win.isDestroyed() ||
    !inWindow(request.frame, win)
  ) {
    answer(null);
    return;
  }

  // a newer request or a new window cancels this one
  const contents = win.webContents;
  let listener:
    | ((event: Electron.IpcMainEvent, idx: unknown, audio: unknown) => void)
    | undefined;
  const cleanUp = () => {
    if (listener) ipcMain.removeListener("screenPickerCallback", listener);
    listener = undefined;
    contents.removeListener("did-navigate", drop);
    contents.removeListener("render-process-gone", drop);
    contents.removeListener("destroyed", drop);
  };
  const pick = pendingPick.hold(() => {
    cleanUp();
    answer(null);
  });
  const finish = (streams: Electron.Streams | null) => {
    pick.release();
    cleanUp();
    answer(streams);
  };
  // the pick ends with the document that asked for it: a reload or another
  // page (did-navigate is main frame only and skips in-page route changes),
  // a crash, or the window closing without a replacement
  function drop() {
    finish(null);
  }
  contents.on("did-navigate", drop);
  contents.on("render-process-gone", drop);
  contents.on("destroyed", drop);

  desktopCapturer
    .getSources({
      types: ["screen", "window"],
      fetchWindowIcons: true,
      thumbnailSize: THUMBNAIL_SIZE,
    })
    .then((sources) => {
      // replaced meanwhile: already answered
      if (!pick.isHeld()) return;
      if (sources.length === 0) {
        finish(null);
        return;
      }
      // Shortcut for linux wayland.
      if (sources.length == 1) {
        if (request.audioRequested) {
          finish({
            video: sources[0],
            audio: "loopback",
          });
        } else {
          finish({
            video: sources[0],
          });
        }
        return;
      }
      listener = (event, idx, audio) => {
        // not the active page's answer: keep waiting
        if (!fromActivePage(event)) return;
        const chosen = resolvePick(idx, audio, sources.length);
        if (chosen === null) {
          finish(null);
        } else if (chosen.audio) {
          finish({
            video: sources[chosen.idx],
            audio: "loopback",
          });
        } else {
          finish({
            video: sources[chosen.idx],
          });
        }
      };
      ipcMain.on("screenPickerCallback", listener);
      win.webContents.send("screenPicker", toPickerSources(sources));
    })
    .catch((err) => {
      console.error("Could not offer the screen share sources", err);
      finish(null);
    });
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
ipcMain.on("minimise", (event) => {
  if (fromWindowPage(event)) mainWindow.minimize();
});
ipcMain.on("maximise", (event) => {
  if (!fromWindowPage(event)) return;
  if (mainWindow.isMaximized()) mainWindow.unmaximize();
  else mainWindow.maximize();
});
ipcMain.on("close", (event) => {
  if (fromWindowPage(event)) mainWindow.close();
});
ipcMain.on("flashFrame", (event, flash) => {
  if (!fromActivePage(event)) return;
  switch (flashAction(flash, mainWindow.isFocused())) {
    case "start":
      mainWindow.flashFrame(true);
      break;
    case "stop":
      mainWindow.flashFrame(false);
      break;
  }
});

/**
 * Quit the entire app
 */
export function quitApp() {
  shouldQuit = true;
  // the tray can ask before the first window exists (auto-connect probe)
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.close();
  else app.quit();
}

// Ensure global app quit works properly
app.on("before-quit", () => {
  shouldQuit = true;
});
