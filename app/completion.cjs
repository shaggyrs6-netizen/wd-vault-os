'use strict'
const {randomUUID}=require('node:crypto')
function requireValid(ok){
  if(!ok)throw Error('Check which promise was completed and what changed.')
}
// One-based positions are stable in this append-only event history.
function ledger(data){
  const rows=new Map()
  for(const [i,e] of (data.events||[]).entries()){
    if(e.promise)rows.set(i+1,{number:i+1,project:e.focus===null?null:data.projects.find(p=>p.id===e.focus).title,
      person:e.person,promise:e.promise,status:'open'})
    if(e.reopen){
      const row=rows.get(e.reopen)
      requireValid(row&&row.status==='completed'&&row.person===e.person)
      delete row.evidence
      Object.assign(row,{status:'open',correction:e.reason,timing:'Original deadline only. No revised deadline recorded.'})
    }
    if(e.completed){
      const row=rows.get(e.completed)
      requireValid(row&&row.status==='open'&&row.person===e.person)
      Object.assign(row,{status:'completed',evidence:e.evidence})
    }
  }
  return [...rows.values()]
}
function prepare(s,raw,message,exact){
  requireValid(Object.keys(raw).every(k=>['completed','evidence','feedback','change','suggestion','focus','reason'].includes(k)))
  const prior=ledger(s).find(p=>p.number===raw.completed&&p.status==='open')
  requireValid(prior)
  const subject=prior.project===null?s.projects.find(p=>p.id===s.active):s.projects.find(p=>p.title===prior.project)
  const next=s.projects.find(p=>p.title===raw.focus)
  requireValid(next&&subject&&s.active===subject.id)
  const switching=subject!==next
  const event={completed:prior.number,person:prior.person,focus:next.id,pause:switching?subject.id:null,
    recorded:new Date().toISOString(),cue:switching?next.cue:'Choose the next step when ready.'}
  for(const key of ['evidence','feedback','change','suggestion','reason'])
    event[key]=raw[key]?exact(raw[key],message):''
  requireValid(event.evidence&&(!switching||event.reason))
  // Reject common negative, conditional and speculative claims even if the model clipped the quote.
  const pos=message.indexOf(event.evidence)
  const sentence=message.slice(0,pos).split(/[.!?\n]/).pop()+event.evidence+message.slice(pos+event.evidence.length).split(/[.!\n]/)[0]
  requireValid(!/\?|\b(?:not|never|almost|if|might|would|could|will|maybe|planning|intend|suppose|think|unsure)\b|n['’]t\b/i.test(sentence))
  requireValid(/\b(?:sent|finished|completed|delivered|paid|done|submitted|returned|gave|emailed|called|shared|posted|handed|uploaded|filed)\b/i.test(event.evidence))
  if(prior.person){
    const literal=prior.person.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')
    requireValid(new RegExp('(?:^|[^\\p{L}\\p{N}])'+literal+'(?:$|[^\\p{L}\\p{N}])','iu').test(event.evidence))
  }
  const other=ledger(s).filter(p=>p.person===prior.person&&p.status==='open')
  requireValid(other.length===1)
  if(prior.project===null){
    requireValid(!switching)
    Object.assign(event,{keepFocus:true,confirmed:prior.promise,cue:subject.cue})
  }
  const preview={...event,focus:next.title,pause:switching?subject.title:'',original:prior.promise}
  return {token:randomUUID(),rev:s.rev,event,preview}
}
function apply(data,event){
  const prior=ledger(data).find(p=>p.number===event.completed&&p.status==='open')
  requireValid(prior&&prior.person===event.person)
  const subject=data.projects.find(p=>p.title===prior.project)
  const next=data.projects.find(p=>p.id===event.focus)
  if(event.keepFocus){
    requireValid(next&&next.id===data.active&&prior.promise===event.confirmed)
    data.events.push(event)
    return data
  }
  requireValid(next&&subject.id===data.active)
  if(subject!==next){
    requireValid(event.pause===subject.id&&event.cue===next.cue)
    subject.paused=subject.parked=true
    subject.cue='On hold.'+(event.change?' '+event.change:'')+(event.suggestion?' Tentative only. '+event.suggestion:'')
    if(subject.cue.length>360)subject.cue='On hold. See the project history for details.'
  }
  next.parked=false
  delete next.paused
  next.cue=event.cue
  data.active=next.id
  data.events.push(event)
  return data
}
function detail(data,e,files,people,label){
  const old=data.events[e.completed-1],subject=data.projects.find(p=>p.id===old.focus)
  const link=p=>!p?'[[My memory]]':'[[Projects/'+p.id+'|'+label(p.title)+']]'
  const day=e.recorded.slice(0,10),focus=data.projects.find(p=>p.id===e.focus)
  const body=['Completed · '+e.evidence,e.confirmed&&'Confirmed selection · '+e.confirmed,e.feedback&&'Feedback · '+e.feedback,e.change&&'Change · '+e.change,
    e.suggestion&&'Tentative only · '+e.suggestion,e.reason&&'Priority · '+e.reason].filter(Boolean).join('\n\n')
  if(e.person)people.get(e.person.toLowerCase()).items.push(day+' · '+link(subject)+'\n\n'+body)
  if(subject)files['Projects/'+subject.id+'.md']+='\n## Update · '+day+'\n\n'+body+'\n\n[[Promises]] · [[Working history]]\n'
  return '\n## '+day+' · '+link(subject)+'\n\n'+body+'\n\nFocus · '+link(focus)+'\n'
}
function promiseNote(data,label){
  const rows=ledger(data)
  const section=status=>rows.filter(r=>r.status===status).map(r=>{
    const original=data.events[r.number-1]
    return '- '+original.recorded.slice(0,10)+' · '+(original.focus===null?'[[My memory]]':'[[Projects/'+original.focus+'|'+label(r.project)+']]')+' · '+r.person+' · '+r.promise+
      (r.correction?'\n  - Correction · '+r.correction+'\n  - '+r.timing:'')+(r.evidence?'\n  - Reported complete · '+r.evidence:'')
  }).join('\n')||'None recorded.'
  return '# Promises\n\n[[Home]] · [[Working history]]\n\n## Outstanding\n\n'+section('open')+'\n\n## Completed\n\n'+section('completed')+'\n'
}
module.exports={ledger,prepare,apply,detail,promiseNote}
