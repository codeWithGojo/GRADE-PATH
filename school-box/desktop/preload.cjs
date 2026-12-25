// The only bridge between the control panel page and the app: named actions only, no Node access.
const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld("box", {
  status: () => ipcRenderer.invoke("box:status"),
  start: () => ipcRenderer.invoke("box:start"),
  stop: () => ipcRenderer.invoke("box:stop"),
  createAdmin: input => ipcRenderer.invoke("box:create-admin", input),
  listAdmins: () => ipcRenderer.invoke("box:list-admins"),
  resetAdminPin: staffId => ipcRenderer.invoke("box:reset-admin-pin", staffId),
  updateState: () => ipcRenderer.invoke("box:update-state"),
  checkForUpdate: () => ipcRenderer.invoke("box:update-check"),
  installUpdate: () => ipcRenderer.invoke("box:update-install"),
  onUpdate: listener => ipcRenderer.on("box:update", (event, state) => listener(state)),
  backup: choose => ipcRenderer.invoke("box:backup", choose),
  setTheme: (choice, dark) => ipcRenderer.invoke("box:set-theme", choice, dark),
  openSchool: () => ipcRenderer.invoke("box:open-school"),
  schoolInfo: () => ipcRenderer.invoke("box:school-info"),
  nameSchool: name => ipcRenderer.invoke("box:school-name", name),
  restoreSchool: () => ipcRenderer.invoke("box:school-restore"),
  openStaff: () => ipcRenderer.invoke("box:open-staff"),
  aiStatus: () => ipcRenderer.invoke("box:ai-status"),
  saveAiKey: key => ipcRenderer.invoke("box:ai-key", key),
  cloudStatus: () => ipcRenderer.invoke("box:cloud-status"),
  cloudLink: input => ipcRenderer.invoke("box:cloud-link", input),
  cloudSync: () => ipcRenderer.invoke("box:cloud-sync"),
  cloudRetry: () => ipcRenderer.invoke("box:cloud-retry"),
  cloudUnlink: () => ipcRenderer.invoke("box:cloud-unlink"),
  cloudCards: () => ipcRenderer.invoke("box:cloud-cards")
});
