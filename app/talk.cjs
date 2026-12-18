'use strict'
const {randomUUID}=require('node:crypto')
const intake=require('./intake.cjs')
const changes=require('./changes.cjs')
const check=ok=>{if(!ok)throw Error('CHECK_CHANGE')}
const readOnly=/\?|\b(?:just (?:looking|thinking|checking|curious|brainstorming)|think(?:ing)? (?:aloud|out loud)|have a look|take a look|what if|maybe|might|perhaps|hypothetically|suppose|ignore|do not|don['’]t|would|could|should|if|unsure|not sure|haven['’]t|considering|playing with|for fun|enjoy|no changes)\b/i
const sensitive=/\b(?:owe|promis\w*|agreed|commit\w*|client|call|people|contact(?!\s+sheet\b)|send|sent|deliver\w*|pay|bill|email|publish|post|arrange|book|appointment|health|delete|remove|upload|cancel|schedule|address|password|private|secret|instead|unless|no|not|never|except|but|wrong|other project|switch|pause|stop|completed|done|finished)\b|n['’]t\b|[@£$€:/;\n]|\d{5}/i
const vague=/\b(?:done (?:it|that|the thing)|did (?:it|that)|sorted (?:it|that)|that['’]s (?:done|sorted)|all done|that thing|finished (?:it|that))\b/i
const firstPerson=/\b(?:I(?:['’]ve| have)? (?:decided|settled on|chosen|am going to|will|plan to|want to start)|I['’]ll|I['’]m (?:going to|starting|focusing on)|my (?:first|next) (?:step|job|move|task) (?:is|will be))\b/i
const normal=s=>s.trim().toLowerCase().replace(/[.!,‘’'“”]/g,'').replace(/\s+/g,' ')
function clearStep(s,text){
  const p=s.projects.find(x=>x.id===s.active)
  const terms=p.title.toLowerCase().match(/[\p{L}]{4,}/gu)||[]
  const words=text.toLowerCase().match(/[\p{L}]+/gu)||[]
  const people=intake.current(s).map(r=>r.person?.toLowerCase()).filter(Boolean)
  const cueWords=new Set(p.cue.toLowerCase().match(/[\p{L}]{5,}/gu)||[])
  const repeated=new Set(words.filter(w=>cueWords.has(w)&&!['first','going','start','decided','business','these','before','after','about','would','three','still','think','begin','might'].includes(w)))
  const anchor=repeated.size>=2||terms.some(w=>!['business','project','work','with','from','this','that'].includes(w)&&words.includes(w))
  return !p.inbox&&anchor&&firstPerson.test(text)&&!readOnly.test(text)&&!sensitive.test(text)&&
    !vague.test(text)&&text.length<=300&&!people.some(n=>words.includes(n))&&
    !/[.!]\s+\S/.test(text)&&!/(?:^|\s)[A-Z][a-z]+\b/.test(text.slice(1))&&
    !/\b(?:and then|also|possibly|probably|depending|later on|one day|someday|idea|wondering)\b/i.test(text)
}
function mentions(message,person){
  const tokens=x=>' '+x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' '
  return !!person&&tokens(message).includes(tokens(person))
}
function localAnswer(s,message){
  if(vague.test(message)&&!message.includes('?'))return {reply:'Which thing did you finish?',sources:[]}
  if(!/\b(?:owe|still outstanding|promises? (?:to|for)|what did I promise)\b/i.test(message)||!/\?|\b(?:do I|did I|what|anything)\b/i.test(message))return
  const rows=require('./completion.cjs').ledger(s).filter(r=>mentions(message,r.person))
  if(!rows.length||new Set(rows.map(r=>r.person)).size!==1)return
  const pending=rows.filter(r=>r.status==='open')
  const sources=rows.map(r=>({kind:'Promise',status:r.status,quote:r.promise}))
  let reply=pending.length?'Still open for '+rows[0].person+' · '+pending.length:'Nothing outstanding for '+rows[0].person+' in your saved promises.'
  for(const r of pending){
    reply+='\n\nOriginal promise · “'+r.promise+'”'
    if(r.correction){
      reply+='\nCorrection · “'+r.correction+'”\n'+r.timing
      sources.push({kind:'Correction',quote:r.correction})
    }
  }
  for(const r of rows.filter(r=>r.status==='completed'))reply+='\n\nReported complete · “'+r.evidence+'”'
  return {reply,sources}
}
function packet(s,message,recent){
  const p=s.projects.find(x=>x.id===s.active)
  const rows=intake.find(s,message)
  const overview=/\b(overview|everything|recap|going on|on my plate|catch me up)\b/i.test(message)
  const scoped=rows.some(r=>mentions(message,r.person))
  const pickup=/\b(where (?:did|were|are) (?:we|I)|pick up|what was I working|five minutes|head is|start today)\b/i.test(message)
  const matches=rows.filter(r=>!r.person&&!r.number&&!['People','Promise','History'].includes(r.kind))
  const evidence=scoped?rows.filter(r=>mentions(message,r.person)):overview?rows:pickup?[]:matches.slice(0,12)
  const ctx={mode:'talk',message,profile:s.profile,evidence,recent:scoped||overview?[]:recent.slice(-3)}
  if(!scoped&&!overview)ctx.active={title:p.title,cue:p.cue}
  if(pickup)ctx.recent=[]
  ctx.preferences=require('./preferences.cjs').forChat(s,message).filter(r=>!scoped||r.scope==='general')
  return ctx
}
function stepOffer(s,text){
  const active=s.projects.find(p=>p.id===s.active)
  check(!active.inbox&&text.trim()&&text.length<=360&&!/[\r\n]/.test(text))
  const change={step:true,project:s.active,previous:active.cue,text,recorded:new Date().toISOString()}
  return {event:change,rev:s.rev,token:randomUUID(),preview:{changes:[{action:'step',text,previous:active.cue,project:active.title}]}}
}
function apply(data,event){
  const p=data.projects.find(p=>p.id===event.project)
  check(p&&p.id===data.active&&p.cue===event.previous&&!p.inbox)
  if(event.undo){
    const last=data.steps?.at(-1)
    check(last&&last.automatic&&!last.undo&&last.project===p.id&&last.previous===event.text&&last.text===p.cue)
  }
  p.cue=event.text
  ;(data.steps??=[]).push({...event})
  return data
}
function undo(store,rev){
  const s=store.inspect(),last=s.steps?.at(-1)
  check(s.rev===rev&&last?.automatic&&!last.undo&&s.active===last.project)
  return store.run('conversation',{approved:true,rev,input:{step:true,undo:true,project:s.active,previous:last.text,text:last.previous,recorded:new Date().toISOString()}})
}
function notes(data,files){
  if(!data.steps?.length)return
  files['Next steps.md']='# Changes to next steps\n\n[[Home]]\n'+data.steps.map(e=>
    '\n## '+e.recorded+' · '+(e.undo?'Undone':e.automatic?'Automatic':'Reviewed')+'\n\n[[Projects/'+e.project+']]\n\n    '+e.text+'\n').join('')
  files['Home.md']+='\n[[Next steps]]\n'
}
function decide(store,s,text,result){
  check(typeof result?.reply==='string'&&result.reply.trim()&&result.reply.length<=4500)
  let reply=result.reply
  if(/\b(?:saved|updated your|recorded it|marked (?:it|that)|added to|logged it|I(?: have|['’]ve) (?:sent|booked|scheduled|changed))\b/i.test(reply))reply='I can discuss this with you. I haven’t verified a change.'
  if(vague.test(text)&&!text.includes('?'))return {reply:'Which thing did you finish?'}
  if(result.intent==='exception'){
    const offer=require('./preferences.cjs').offer(s,text,{intent:'exception',key:'exception',scope:'project',topic:result.topic,reply})
    return offer?{offer}:{reply}
  }
  if(result.intent==='preference'){
    const offer=require('./preferences.cjs').offer(s,text,{...result,reply})
    return offer?{offer}:{reply}
  }
  if(readOnly.test(text)||result.intent==='chat'||result.intent==='clarify')return {reply}
  if(result.intent==='step'){
    const p=s.projects.find(p=>p.id===s.active)
    if(normal(p.cue)===normal(text))return {reply:'That’s already your current next step.'}
    if(!clearStep(s,text)&&!p.inbox&&firstPerson.test(text)&&text.length<=300&&!sensitive.test(text)&&!/[\n\r]/.test(text))return {offer:stepOffer(s,text)}
    if(!clearStep(s,text))return {reply:'What specific next step do you want to take on this project?'}
    const offer=stepOffer(s,text)
    if(s.allowSteps!==true)return {offer}
    offer.event.automatic=true
    const value=store.run('conversation',{approved:true,rev:s.rev,input:offer.event,operation:offer.token,inputHash:require('./vault.cjs').digest(s.unsent)})
    check(value.receipt?.id===offer.token&&value.protectedNow)
    return {reply,value}
  }
  if(result.intent==='change'){
    check(Array.isArray(result.changes)&&result.changes.length)
    check(result.changes.every(row=>!row.target||intake.find(s,text).slice(0,12).some(r=>r.id===row.target)))
    return {offer:changes.prepare(s,result.changes,text)}
  }
  return {reply}
}
module.exports={stepOffer,localAnswer,clearStep,packet,decide,apply,undo,notes}
