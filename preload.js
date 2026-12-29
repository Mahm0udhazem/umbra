'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const on = (channel) => (handler) => {
  const wrapped = (_event, payload) => handler(payload);
  ipcRenderer.on(channel, wrapped);
  return () => ipcRenderer.removeListener(channel, wrapped);
};

contextBridge.exposeInMainWorld('umbra', {
  state: () => ipcRenderer.invoke('app:state'),
  onTabs: on('tabs:update'),
  onWinState: on('win:state'),

  layout: (rect) => ipcRenderer.send('ui:layout', rect),
  overlay: (open) => ipcRenderer.send('ui:overlay', open),

  tabNew: (url) => ipcRenderer.invoke('tab:new', url),
  tabClose: (id) => ipcRenderer.invoke('tab:close', id),
  tabActivate: (id) => ipcRenderer.invoke('tab:activate', id),
  tabCycle: (delta) => ipcRenderer.invoke('tab:cycle', delta),
  navigate: (input) => ipcRenderer.invoke('tab:navigate', input),
  back: () => ipcRenderer.invoke('tab:back'),
  forward: () => ipcRenderer.invoke('tab:forward'),
  reload: () => ipcRenderer.invoke('tab:reload'),
  stop: () => ipcRenderer.invoke('tab:stop'),

  settings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),
  toggleAllow: () => ipcRenderer.invoke('site:toggleAllow'),
  openCall: (id) => ipcRenderer.invoke('call:open', id),

  ask: (messages) => ipcRenderer.invoke('assistant:ask', messages),
  transcribe: (audio) => ipcRenderer.invoke('voice:transcribe', audio),
  scroll: (dy) => ipcRenderer.invoke('tab:scroll', dy),
  demoVoice: () => ipcRenderer.invoke('demo:voice'),

  minimize: () => ipcRenderer.invoke('win:minimize'),
  maximize: () => ipcRenderer.invoke('win:maximize'),
  close: () => ipcRenderer.invoke('win:close'),
  openExternal: (url) => ipcRenderer.invoke('open:external', url),
});
