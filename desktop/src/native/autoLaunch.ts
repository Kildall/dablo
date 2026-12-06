import AutoLaunch from "auto-launch";

import { ipcMain } from "electron";

import { fromActivePage } from "./window";

export const autoLaunch = new AutoLaunch({
  name: "Stoat",
});

export function initAutoLaunch() {
  // only the active server's page may read or change the login item
  ipcMain.handle("getAutostart", async (event) => {
    if (!fromActivePage(event)) throw new Error("FORBIDDEN");
    const enabled = await autoLaunch.isEnabled();
    return enabled;
  });

  ipcMain.handle("setAutostart", async (event, state: boolean) => {
    if (!fromActivePage(event)) throw new Error("FORBIDDEN");
    if (state === true) {
      await autoLaunch.enable();
      console.log("Received new configuration autoStart: true");
    } else {
      await autoLaunch.disable();
      console.log("Received new configuration autoStart: false");
    }

    const enabled = await autoLaunch.isEnabled();
    return enabled;
  });
}
