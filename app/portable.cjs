'use strict'
// Engineering rehearsal only. A frozen, explicitly approved set of v1
// records and authored draft files, never an active pointer or sync mirror.
const fs=require('node:fs'),path=require('node:path')
const {ensure,render}=require('./records.cjs')
const {catalogue,draftName,digest}=require('./vault.cjs')
const {ledger}=require('./completion.cjs')
const {Store}=require('./memory.cjs')
const domains=['profile','active','projects','thoughts','events','steps','preferences','journal','work','summaries','capture','wired','layout']
function inspect(store){
 const s=store.inspect()
 ensure(s.phase==='open'&&s.protectedNow&&!s.external)
 const {s:current}=store.read()
 ensure(s.rev===current.rev&&!current.pending)
 const data=store.snapshot(current,current.head)
 const portable=catalogue(store.live)
 const unmatched=Object.keys(data).filter(k=>!domains.includes(k))
 ensure(portable.active===data.active&&portable.projects.length===data.projects.length)
 for(const p of data.projects){
  const r=portable.projects.find(r=>r.id===p.id)
  ensure(r&&r.draft===p.draft)
  if(p.title!==r.title||p.cue!==r.cue)unmatched.push('display formatting · '+p.id)
 }
 const files=render(data),unknown=[]
 function walk(dir,prefix=''){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
   const name=prefix+entry.name
   if(entry.isDirectory()&&!prefix&&['Drafts','Everyday','Knowledge','Projects','Writing'].includes(name))walk(path.join(dir,name),name+'/')
   else if(!Object.hasOwn(files,name))unknown.push(name)
  }
 }
 walk(store.live)
 const records=Object.fromEntries(domains.filter(k=>Object.hasOwn(data,k)).map(k=>[k,data[k]]))
 const drafts={}
 records.projects=records.projects.map(({draft,...p})=>{
  drafts[draftName(p.id)]=draft
  return {...p,draftHash:digest(draft)}
 })
 const ids=ledger(data).map(r=>({number:r.number,id:digest(JSON.stringify([data.events[r.number-1],r.number]))}))
 const document='# Willow · portable records v1\n\n'+Object.entries({...records,ids}).map(([key,value])=>'## '+key+'\n\n    '+JSON.stringify(value)+'\n').join('\n')
 const hash=digest(document)
 return {rev:s.rev,unknown,unmatched,hash,document,drafts}
}
function preview(store){
 const {rev,unknown,unmatched,hash,drafts,document}=inspect(store)
 return {rev,unknown,unmatched,hash,bytes:Buffer.byteLength(document)+Object.values(drafts).reduce((n,s)=>n+Buffer.byteLength(s),0),partial:!!(unknown.length||unmatched.length)}
}
function freeze(store,dir,review,approved){
 ensure(approved===true&&path.resolve(dir)===dir&&fs.realpathSync(path.dirname(dir))===path.dirname(dir)&&!dir.startsWith(store.root+'/'))
 const x=inspect(store)
 ensure(x.rev===review.rev&&x.hash===review.hash&&!x.unmatched.length&&JSON.stringify(x.unknown)===JSON.stringify(review.unknown))
 fs.mkdirSync(dir,{mode:0o700})
 fs.mkdirSync(dir+'/Drafts',{mode:0o700})
 for(const [name,body] of Object.entries({...x.drafts,'Records.md':x.document}))fs.writeFileSync(dir+'/'+name,body,{flag:'wx',mode:0o600,flush:true})
 ensure(inspect(store).hash===review.hash)
 read(dir,review.hash)
}
function read(dir,hash){
 const document=require('./vault.cjs').read(dir,'Records.md')
 ensure(digest(document)===hash)
 const data={}
 for(const [,key,json] of document.matchAll(/^## (\w+)\n\n    (.+)$/gm)){
  ensure((domains.includes(key)||key==='ids')&&!Object.hasOwn(data,key))
  data[key]=JSON.parse(json)
 }
 for(const p of data.projects){
  ensure(/^[a-f0-9-]{36}$/.test(p.id))
  p.draft=require('./vault.cjs').read(dir,draftName(p.id))
  ensure(digest(p.draft)===p.draftHash)
  delete p.draftHash
 }
 ensure(JSON.stringify(ledger(data).map(r=>({number:r.number,id:digest(JSON.stringify([data.events[r.number-1],r.number]))})))===JSON.stringify(data.ids))
 delete data.ids
 render(data)
 return data
}
// Use only with the independently retained digest of a trusted local
// rehearsal. No renderer or provider can select a destination or invoke this.
function rebuild(dir,hash,destination,approved){
 ensure(approved===true&&!path.resolve(destination).startsWith(dir+'/'))
 return Store.rehearse(destination,read(dir,hash))
}
module.exports={preview,freeze,read,rebuild}
