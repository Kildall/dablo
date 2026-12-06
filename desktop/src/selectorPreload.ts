import { contextBridge, ipcRenderer } from "electron";

// the server selector page's bridge; the `server:*` handlers answer only it
contextBridge.exposeInMainWorld("serverSelector", {
  listServers: () => ipcRenderer.invoke("server:list"),
  addServer: (url: string) => ipcRenderer.invoke("server:add", url),
  removeServer: (id: string) => ipcRenderer.invoke("server:remove", id),
  connectToServer: (id: string) => ipcRenderer.invoke("server:connect", id),
  getLastServerId: () => ipcRenderer.invoke("server:getLastServerId"),
  getAutoConnectServerId: () =>
    ipcRenderer.invoke("server:getAutoConnectServerId"),
  setAutoConnect: (id: string | null) =>
    ipcRenderer.invoke("server:setAutoConnect", id),
  minimise: () => ipcRenderer.send("minimise"),
  maximise: () => ipcRenderer.send("maximise"),
  close: () => ipcRenderer.send("close"),
  platform: process.platform,
} satisfies ServerSelectorAPI);
