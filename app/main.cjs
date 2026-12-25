const {app,BrowserWindow,ipcMain,dialog}=require('electron')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {desktop}=require('./service.cjs')
app.commandLine.appendSwitch('disable-background-networking')
app.commandLine.appendSwitch('disable-sync')
async function open(root,show=true,provider,clock,pick){
  const connection=require('./studio.cjs').studio(root,process.env.WD_MODE==='studio',provider)
  const {ai,handle}=desktop(root,connection.send,clock)
  const writing=require('./articles.cjs').session(new (require('./memory.cjs').Store)(root,undefined,clock),pick)
  const places=require('./places.cjs').session(new (require('./memory.cjs').Store)(root,undefined,clock),connection.send)
  const page=pathToFileURL(path.join(__dirname,'index.html')).href
  const win=new BrowserWindow({width:920,height:680,minWidth:420,minHeight:540,
    autoHideMenuBar:true,show,backgroundColor:'#141322',webPreferences:{
      preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  if(process.env.WD_DEV==='1')win.maximize()
  const wc=win.webContents
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  wc.on('will-navigate',e=>e.preventDefault())
  wc.session.setPermissionRequestHandler((_,__,cb)=>cb(false))
  wc.session.setPermissionCheckHandler(()=>false)
  wc.session.webRequest.onBeforeRequest((d,cb)=>cb({cancel:!d.url.startsWith(pathToFileURL(__dirname+path.sep).href)}))
  wc.on('will-prevent-unload',e=>{
    if(dialog.showMessageBoxSync(win,{message:'You have unsaved changes.',buttons:['Keep editing','Discard changes'],defaultId:0,cancelId:0})===1)e.preventDefault()
  })
  let firstOpen=true,signinResult=process.env.WD_SIGNIN_RESULT
  ipcMain.handle('local',async ({senderFrame},op,x)=>{
    if(senderFrame!==wc.mainFrame||senderFrame.url!==page)throw Error('Access denied')
    if(op==='places'){
      try{return await places(x)}catch{return {error:'Could not verify the folder or this version. Check access and search again.'}}
    }
    if(op==='obsidian'){
      if(!x?.approved||!['check','open','install'].includes(x.action)||process.env.WD_MODE!=='studio')return {error:'Choose an option first.'}
      try{
        const state=handle('inspect',{}).value
        if(!state.protectedNow||state.external||state.rev!==x.rev||!state.wired)return {error:'Please review your notes first.'}
        const value=await require('./obsidian.cjs').request(x.action)
        if(value==='returned'&&!win.isDestroyed()){win.show();win.focus()}
        return {value,configured:require('node:fs').existsSync(path.join(state.paths.workspace,'.obsidian'))}
      }catch{return {error:'Could not open the desktop helper. Your notes are still here.'}}
    }
    if(op==='chooseWriting'||op==='linkWriting'){
      try{return await writing(op,x)}catch{return {error:'Could not verify this selection. Check your files and try again.'}}
    }
    if(op==='zoom'){
      if(Number.isInteger(x.level)&&x.level>=90&&x.level<=200)wc.setZoomFactor(x.level/100)
      return {}
    }
    if(op==='cancelSetup'){win.close();return {}}
    if(op==='checkSetup'){
      if(x?.approved!==true)return {error:'Choose whether to check this computer first.'}
      // Only check the bundled programs inside Willow’s sandbox.
      const fs=require('node:fs')
      const ready=['codex','chromium'].every(name=>{
        try{fs.accessSync('/usr/bin/'+name,fs.constants.X_OK);return true}catch{return false}
      })
      return {value:{ready,available:connection.status().available}}
    }
    if(op==='access'){
      const signin=signinResult
      signinResult=undefined
      return {value:{...connection.status(),signin}}
    }
    if(op==='signin'){
      const account=connection.status()
      if(!account.installed||account.available||x?.approved!==true)return {error:'Check your connection in Settings.'}
      ai.stop()
      await connection.change(false)
      // The renderer checks that its current input is protected first.
      setImmediate(()=>app.exit(42))
      return {value:true}
    }
    if(op==='connect'){
      ai.stop()
      try{return {value:await connection.change(x.enabled)}}catch(e){return {error:e.message}}
    }
    if(op==='stop'){ai.stop();return {}}
    if(op==='feedback'){
      try{return await ai.feedback(x)}catch{return {error:'No feedback available. Your writing is unchanged.'}}
    }
    if(op==='ask'){
      if(process.env.WD_MODE==='studio'&&(!x||x.expanded||x.recall||!['plan','chat','discover','excerpt'].includes(x.mode)||x.mode==='chat'&&!x.natural&&!x.changes))return {error:'Choose a supported chat mode.'}
      if(x?.natural&&x.mode==='chat'&&process.env.WD_MODE==='studio'){
        try{
          const result=await places({op:'auto',query:x.message,rev:x.rev,continueToken:x.continueToken})
          if(result)return {places:result}
        }catch{return {error:'Could not check your old notes. Nothing sent. Check My memory.'}}
      }
      try{return await ai.ask(x,()=>{if(!wc.isDestroyed())wc.send('retry')})}
      catch(err){return {error:err.message==='LOCAL_ONLY'?'You’re offline. Open Settings to connect or keep writing on this computer.':err.message==='STALE_NOTE'?'The note changed. Find it again before sharing.':err.message==='CHECK_CHANGE'?'I couldn’t verify every change. Try one change at a time. Nothing committed.':
        err.message==='AUTH'?'Your sign-in is unavailable. Local writing still works.':
        err.message==='CONNECTION'?'I couldn’t connect to ChatGPT. Check your internet connection and try again.':
        err.message==='Stopped'?'Stopped. No notes changed.':
        'No verified reply. Check the connection or try rephrasing. Your notes have not changed.'}}
    }
    try{
      const result=handle(op,x)
      if(op==='inspect'&&firstOpen){
        firstOpen=false
        result.welcome=require('./return.cjs').welcome(result.value,clock?.())
      }
      return result
    }catch(e){
      if(e.code==='ENOSPC')return {error:'Storage is full. Reopen to check the last verified save before retrying.'}
      return {error:e.code||e instanceof SyntaxError?'Cannot verify local files. Check storage and permissions before retrying.':e.message}
    }
  })
  win.once('closed',()=>{places.cancel();connection.stop();ai.stop();ipcMain.removeHandler('local')})
  await win.loadURL(page)
  return win
}
module.exports={open}
function launch(){
  if(process.env.WD_DEV!=='1')return app.quit()
  const studio=process.env.WD_MODE==='studio'
  const week=process.env.WD_MODE==='weekend'
  const alpha=process.env.WD_MODE==='alpha'
  const chatNotes=process.env.WD_MODE==='chatnotes'
  const discovery=process.env.WD_MODE==='discovery'
  app.setPath('userData',studio?path.join(app.getPath('home'),'WD Willow Alpha','Interface'):path.join(app.getPath('appData'),week?'WD-Alpha-Week':alpha?'WD-Alpha1':chatNotes?'WD-Recall-09':discovery?'WD-Discovery-08':process.env.WD_MODE==='family'?'WD-Family-Dev-07':'WD-Willow-Dev-06'))
  if(!app.requestSingleInstanceLock())app.quit()
  else{
    app.whenReady().then(()=>open(path.join(app.getPath('home'),studio?'WD Willow Alpha':week?'WD Everyday':alpha?'WD Alpha 1':chatNotes?'WD Recall 09':discovery?'WD Discovery 08':process.env.WD_MODE==='family'?'WD Exception 071':'WD Vault OS Willow 06',...(['example','family','discovery','chatnotes','alpha','weekend'].includes(process.env.WD_MODE)?['Sam example']:[]),'Memory')))
    app.on('window-all-closed',()=>app.quit())
  }
}

module.exports.launch=launch
