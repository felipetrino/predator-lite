const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('predatorAPI', {
  setFanMode: (mode) => ipcRenderer.invoke('set-fan-mode', mode),
  setFanSpeed: (cpu, gpu) => ipcRenderer.invoke('set-fan-speed', { cpu, gpu })
});
