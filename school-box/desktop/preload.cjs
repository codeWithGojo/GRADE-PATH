// The only bridge between the control panel page and the app: six named actions, no Node access.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("box", {
  status: () => ipcRenderer.invoke("box:status"),
  start: () => ipcRenderer.invoke("box:start"),
  stop: () => ipcRenderer.invoke("box:stop"),
  createAdmin: input => ipcRenderer.invoke("box:create-admin", input),
  backup: choose => ipcRenderer.invoke("box:backup", choose),
  openStaff: () => ipcRenderer.invoke("box:open-staff")
});
