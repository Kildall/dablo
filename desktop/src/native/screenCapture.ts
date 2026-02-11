import { desktopCapturer, ipcMain, session } from "electron";

import { BUILD_URL } from "./window";

interface ScreenSource {
  id: string;
  name: string;
  thumbnail: string;
  appIcon: string | null;
  display_id: string;
}

export function initScreenCapture() {
  ipcMain.handle("getScreenSources", async (event) => {
    const senderUrl = new URL(event.senderFrame.url);
    if (senderUrl.origin !== BUILD_URL.origin) {
      throw new Error("Unauthorized origin");
    }

    const sources = await desktopCapturer.getSources({
      types: ["screen", "window"],
      thumbnailSize: { width: 320, height: 180 },
      fetchWindowIcons: true,
    });

    return sources.map(
      (source): ScreenSource => ({
        id: source.id,
        name: source.name,
        thumbnail: source.thumbnail.toDataURL(),
        appIcon: source.appIcon?.toDataURL() ?? null,
        display_id: source.display_id,
      }),
    );
  });

  session.defaultSession.setDisplayMediaRequestHandler(
    async (_request, callback) => {
      const sources = await desktopCapturer.getSources({
        types: ["screen"],
      });

      if (sources.length > 0) {
        callback({ video: sources[0], audio: "loopback" });
      } else {
        callback({});
      }
    },
  );

  session.defaultSession.setPermissionRequestHandler(
    (webContents, permission, callback) => {
      const url = new URL(webContents.getURL());
      if (url.origin !== BUILD_URL.origin) {
        callback(false);
        return;
      }

      if (
        ["media", "display-capture", "mediaKeySystem"].includes(permission)
      ) {
        callback(true);
        return;
      }

      if (permission === "notifications") {
        callback(true);
        return;
      }

      callback(false);
    },
  );

  session.defaultSession.setPermissionCheckHandler(
    (_webContents, permission, _requestingOrigin) => {
      if (
        ["media", "display-capture", "mediaKeySystem"].includes(permission)
      ) {
        return true;
      }
      return false;
    },
  );
}
