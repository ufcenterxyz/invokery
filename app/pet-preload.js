const { contextBridge, ipcRenderer: ipc } = require("electron");
contextBridge.exposeInMainWorld("pet", {
  on: (fn) => ipc.on("pet", (_, k, v) => fn(k, v)),
  send: (event, data) => ipc.send("pet", event, data),
});
