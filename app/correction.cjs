'use strict'
const {randomUUID}=require('node:crypto')
const {ledger}=require('./completion.cjs')
function check(ok){if(!ok)throw Error('Check the original promise and the correction.')}
function prepare(s,raw,message,exact){
  check(Object.keys(raw).every(k=>['reopen','reason','promise','when'].includes(k)))
  const rows=ledger(s)
  const old=rows.find(r=>r.number===raw.reopen&&r.status==='completed')
  check(old&&old.person)
  const reason=exact(raw.reason,message)
  check(reason.toLowerCase().includes(old.person.toLowerCase()))
  check(!/\?|\b(if|might|maybe|suppose|would|could)\b/i.test(message))
  check(/\b(wrong|mistake|incorrect|instead|still need|not yet|never)\b|n['’]t\b/i.test(reason))
  const promise=raw.promise?exact(raw.promise,message):''
  const when=raw.when?exact(raw.when,message,80):''
  check(!when||promise.includes(when))
  if(promise){
    check(/\b(promised|agreed|committed)\b/i.test(promise))
    check(!/\b(not|never)\b|n['’]t\b/i.test(promise))
    check(!rows.some(r=>r.person===old.person&&r.promise.toLowerCase()===promise.toLowerCase()))
  }
  const event={reopen:old.number,focus:s.events[old.number-1].focus,person:old.person,reason,promise,when,recorded:new Date().toISOString()}
  const active=s.projects.find(p=>p.id===s.active)
  return {token:randomUUID(),rev:s.rev,event,preview:{...event,focus:active.title,cue:active.cue,original:old.promise,project:old.project}}
}
function apply(s,e){
  const old=ledger(s).find(r=>r.number===e.reopen)
  check(old&&old.status==='completed'&&old.person===e.person&&s.events[e.reopen-1].focus===e.focus)
  s.events.push(e)
  return s
}
function detail(data,e,files,people,label){
  const link=e.focus===null?'[[My memory]]':'[[Projects/'+e.focus+'|'+label(data.projects.find(p=>p.id===e.focus).title)+']]'
  const date=e.recorded.slice(0,10)
  const body=['Correction · '+e.reason,'Reopened · '+data.events[e.reopen-1].promise,
    'Original timing retained for history. No revised deadline recorded.',e.promise&&'Separate promise · '+e.promise].filter(Boolean).join('\n\n')
  people.get(e.person.toLowerCase()).items.push(date+' · '+link+'\n\n'+body)
  if(e.focus!==null)files['Projects/'+e.focus+'.md']+='\n## Correction · '+date+'\n\n'+body+'\n\n[[Promises]] · [[Working history]]\n'
  return '\n## '+date+' · '+link+'\n\n'+body+'\n'
}
// An ambiguous report may offer choices. Only a user-selected record can reach review.
function choices(s,message){
  if(!/\b(done|finished|completed|sorted|did|taken care of)\b/i.test(message)||
    /\?|n['’]t\b|\b(if|not|never|maybe|might|would|almost|think|wrong|instead|off the record)\b/i.test(message))return []
  const named=ledger(s).filter(r=>r.status==='open'&&r.person&&message.toLowerCase().includes(r.person.toLowerCase()))
  if(named.length<2||new Set(named.map(r=>r.person)).size!==1)return []
  return named
}
function select(s,row,message){
  check(choices(s,message).some(r=>r.number===row.number))
  const p=s.projects.find(p=>p.id===s.active)
  check(message.length<420&&!/[\x00-\x1f\[\]<>|]/.test(message))
  const event={completed:row.number,person:row.person,evidence:message,confirmed:row.promise,
    focus:p.id,cue:p.cue,keepFocus:true,recorded:new Date().toISOString()}
  return {token:randomUUID(),rev:s.rev,event,preview:{...event,focus:p.title,original:row.promise}}
}
module.exports={prepare,apply,detail,choices,select}
