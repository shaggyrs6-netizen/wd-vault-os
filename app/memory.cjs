'use strict'
const fs=require('node:fs'),path=require('node:path'),{randomUUID,createHash}=require('node:crypto')
const {ensure,setup,change,render}=require('./records.cjs')
const {DatabaseSync}=require('node:sqlite')
const daily=require('./everyday.cjs')
const vault=require('./vault.cjs')
const managedProject=k=>/^(Projects|Drafts)\//.test(k)
const patterns=require('./patterns.cjs')
const session=randomUUID()
const hash=s=>createHash('sha256').update(s).digest('hex')
const conflict='A note changed outside WD. Both versions are preserved. Review the files before continuing.'
const unsafe='This location has been redirected or changed. Saving is blocked.'
function stat(p){
  try{return fs.lstatSync(p)}catch(e){if(e.code==='ENOENT')return null;throw e}
}
function folder(p,create=false){
  if(create&&!stat(p))fs.mkdirSync(p,{mode:0o700})
  ensure(stat(p)?.isDirectory()&&fs.realpathSync(p)===p,unsafe)
}
function bytes(p){
  const s=stat(p)
  if(!s)return null
  ensure(s.isFile()&&s.nlink===1&&s.size<=16000000&&fs.realpathSync(p)===p,unsafe)
  return fs.readFileSync(p)
}
function equal(p,expected){
  const b=bytes(p)
  return expected===undefined?b===null:b!==null&&b.equals(Buffer.from(expected))
}
function syncDir(p){
  if(process.platform==='win32')return
  const fd=fs.openSync(p,'r')
  try{fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
}
function writeNew(p,body){
  const fd=fs.openSync(p,'wx',0o600)
  try{fs.writeFileSync(fd,body);fs.fsyncSync(fd)}finally{fs.closeSync(fd)}
  ensure(equal(p,body),'Could not verify saved bytes.')
  syncDir(path.dirname(p))
}
function publish(p,body,expected,external=false){
  const parent=path.dirname(p)
  folder(parent)
  ensure(equal(p,expected),conflict)
  const stage=path.join(parent,'.wd-'+randomUUID()+'.tmp')
  writeNew(stage,body)
  ensure(equal(p,expected),conflict)
  if(expected===undefined){
    fs.linkSync(stage,p)
    fs.unlinkSync(stage)
  }else if(external&&process.platform==='linux'){
    const swap=()=>require('node:child_process').execFileSync('/usr/bin/python3',['-IB',path.join(__dirname,'exchange.py'),stage,p])
    swap()
    if(!equal(stage,expected)){
      if(equal(p,body))swap()
      syncDir(parent)
      throw Error(conflict)
    }
    fs.unlinkSync(stage)
  }else fs.renameSync(stage,p)
  syncDir(parent)
  ensure(equal(p,body),conflict)
}
function file(root,name){
  const p=path.join(root,name)
  ensure(p.startsWith(root+path.sep),unsafe)
  folder(path.dirname(p))
  return p
}
function verify(root,files){
  folder(root)
  for(const [k,s] of Object.entries(files))ensure(equal(file(root,k),s),conflict)
}
function workFolders(root){
  folder(root)
  for(const dir of ['Everyday','Knowledge','Writing'])folder(path.join(root,dir),true)
}
function makeRoot(root){
  fs.mkdirSync(root,{mode:0o700})
  for(const dir of ['Projects','Drafts'])folder(path.join(root,dir),true)
  syncDir(root);syncDir(path.dirname(root))
}
const owner='wd-integrated-0.1'
class Store{
  constructor(root,inject=()=>{},clock=()=>new Date()){
    this.clockInjected=arguments.length>=3&&typeof arguments[2]==='function'
    this.clock=clock
    this.root=path.resolve(root);this.inject=inject
    this.live=path.join(this.root,'Workspace')
    this.back=path.join(this.root,'Recovery')
    this.state=path.join(this.root,'state.json')
  }
  read(){
    folder(this.root)
    const raw=bytes(this.state)
    ensure(raw,'This folder already contains data. Choose a new, empty location.')
    const s=JSON.parse(raw.toString())
    ensure(s.owner===owner&&s.version===1&&Number.isSafeInteger(s.rev)&&s.rev>=0,unsafe)
    return {s,raw}
  }
  update(raw,s){
    const body=JSON.stringify(s)
    ensure(Buffer.byteLength(body)<15000000,'This preview has reached its workspace size limit.')
    publish(this.state,body,raw)
    return Buffer.from(body)
  }
  snapshot(s,id){
    ensure(/^[a-f0-9-]{36}$/.test(id),unsafe)
    folder(this.back)
    const root=path.join(this.back,id)
    folder(root)
    const body=bytes(path.join(root,'manifest.json'))
    ensure(body&&hash(body)===s.versions[id]?.hash,'Recovery copy failed verification.')
    const data=JSON.parse(body.toString())
    verify(root,render(data))
    return data
  }
  inspect(){
    const paths={root:this.root,progress:this.state,workspace:this.live,backup:this.back}
    if(!stat(this.root))return {phase:'start',paths}
    if(!stat(this.state)&&stat(this.live))return {phase:'detached',paths}
    const {s}=this.read()
    const out={paths,rev:s.rev,unsent:s.unsent||'',allowSteps:!!s.head&&s.allowProject===s.data.active}
    if(s.pending)return {...out,phase:'pending',id:s.pending,initial:!s.head,diverged:this.divergence(s)}
    if(!s.head)return {...out,phase:'setup',input:s.input}
    const data=s.data
    out.maintenance=s.maintainProject===data.active
    out.canUndoMaintenance=!!s.lastMaintenance&&s.lastMaintenance===s.head
    if(s.receipts?.at(-1)?.after===s.rev)out.receipt=s.receipts.at(-1)
    const files=render(data)
    const {changes,blocked,token}=vault.examine(this.live,data)
    verify(this.live,Object.fromEntries(Object.entries(files).filter(([k])=>!managedProject(k))))
    if(changes.length||blocked.length)out.external={changes,blocked,token}
    let protectedNow=false
    try{protectedNow=JSON.stringify(this.snapshot(s,s.head))===JSON.stringify(data)}catch{}
    return {...out,phase:'open',...data,routines:s.routines||{},autoRecall:s.autoRecall===true,pattern:patterns.summary(s),protectedNow,versions:Object.keys(s.versions).length}
  }
  history(project,field){
    const {s}=this.read()
    ensure(!s.pending&&s.head&&['cue','draft'].includes(field))
    const current=s.data.projects.find(p=>p.id===project)
    ensure(current)
    const seen=new Set([current[field]]),rows=[]
    for(const id of Object.keys(s.versions).reverse()){
      const old=this.snapshot(s,id).projects.find(p=>p.id===project)
      if(!old||seen.has(old[field]))continue
      seen.add(old[field])
      rows.push({id,time:s.versions[id].time,from:current[field],to:old[field],field,project,rev:s.rev})
    }
    return rows
  }
  static rehearse(destination,data){
    // The destination must be new. No inherited device grants, old input
    // or old recovery paths. The existing writer verifies all rendered files.
    const files=render(data),store=new Store(destination)
    store.begin(true)
    const {s,raw}=store.read()
    const id=randomUUID(),dest=path.join(store.back,id)
    folder(store.back,true);makeRoot(dest)
    if(data.work?.length)workFolders(dest)
    for(const [k,v] of Object.entries(files))writeNew(file(dest,k),v)
    const body=JSON.stringify(data)
    writeNew(path.join(dest,'manifest.json'),body)
    s.versions[id]={hash:hash(body),time:new Date().toISOString()}
    store.snapshot(s,id)
    s.pending=id
    store.finish(s,store.update(raw,s))
    ensure(store.inspect().protectedNow)
    return store
  }
  begin(accepted){
    ensure(accepted===true,'Choose whether to save progress here.')
    ensure(!stat(this.root),'A workspace already exists here.')
    folder(path.dirname(this.root))
    fs.mkdirSync(this.root,{mode:0o700})
    folder(this.root)
    writeNew(path.join(this.root,'.writer'),Buffer.alloc(0))
    this.update(undefined,{owner,version:1,rev:0,versions:{},input:null})
    return this.inspect()
  }
  run(op,x={}){
    if(op==='inspect'){
      const current=this.inspect()
      if(current.phase==='open'&&current.protectedNow&&!current.external&&current.work?.length){
        const preview={work:current.work,summaries:structuredClone(current.summaries)}
        if(daily.catchup(preview,current.routines,this.clock()))return this.run('catchup',{rev:current.rev,approved:true})
      }
      return current
    }
    if(op==='catalogue'){
      ensure(x.approved===true)
      return vault.catalogue(this.live)
    }
    if(op==='begin')return this.begin(x.approved)
    folder(this.root)
    const lock=path.join(this.root,'.writer')
    // Only use SQLite for its OS-backed lock. No user data or tables.
    ensure(bytes(lock)?.length===0,unsafe)
    const guard=new DatabaseSync(lock)
    try{
      try{guard.exec('BEGIN EXCLUSIVE')}catch{throw Error('Another write may be in progress. Check the workspace before retrying.')}
      const {s,raw}=this.read()
      if(x.operation){
        ensure(op==='conversation'&&x.approved===true&&/^[a-f0-9-]{36}$/.test(x.operation))
        const receipt=s.receipts?.find(r=>r.id===x.operation)
        if(receipt){
          ensure(!s.pending&&receipt.request===hash(JSON.stringify(x.input))&&receipt.before===x.rev&&receipt.after===s.rev)
          return this.inspect()
        }
      }
      if(x.inputHash)ensure(hash(s.unsent||'')===x.inputHash,'Your protected text changed. Review it again.')
      ensure(x.rev===s.rev,'This view is out of date. Reopen before saving.')
      if(['notice','patternPermission','usePattern'].includes(op)){
        ensure(!s.pending&&s.head&&x.approved===true)
        if(op==='notice'){
          if(!patterns.observe(s,session,x.kind))return null
        }else if(op==='patternPermission'){
          ensure(typeof x.enabled==='boolean')
          if(x.enabled){
            ensure(!s.data.preferences?.some(p=>p.key==='communication'),'Your existing response settings take priority.')
            s.samples=[]
          }else delete s.samples
        }else{
          x={...x,input:patterns.proposal(s)}
          op='conversation'
        }
        if(op!=='conversation'){
          s.rev++
          this.update(raw,s)
          return this.inspect()
        }
      }
      if(op==='routine'){
        ensure(s.head&&!s.pending&&x.approved===true&&typeof x.enabled==='boolean'&&['day','week'].includes(x.unit))
        ;(s.routines??={})[x.unit]=x.enabled
        s.rev++
        this.update(raw,s)
        return this.inspect()
      }
      if(op==='recallPermission'){
        ensure(!s.pending&&s.head&&x.approved===true&&typeof x.enabled==='boolean')
        s.autoRecall=x.enabled
        s.rev++
        this.update(raw,s)
        return this.inspect()
      }
      if(op==='maintenancePermission'){
        ensure(!s.pending&&s.head&&x.approved===true&&typeof x.enabled==='boolean'&&s.data.active===x.project)
        ensure(!s.data.projects.find(p=>p.id===x.project).inbox)
        s.maintainProject=x.enabled?x.project:null
        s.rev++
        this.update(raw,s)
        return this.inspect()
      }
      if(op==='stepPermission'){
        ensure(!s.pending&&s.head&&x.approved===true&&typeof x.enabled==='boolean')
        s.allowProject=x.enabled?s.data.active:null
        s.rev++
        this.update(raw,s)
        return this.inspect()
      }
      if(op==='protect'){
        ensure(!s.pending&&typeof x.text==='string'&&x.text.length<=16000&&x.text.isWellFormed())
        ensure(x.expected===(s.unsent||''),'Your local text changed. Reopen to check it.')
        s.unsent=x.text
        this.update(raw,s)
        return true
      }
      if(s.pending){
        ensure(op==='finish'&&x.approved===true&&s.pending===x.id,'Review the interrupted save first.')
        this.finish(s,raw,x.diverged)
      }else if(op==='progress'){
        ensure(!s.head,'Setup has finished.')
        s.input=setup(x.input);delete s.unsent;s.rev++;this.update(raw,s)
      }else{
        ensure(['build','edit','add','profile','conversation','reconcile','restoreField','catchup','brand'].includes(op)&&x.approved===true,'Confirm this change first.')
        ensure((op==='build')===(!s.head),'Choose a valid workspace action.')
        if(s.head){
          ensure(JSON.stringify(this.snapshot(s,s.head))===JSON.stringify(s.data),'Check the recovery copy.')
          verify(this.live,Object.fromEntries(Object.entries(render(s.data)).filter(([k])=>!managedProject(k))))
        }else ensure(s.input?.step===2&&!stat(this.live),'Review your setup and check the new location.')
        if(op==='build'&&s.input.thoughts?.some(r=>r.person||r.kind==='People'||r.kind==='Promise')){
          ensure(x.allowPeople===true,'Approve the people details or revise your wording first.')
        }
        if(op==='build'&&x.keepSource===true)s.input.keepSource=true
        if(x.input?.delegated){
          const {recorded,...requested}=x.input
          const expected=require('./maintenance.cjs').plan(s.data,requested.message)
          ensure(op==='conversation'&&x.operation&&s.maintainProject===s.data.active&&expected&&
            JSON.stringify(requested)===JSON.stringify(expected)&&(!s.unsent||s.unsent===requested.message),'Review the project update first.')
          ensure(!s.data.journal?.some(j=>j.maintenanceId===x.operation))
          x.input={...expected,recorded:this.clock().toISOString(),maintenanceId:x.operation}
        }
        if(x.input?.automatic)ensure(s.allowProject===s.data.active&&x.input.step===true&&require('./talk.cjs').clearStep(s.data,x.input.text))
        if(x.input?.preference&&x.input.key==='communication')delete s.samples
        let next
        const now=this.clock()
        if(op==='conversation'&&x.input&&this.clockInjected)x.input.recorded=now.toISOString()
        if(op==='conversation'&&x.input?.undoMaintenance){
          ensure(s.lastMaintenance===s.head&&s.head&&x.operation&&x.input.undo===true)
          next=require('./maintenance.cjs').undo(s.data,now.toISOString())
        }else if(op==='brand'){
          next={...s.data,wired:true}
        }else if(op==='catchup'){
          next=structuredClone(s.data)
        }else if(op==='reconcile'){
          const incoming=vault.examine(this.live,s.data)
          ensure(incoming.token===x.token&&incoming.changes.length,'The file changed again. Reopen to review.')
          next=incoming.next
        }else if(op==='restoreField'){
          const row=this.history(x.project,x.field).find(r=>r.id===x.id)
          ensure(row&&row.from===x.from&&row.to===x.to,'Review the recovery version again.')
          next=structuredClone(s.data)
          next.projects.find(p=>p.id===row.project)[row.field]=row.to
        }else next=change(s.data,op,op==='build'?s.input:x.input)
        if(op==='build'&&x.wired)next.wired=true
        if(op==='build'&&x.layout===3)next.layout=3
        if(!['catchup','brand'].includes(op))daily.record(s.data,next,op,x.input,{now,track:s.routines?.day||s.routines?.week})
        if(next.work?.length)daily.catchup(next,s.routines||{},now)
        const prior=s.head?render(s.data):{}
        const proposed=render(next)
        for(const [name,v] of Object.entries(proposed)){
          if(!managedProject(name)||prior[name]===v||!s.head)continue
          ensure(equal(file(this.live,name),op==='reconcile'?v:prior[name]),conflict)
        }
        if(JSON.stringify(next)===JSON.stringify(s.data))return this.inspect()
        const files=proposed,id=randomUUID(),dest=path.join(this.back,id)
        folder(this.back,true);makeRoot(dest)
        if(next.work?.length){
          workFolders(dest)
          if(s.head)workFolders(this.live)
        }
        for(const [k,v] of Object.entries(files))writeNew(file(dest,k),v)
        const body=JSON.stringify(next)
        writeNew(path.join(dest,'manifest.json'),body)
        s.versions[id]={hash:hash(body),time:new Date().toISOString()}
        this.inject('snapshot',dest)
        this.snapshot(s,id)
        if(op==='conversation'&&!x.input?.undo&&!x.input?.retire&&!x.input?.article||op==='build')s.clearAfter=true
        // Consume only the same protected lookup, in the verified save transaction.
        if(op==='add'&&x.input.localFinding&&x.answered&&x.answered===s.unsent)s.clearAfter=true
        if(x.input?.delegated)s.pendingMaintenance=id
        if(x.operation)s.operation={id:x.operation,before:s.rev,request:hash(JSON.stringify(x.input)),recovery:id}
        for(const [name,v] of Object.entries(files)){
          if(!s.head||prior[name]===v)continue
          ensure(equal(file(this.live,name),op==='reconcile'&&managedProject(name)?v:prior[name]),conflict)
        }
        s.pending=id
        const intent=this.update(raw,s)
        this.inject('intent')
        this.finish(s,intent)
      }
      return this.inspect()
    }finally{
      guard.close()
    }
  }
  divergence(s){
    if(!s.head)return []
    const old=render(s.data),next=render(this.snapshot(s,s.pending)),rows=[]
    for(const [name,v] of Object.entries(next)){
      if(!managedProject(name)||old[name]===v)continue
      const p=file(this.live,name)
      if(!equal(p,old[name])&&!equal(p,v)){
        const body=bytes(p)
        ensure(body,conflict)
        rows.push({name,digest:hash(body),actual:body.toString(),proposed:v})
      }
    }
    return rows
  }
  finish(s,intent,review=[]){
    const diff=this.divergence(s)
    ensure(JSON.stringify(diff)===JSON.stringify(review),conflict)
    const skip=new Set(diff.map(d=>d.name))
    const data=this.snapshot(s,s.pending)
    const before=s.head?render(s.data):{},next=render(data)
    if(!s.head&&!stat(this.live))makeRoot(this.live)
    folder(this.live)
    if(data.work?.length)workFolders(this.live)
    for(const [name,v] of Object.entries(next)){
      if(skip.has(name)||managedProject(name)&&before[name]===v)continue
      const p=file(this.live,name)
      ensure(equal(p,before[name])||equal(p,v),conflict)
    }
    for(const [name,v] of Object.entries(next)){
      if(skip.has(name)||managedProject(name)&&before[name]===v)continue
      const p=file(this.live,name)
      if(equal(p,v))continue
      this.inject('publish',name)
      publish(p,v,before[name],true)
    }
    verify(this.live,Object.fromEntries(Object.entries(next).filter(([k,v])=>!skip.has(k)&&(!managedProject(k)||before[k]!==v))))
    this.snapshot(s,s.pending)
    if(s.data?.active!==data.active){s.allowProject=null;s.maintainProject=null}
    s.lastMaintenance=s.pendingMaintenance===s.pending&&!skip.size?s.pending:null
    delete s.pendingMaintenance
    s.head=s.pending;s.data=data;s.rev++
    if(s.operation&&!skip.size){
      s.receipts=[...(s.receipts||[]),{...s.operation,after:s.rev,outcome:'verified'}].slice(-128)
    }
    if(s.clearAfter&&!skip.size)delete s.unsent
    delete s.clearAfter;delete s.operation
    delete s.pending;delete s.input
    this.update(intent,s)
  }
}
module.exports={Store}
