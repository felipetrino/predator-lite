const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('predatorAPI', {
  setFanMode: (mode) => ipcRenderer.invoke('set-fan-mode', mode),
  setFanSpeed: (cpu, gpu) => ipcRenderer.invoke('set-fan-speed', { cpu, gpu }),
  getStats: () => ipcRenderer.invoke('get-stats'),
  setRgb: (zones) => ipcRenderer.invoke('set-rgb', zones)
});