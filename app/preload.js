const { contextBridge, ipcRenderer: ipc } = require("electron");
contextBridge.exposeInMainWorld("desk", {
  on: (fn) => ipc.on("event", (_, kind, data) => fn(kind, data)),
  status: (mode) => ipc.invoke("status", mode),
  permissions: (mode) => ipc.invoke("permissions", mode),
  requestPermission: (id) => ipc.invoke("request-permission", id),
  diagnostic: (begin) => ipc.invoke("diagnostic", begin),
  checkKey: () => ipc.invoke("check-key"),
  save: (key) => ipc.invoke("save", key),
  start: (mode, selection) => ipc.invoke("start", mode, selection),
  action: (kind, value) => ipc.send("action", kind, value),
  audio: (bytes) => ipc.send("audio", bytes),
  source: (generation, index) =>
    ipc.invoke("capture-source", generation, index),
  video: (bytes, key, generation) => ipc.send("video", bytes, key, generation),
  ack: (kind, data) => ipc.send("ack", kind, data),
});
