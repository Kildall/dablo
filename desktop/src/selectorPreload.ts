import { contextBridge, ipcRenderer } from "electron";

contextBridge.exposeInMainWorld("serverSelector", {
  listServers: () => ipcRenderer.invoke("server:list"),
  addServer: (url: string) => ipcRenderer.invoke("server:add", url),
  removeServer: (id: string) => ipcRenderer.invoke("server:remove", id),
  connectToServer: (id: string) => ipcRenderer.invoke("server:connect", id),
  getLastServerId: () => ipcRenderer.invoke("server:getLastServerId"),
  minimise: () => ipcRenderer.send("minimise"),
  maximise: () => ipcRenderer.send("maximise"),
  close: () => ipcRenderer.send("close"),
});
