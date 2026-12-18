'use strict'
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto')
const {invoke}=require('./assistant.cjs')
function studio(root,enabled,delegate=invoke){
 const base=path.dirname(root),file=path.join(base,'connection'),auth='/auth'
 const status=()=>({installed:enabled,available:!enabled||fs.existsSync(auth),
   online:!enabled||fs.existsSync(auth)&&fs.existsSync(file)&&fs.realpathSync(file)===file&&fs.readFileSync(file,'utf8')==='approved'})
 let probe
 function grant(on){
   const tmp=file+'.'+randomUUID()
   fs.writeFileSync(tmp,on?'approved':'offline',{flag:'wx',mode:0o600})
   fs.renameSync(tmp,file)
 }
 async function change(on){
   if(!enabled||typeof on!=='boolean')throw Error('Choose a connection first.')
   if(!on){probe?.abort();grant(false);return status()}
   if(!status().available)throw Error('Choose Sign in to ChatGPT in Settings. You can keep writing here.')
   if(probe)throw Error('Already checking.')
   probe=new AbortController()
   try{
     grant(true)
     const reply=await delegate({mode:'probe'},probe.signal)
     if(!reply.ready||probe.signal.aborted)throw Error()
     return status()
   }catch{grant(false);throw Error('Could not verify Codex. You can write locally and reconnect later.')}
   finally{probe=null}
 }
 function send(...args){
   if(probe||!status().online)throw Error('LOCAL_ONLY')
   return delegate(...args)
 }
 return {status,change,send,stop:()=>probe?.abort()}
}
module.exports={studio}
