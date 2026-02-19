import { contextBridge, ipcRenderer } from "electron";

import { version } from "../../package.json";

contextBridge.exposeInMainWorld("native", {
  versions: {
    node: () => process.versions.node,
    chrome: () => process.versions.chrome,
    electron: () => process.versions.electron,
    desktop: () => version,
  },

  minimise: () => ipcRenderer.send("minimise"),
  maximise: () => ipcRenderer.send("maximise"),
  close: () => ipcRenderer.send("close"),
  switchServer: () => ipcRenderer.send("switchServer"),

  setBadgeCount: (count: number) => ipcRenderer.send("setBadgeCount", count),
  flashFrame: () => ipcRenderer.send("flashFrame"),

  getScreenSources: () => ipcRenderer.invoke("getScreenSources"),
  selectScreenSource: (sourceId: string) =>
    ipcRenderer.invoke("screen:selectSource", sourceId),
});
