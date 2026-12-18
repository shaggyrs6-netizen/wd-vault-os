'use strict'
const correction=require('./correction.cjs')
const completion=require('./completion.cjs')
const {randomUUID}=require('node:crypto')
function check(ok){if(!ok)throw Error('This change needs clarification. Nothing saved.')}
function exact(value,message,max=420){
  check(typeof value==='string'&&value.trim()&&value.length<=max&&value.isWellFormed()&&!/[\x00-\x1f\[\]<>|]/.test(value)&&message.includes(value))
  return value
}
// Build the only permitted operation. Never forward arbitrary provider fields.
function prepare(s,raw,message){
  if(raw&&Object.hasOwn(raw,'reopen'))return correction.prepare(s,raw,message,exact)
  if(raw&&Object.hasOwn(raw,'completed'))return completion.prepare(s,raw,message,exact)
  check(raw&&Object.keys(raw).every(k=>['focus','pause','cue','person','contact','promise','when','reason'].includes(k)))
  const match=t=>s.projects.find(p=>p.title===t)
  const active=match(raw.focus),held=raw.pause?match(raw.pause):null
  check(active&&(!raw.pause||held&&held!==active&&!held.parked))
  const event={focus:active.id,pause:held?.id||null,recorded:new Date().toISOString()}
  for(const key of ['reason','person','contact','promise','when']){
    event[key]=raw[key]?exact(raw[key],message,key==='person'||key==='when'?80:420):''
  }
  check(!held||event.reason)
  check(!event.person||event.contact||event.promise)
  check(!event.when||event.promise.includes(event.when))
  check(typeof raw.cue==='string'&&raw.cue.trim()&&raw.cue.length<=360&&!/[\x00-\x1f\[\]<>|]/.test(raw.cue))
  event.cue=raw.cue.trim()
  check(!(s.events||[]).some(e=>['focus','pause','person','promise','contact','cue','reason','when'].every(k=>e[k]===event[k])))
  return {token:randomUUID(),rev:s.rev,event,preview:{...event,focus:active.title,pause:held?.title||''}}
}
function apply(data,event){
  if(event.reopen)return correction.apply(data,event)
  if(event.completed)return completion.apply(data,event)
  const active=data.projects.find(p=>p.id===event.focus)
  check(active)
  if(event.pause){
    const held=data.projects.find(p=>p.id===event.pause)
    check(held&&held!==active&&!held.parked)
    held.parked=true
    held.paused=true
  }
  active.parked=false
  delete active.paused
  active.cue=event.cue
  data.active=active.id
  ;(data.events??=[]).push(event)
  return data
}
function notes(data,files,label){
  if(!data.events?.length)return
  const project=id=>data.projects.find(p=>p.id===id)
  let log='# Working history\n\n[[Home]] · [[Focused List]]\n'
  const people=new Map(),promises=[]
  for(const e of data.events){
    if(e.reopen){log+=correction.detail(data,e,files,people,label);continue}
    if(e.completed){log+=completion.detail(data,e,files,people,label);continue}
    const p=project(e.focus),file=p?'Projects/'+p.id:'My memory',link=!p?'[[My memory]]':'[['+file+'|'+label(p.title)+']]'
    const day=e.recorded.slice(0,10)
    let text='\n## '+day+' · '+link+'\n\n'+label(e.cue)+'\n'
    if(e.pause)text+='\nPaused · [['+'Projects/'+e.pause+'|'+label(project(e.pause).title)+']]\n'
    if(e.reason)text+='\n> '+e.reason+'\n'
    if(e.person){
      const key=e.person.toLowerCase()
      if(!people.has(key))people.set(key,{name:e.person,items:[]})
      people.get(key).items.push(day+' · '+link+'\n\n'+[e.contact,e.promise].filter(Boolean).join('\n\n'))
      text+='\n[[People|'+e.person+']] · '+e.contact+'\n'
    }
    if(e.promise){
      promises.push('- '+day+' · '+link+' · '+(e.person?e.person+' · ':'')+e.promise)
      text+='\n[[Promises]] · '+e.promise+'\n'
    }
    log+=text
    if(p)files[file+'.md']+=text.replace(link,'[[Working history]]')
  }
  files['Working history.md']=log
  files['Home.md']+='\n[[Working history]]\n'
  if(people.size){
    files['People.md']='# People\n\n[[Home]]\n'+[...people.values()].map(p=>'\n## '+p.name+'\n\n'+p.items.join('\n\n')+'\n').join('')
    files['Home.md']+='\n[[People]]\n'
  }
  if(promises.length){
    files['Promises.md']='# Promises recorded\n\n[[Home]] · [[Working history]]\n\n'+promises.join('\n')+'\n'
    if(data.events.some(e=>e.completed||e.sourceId))files['Promises.md']=completion.promiseNote(data,label)
    files['Home.md']+='\n[[Promises]]\n'
  }
}
module.exports={prepare,apply,notes}
