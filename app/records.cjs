'use strict'
const {randomUUID}=require('node:crypto')

const styles=['One question at a time','Short answers first','Show me the detail']
const fields={person:64,assistant:64,title:100,draft:100000,cue:360}
function ensure(ok,message='Check the current workspace before continuing.'){
  if(!ok) throw new Error(message)
}
function clean(row,k,required=false){
  const v=row?.[k]
  ensure(typeof v==='string' && v.length<=fields[k] && !v.includes('\0') && v.isWellFormed(),'Check the length or characters in '+k+'.')
  if(k!=='draft') ensure(!/[\r\n]/.test(v),'Use one line for '+k+'.')
  ensure(!required || v.trim(),'Please enter '+(k==='title'?'a project name':'where to pick up')+'.')
  return k==='draft'?v:v.trim()
}
function preferences(row){
  ensure(styles.includes(row?.style),'Choose how you like to work.')
  return {person:clean(row,'person'),assistant:clean(row,'assistant'),style:row.style}
}
function project(row,required=true){
  return {parked:row.parked===true,title:clean(row,'title',required),draft:clean(row,'draft'),cue:clean(row,'cue',required)}
}
function setup(row){
  ensure([0,1,2].includes(row?.step),'Unknown setup step.')
  for(const k of Object.keys(fields)) clean(row,k)
  ensure(styles.includes(row.style))
  const extra={}
  if(row.source!==undefined){
    ensure(typeof row.source==='string'&&row.source.length<=16000)
    extra.source=row.source
    if(row.thoughts)extra.thoughts=require('./intake.cjs').match(row.source,row.thoughts)
    if(row.inbox===true)extra.inbox=true
    if(row.keepSource===true)extra.keepSource=true
    if(row.more){
      ensure(row.step===2&&Array.isArray(row.more)&&row.more.length<=11)
      extra.more=row.more.map(p=>project(p))
      const seen=new Set()
      for(const p of [project(row),...extra.more]){
        const k=p.title.normalize().toLowerCase()
        ensure(!seen.has(k)&&row.source.includes(p.draft),'Check the project names and draft excerpts.')
        seen.add(k)
      }
    }
  }
  return {...extra,step:row.step,...Object.fromEntries([...Object.keys(fields),'style'].map(k=>[k,row[k]]))}
}
function change(previous,action,input){
  if(action==='build'&&input.more?.length){
    let data=change(previous,'build',{...input,more:undefined})
    const first=data.active
    for(const p of input.more)data=change(data,'add',p)
    data.active=first
    return data
  }
  const data=previous?structuredClone(previous):{projects:[],profile:preferences(input)}
  if(action==='conversation'&&input.article)return require('./articles.cjs').apply(data,input)
  if(action==='conversation'&&input.integrated)return require('./investigate.cjs').apply(data,input)
  if(action==='conversation'&&input.mixed)return require('./conversation.cjs').apply(data,input)
  if(action==='conversation'&&input.everyday)return require('./everyday.cjs').apply(data,input)
  if(action==='conversation'&&input.preference===true)return require('./preferences.cjs').apply(data,input)
  if(action==='conversation'&&input.step===true)return require('./talk.cjs').apply(data,input)
  if(action==='conversation'&&input.batch)return require('./changes.cjs').apply(data,input)
  if(action==='conversation')return require('./updates.cjs').apply(data,input)
  if(action==='build'||action==='add'){
    ensure((action==='build')===!previous)
    if(action==='build'&&input.source&&input.keepSource===true)data.capture=input.source
    if(action==='build')require('./intake.cjs').attach(data,input)
    const item=project(input)
    if(action==='build'&&input.inbox)item.inbox=true
    ensure(!data.projects.some(p=>p.title.normalize().toLowerCase()===item.title.normalize().toLowerCase()),'You already have a project with that name.')
    data.active=randomUUID()
    data.projects.push({...item,id:data.active})
    if(action==='add'&&input.localFinding){
      data.localFindings??=[]
      data.localFindings.push({...input.localFinding,project:data.active})
    }
  }else if(action==='edit'){
    const item=data.projects.find(p=>p.id===input.id)
    ensure(item,'Select an existing project.')
    Object.assign(item,project({...input,title:item.title}))
    delete item.paused
    data.active=item.id
  }else if(action==='profile'){
    data.profile=preferences(input)
  }else throw Error('This operation is unavailable.')
  return data
}
// User titles are display text. Only the service generates stable relative paths.
const label=s=>s.replace(/[\[\]<>|#*_`!~\\]/g,' ')
function render(data){
  let files={}, {profile,projects,active}=data
  const {person,assistant,style}=preferences(profile)
  const rows=[],parked=[],paused=[],ids=new Set()
  for(const item of projects){
    const {title,draft,cue}=project(item)
    ensure(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(item.id)&&!ids.has(item.id))
    ids.add(item.id)
    const file='Projects/'+item.id, writing='Drafts/'+item.id+'-draft'
    const link='[['+file+'|'+(label(title).trim()||'Project')+']]'
    if(!item.inbox)(item.paused?paused:item.parked?parked:rows).push('- '+link+' — '+label(cue))
    files[writing+'.md']=draft
    files[file+'.md']='# '+label(title)+'\n\n## Pick up here\n\n'+label(cue)+'\n\n[['+writing+'|Open draft]] · [[Focused List]] · [[Home]]\n'
    if(item.id===active)ensure(!item.parked)
    if(item.id===active) files['Where I left off.md']='# Pick up here\n\n'+link+'\n\n'+label(cue)+'\n\n[[Home]]\n'
  }
  ensure(ids.has(active))
  for(const r of data.localFindings||[]){
    ensure(ids.has(r.project)&&typeof r.quote==='string'&&typeof r.label==='string')
    files['Saved reference '+r.project+'.md']='# Historical reference · saved copy\n\n[[Projects/'+r.project+'|Project]]\n\n    '+r.label+'\n\n    '+r.quote+'\n'
  }
  files['About me.md']='# '+label(person||'About me')+'\n\n'+style+'\n\n[[My assistant]] · [[Home]]\n'
  files['My assistant.md']='# '+label(assistant||'Willow')+'\n\n'+style+'\n\n[[About me]] · [[Home]]\n'
  files['Focused List.md']='# Focused List\n\n'+rows.join('\n')+'\n\n[[Where I left off]] · [[Home]]\n'
  files['Home.md']='# Welcome back'+(person?', '+label(person):'')+'\n\n[[Where I left off]] · [[Focused List]] · [[About me]] · [[My assistant]]\n\n'+rows.join('\n')+'\n'
  if(parked.length) files['Home.md']+='\n## Parked ideas\n\n'+parked.join('\n')+'\n'
  if(paused.length) files['Home.md']+='\n## Paused\n\n'+paused.join('\n')+'\n'
  if(data.capture){
    files['First thought.md']=data.capture
    files['Home.md']+='\n[[First thought]]\n'
  }
  require('./preferences.cjs').notes(data,files,label)
  require('./talk.cjs').notes(data,files)
  require('./changes.cjs').notes(data,files)
  require('./intake.cjs').notes(data,files)
  require('./updates.cjs').notes(data,files,label)
  require('./everyday.cjs').notes(data,files,label)
  require('./articles.cjs').notes(data,files,label)
  require('./maintenance.cjs').notes(data,files)
  if(data.layout===3)files=require('./layout.cjs').projectView(data,files,label)
  else if(data.wired)files['Home.md']=require('./obsidian.cjs').home(data,files,label)
  for(const [file,body] of Object.entries(files)){
    if(file==='Conversation updates.md'||file==='My memory.md'||file==='First thought.md'||file.startsWith('Drafts/')) continue
    for(const m of body.replace(/^    .*$/gm,'').matchAll(/\[\[([^|\]]+)/g)) ensure(Object.hasOwn(files,m[1].split('#')[0]+'.md'),'A generated link has no destination.')
  }
  const paths=data.layout===3?require('./layout.cjs').names(data):new Map()
  for(const item of projects)if(item.ownerText){
    const key='Projects/'+item.id
    files[(paths.get(key)||key)+'.md']+=item.ownerText
  }
  return files
}
module.exports={ensure,setup,change,render,styles,project}
