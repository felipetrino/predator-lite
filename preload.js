const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('predatorAPI', {
  getState: () => ipcRenderer.invoke('get-state'),
  setFan: (fan) => ipcRenderer.invoke('set-fan', fan),
  setProfile: (name) => ipcRenderer.invoke('set-profile', name),
  setLighting: (lighting) => ipcRenderer.invoke('set-lighting', lighting),
  setKbTimeout: (enabled) => ipcRenderer.invoke('set-kb-timeout', enabled),
  setStartup: (enabled) => ipcRenderer.invoke('set-startup', enabled),
  setButton: (enabled) => ipcRenderer.invoke('set-button', enabled),
  onStats: (callback) => ipcRenderer.on('stats', (_, data) => callback(data)),
  onState: (callback) => ipcRenderer.on('state', (_, data) => callback(data))
});
