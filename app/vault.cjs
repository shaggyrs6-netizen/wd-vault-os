'use strict'
const fs=require('node:fs'),path=require('node:path')
const {createHash}=require('node:crypto')
const {ensure,render,project}=require('./records.cjs')
const digest=x=>createHash('sha256').update(x).digest('hex')
const projectName=id=>'Projects/'+id+'.md'
const draftName=id=>'Drafts/'+id+'-draft.md'
function read(root,name){
 const p=path.resolve(root,name)
 ensure(p.startsWith(root+path.sep)&&fs.realpathSync(p)===p,'A note was redirected.')
 const fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
 try{
  const stat=fs.fstatSync(fd)
  ensure(stat.isFile()&&stat.nlink===1&&stat.size<=1600000)
  const b=fs.readFileSync(fd)
  ensure(require('node:buffer').isUtf8(b)&&!b.includes(0))
  return b.toString()
 }finally{fs.closeSync(fd)}
}
// A project owns one editable line. Text after the navigation and any generated history
// belongs to the owner and is excluded from assistant prompts.
function edited(item,expected,actual){
 const prefix=expected.slice(0,expected.indexOf('## Pick up here\n\n')+'## Pick up here\n\n'.length)
 const base=expected.slice(prefix.length).split('\n')[0]
 const fixed=expected.slice(prefix.length+base.length,expected.length-(item.ownerText||'').length)
 ensure(actual.startsWith(prefix)&&actual.length<=500000)
 const cue=actual.slice(prefix.length).split('\n')[0]
 const rest=actual.slice(prefix.length+cue.length)
 ensure(rest.startsWith(fixed)&&cue===cue.trim()&&!/[\r\[\]<>|#*_\x60~]/.test(cue))
 const next=cue===base?item.cue:cue
 project({...item,cue:next})
 return {cue:next,ownerText:rest.slice(fixed.length)}
}
function examine(root,data){
 const files=render(data),changes=[],blocked=[],next=structuredClone(data)
 const paths=data.layout===3?require('./layout.cjs').names(data):new Map()
 const mapped=n=>paths.has(n.slice(0,-3))?paths.get(n.slice(0,-3))+'.md':n
 for(const p of next.projects){
  const old={...p}
  for(const [field,name] of [['cue',mapped(projectName(p.id))],['draft',mapped(draftName(p.id))]]){
   let actual
   try{
    actual=read(root,name)
    if(actual===files[name])continue
    if(field==='draft'){project({...p,draft:actual});p.draft=actual}
    else Object.assign(p,edited(p,files[name],actual))
    changes.push({id:p.id,title:p.title,field,name,from:old[field],to:p[field],digest:digest(actual),prose:old.ownerText!==p.ownerText})
   }catch{blocked.push({id:p.id,title:p.title,name})}
  }
 }
 return {changes,blocked,next,token:digest(JSON.stringify([changes,blocked]))}
}
// Rebuild a read-only catalogue from plain files, without assuming trust in the old profile.
function catalogue(root){
 const text=name=>read(root,name)
 const selected=text('Where I left off.md').match(/\[\[Projects\/([^|\]]+)\|/)?.[1]
 let focus
 const dir=path.join(root,'Projects')
 ensure(fs.realpathSync(dir)===dir)
 const projects=fs.readdirSync(dir).filter(n=>n.endsWith('.md')).flatMap(n=>{
  const body=text('Projects/'+n)
  const marker=body.match(/^---\ncssclasses: \[wd-project\]\n---\n\n%% willow ([a-f0-9-]{36}) %%\n/)
  if(!marker&&!/^[a-f0-9-]{36}\.md$/.test(n))return []
  const id=marker?marker[1]:n.slice(0,-3)
  const m=body.slice(marker?.[0].length||0).match(/^# (.+)\n\n## Pick up here\n\n([^\n]+)\n\n\[\[Drafts\/([^|/\\\]]+)\|/)
  ensure(m&&(!marker?m[3]===id+'-draft':true))
  if(n.slice(0,-3)===selected)focus=id
  return [{id,title:m[1],cue:m[2],draft:text('Drafts/'+m[3]+'.md'),body}]
 })
 ensure(new Set(projects.map(p=>p.id)).size===projects.length)
 ensure(projects.some(p=>p.id===focus))
 const records={}
 for(const name of ['About me','My assistant','Working preferences','Promises','My memory','Working history','Next steps','Conversation updates','Focused List','Home']){
  if(fs.existsSync(path.join(root,name+'.md')))records[name]=text(name+'.md')
 }
 return {phase:'portable',active:focus,projects,records}
}
module.exports={read,examine,catalogue,projectName,draftName,digest}
