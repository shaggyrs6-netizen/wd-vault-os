const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('local',{onRetry:fn=>ipcRenderer.on('retry',()=>fn()),run:(op,x)=>ipcRenderer.invoke('local',op,x)})
