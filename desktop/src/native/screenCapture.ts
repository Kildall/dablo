import { desktopCapturer, ipcMain } from "electron";

import { getActiveServerOrigin } from "./window";

interface ScreenSource {
  id: string;
  name: string;
  thumbnail: string;
  appIcon: string | null;
  display_id: string;
}

export function initScreenCapture() {
  ipcMain.handle("getScreenSources", async (event) => {
    const activeOrigin = getActiveServerOrigin();
    if (!activeOrigin) {
      throw new Error("No active server");
    }

    const senderUrl = new URL(event.senderFrame.url);
    if (senderUrl.origin !== activeOrigin) {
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
}
