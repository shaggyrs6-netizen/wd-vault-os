'use strict'
// One instance per trusted desktop session. No listener or remote credentials.
// The renderer gets opaque, single-use reviews, never an executable event.
const {Store}=require('./memory.cjs')
const {ensure}=require('./records.cjs')
const {digest}=require('./vault.cjs')
const {randomUUID}=require('node:crypto')
const {investigate,privateOnly,ranked}=require('./investigate.cjs')
const fingerprint=s=>digest(JSON.stringify([s.rev,s.active,s.profile,s.projects,s.events,s.thoughts,s.preferences,s.allowSteps,s.autoRecall]))
const valid=s=>s.phase==='open'&&!s.external&&s.protectedNow
const unsupported=/\b(?:saved|marked|recorded|scheduled|sent|closed|updated|changed|completed|reopened|filed|added|deleted|still open|now open|ticked off|taken care of|all set|done for you)\b/i
function session(store,send){
 let subject={},excerpt,approval
 function invalidate(){approval=excerpt=undefined}
 function reset(){invalidate();subject={}}
 function check(s){
  const live=store.inspect()
  ensure(valid(live)&&fingerprint(live)===fingerprint(s),'STALE_NOTE')
  return live
 }
 function review(s,r){
  approval={hash:fingerprint(s),inputHash:digest(s.unsent),until:Date.now()+600000,token:r.token,event:structuredClone(r.event),people:r.preview.people===true}
  return {preview:structuredClone(r.preview),token:r.token,...(r.reply?{reply:r.reply}:{}),sources:r.sources}
 }
 function local(s,message,advice){
  // A short follow-up may refer to the immediately preceding local result.
  // Never carry it through a write, a new conversation or a provider call.
  const prev=subject
  subject={}
  const same=prev.rev===s.rev&&prev.project===s.active
  if(same&&prev.evidence&&/^(?:can you )?(?:show me (?:the source|where that came from)|where did (?:you get|you find|I say) that|what did I say exactly|what were my exact words|when was that|which day)\??$/i.test(message.trim())){
    const rows=prev.evidence
    return {local:true,reply:rows.map(r=>r.kind+' · “'+r.quote+'”').join('\n'),sources:rows}
  }
  const r=investigate(s,message,{...(same?prev:{}),advice})
  subject={rev:s.rev,project:s.active,person:r?.person}
  if(!r)return
  if(!r.event&&r.sources?.length&&r.sources.length<=5&&r.sources.every(e=>typeof e.quote==='string'&&e.quote.length<=1500))
    subject.evidence=r.sources.map(({kind,quote,status})=>({kind,quote,status}))
  const row=r.sources?.find(x=>x.line)
  if(row&&!privateOnly.test(message)&&!/\b(?:password|secret|private|api key|token)\b/i.test(row.quote)&&/\b(?:honest|feedback|critique|open|opening|would you|think)\b/i.test(message)){
   excerpt={row,token:randomUUID(),hash:fingerprint(s),until:Date.now()+300000}
   r.editorial=excerpt.token
  }
  return r
 }
 async function feedback(x,signal,notice){
  const a=excerpt
  invalidate()
  const s=store.inspect()
  ensure(a&&valid(s)&&x.approved===true&&x.token===a.token&&a.until>Date.now()&&a.hash===fingerprint(s),'STALE_NOTE')
  const quote=a.row.quote
  const out=await send({mode:'editorial',quote},signal,notice)
  check(s)
  ensure(!signal.aborted&&typeof out?.advice==='string'&&out.advice.length<1200&&!unsupported.test(out.advice)&&!out.changes&&!out.update)
  return {reply:'Editorial suggestion · '+out.advice}
 }
 function commit({token,rev,approved,people,followup=''}){
  const a=approval
  ensure(a&&approved===true&&a.token===token&&a.until>Date.now(),'Review this change again.')
  ensure(!a.people||people===true,'Approve the personal details first.')
  const s=store.inspect()
  ensure(valid(s)&&s.rev===rev&&fingerprint(s)===a.hash&&digest(s.unsent)===a.inputHash,'This review is out of date. Review this change again.')
  let extra=''
  if(followup){
   ensure(a.event.integrated&&a.event.changes.length===1&&typeof followup==='string'&&followup.length<500,'Please review one change at a time.')
   const yes=followup.trim().match(/^yes(?:,? (?:that one|please|do that))?[.!]?(?:\s+((?:what was|read me|quote|show me|can you quote) [^.!?]+[?.]?))?$/i)
   ensure(yes,'Use Save changes to confirm, or Change to revise. Nothing changed.')
   if(yes[1]){
    const result=investigate(s,yes[1],subject)
    ensure(result&&!result.event&&result.sources.length===1&&result.sources[0].line,'I could not verify one exact line. Please check it separately.')
    extra=result.reply
   }
  }
  invalidate()
  const v=store.run('conversation',{approved:true,rev,input:a.event,operation:token,inputHash:a.inputHash})
  ensure(valid(v)&&v.receipt?.id===token&&v.receipt.after===v.rev,'Check the last verified version before retrying.')
  if(extra)v.followup=extra
  if(a.event.integrated){
   const rows=require('./completion.cjs').ledger(v)
   const names=new Set(a.event.changes.filter(c=>c.number).map(c=>rows.find(r=>r.number===c.number)?.person))
   v.remaining=rows.filter(r=>names.has(r.person)&&r.status==='open').slice(0,5).map(r=>r.promise)
  }
  delete subject.evidence
  subject.rev=v.rev
  return v
 }
 async function reason(s,context,signal,notice){
  // Only a subset of already permitted, relevant non-person evidence can
  // be fetched. A model supplies an intent, never a path, id or query.
  const safe=context.evidence.filter(r=>!r.localOnly&&!r.person&&!r.number&&!['People','Promise','History','Writing'].includes(r.kind)&&(!r.project||r.project===s.active)&&!privateOnly.test(r.quote))
  if(context.active&&privateOnly.test(context.active.cue))delete context.active
  if(context.preferences)context.preferences=context.preferences.filter(p=>!privateOnly.test(p.words))
  let packet={...context,evidence:safe.slice(0,5)}
  const segments=require('./investigate.cjs').spans(context.message)
  if(segments.length>1&&segments.length<=8)packet.segments=segments
  for(let i=0;i<=2;i++){
   check(s)
   ensure(!signal.aborted,'Stopped')
   const r=await send(packet,signal,notice)
   check(s)
   ensure(!signal.aborted,'Stopped')
   if(!r?.lookup){
    if(r?.intent==='change')ensure(r.changes?.every(c=>!c.target||packet.evidence.some(row=>row.id===c.target)),'CHECK_CHANGE')
    return unsupported.test(r?.reply||'')?{intent:'chat',reply:'I can’t verify that claim. No change was requested from local memory.'}:r
   }
   if(i===2||!['decision','task','idea','memory'].includes(r.lookup))break
   const hits=ranked(safe.filter(e=>e.kind.toLowerCase()===r.lookup),context.message)
   packet={...packet,evidence:hits.slice(0,5),checked:r.lookup,incomplete:hits.length>5}
  }
  return {intent:'chat',reply:'That search is incomplete. Which part should I check first?'}
 }
 return {reset,invalidate,review,commit,local,feedback,reason}
}
function desktop(root,send,clock){
 const store=new Store(root,undefined,clock)
 const ai=require('./assistant.cjs').assistant(store,send)
 const allowed=new Set(['inspect','begin','progress','protect','build','edit','add','profile','patternPermission','usePattern','routine','maintenancePermission','recallPermission','stepPermission','reconcile','finish','restoreField','catalogue','brand'])
 function handle(op,x){
      if(op==='build'&&process.env.WD_MODE==='studio')x={...x,wired:true,layout:3}
      if(op==='theme'){
        const s=store.inspect()
        if(!x.approved||s.phase!=='open'||!s.wired||s.external||!s.protectedNow)throw Error('Check your local notes first.')
        require('./obsidian.cjs').style(store.live)
        return {value:true}
      }
      if(op==='versions'){
        const s=store.inspect()
        if(s.rev!==x.rev||s.phase!=='open'||s.external)throw Error('Check your files before restoring.')
        return {value:['cue','draft'].flatMap(field=>store.history(s.active,field))}
      }
      if(op==='listPreferences'){
        const prefs=require('./preferences.cjs')
        const s=store.inspect()
        if(s.rev!==x.rev||s.phase!=='open')throw Error('Please reopen your notes.')
        return {value:prefs.current(s).filter(r=>!r.project||r.project===s.active).map(r=>({
          id:r.id,text:r.text,label:prefs.labels[r.key],scope:r.project?'This project':'All projects'}))}
      }
      if(op==='retire'){
        if(!x.approved)throw Error('Please confirm first.')
        ai.stop()
        return {value:require('./preferences.cjs').retire(store,x.rev,x.id)}
      }
      if(op==='undoMaintenance'){
        const s=store.inspect()
        ensure(x.approved===true&&valid(s)&&s.canUndoMaintenance&&s.rev===x.rev)
        const operation=randomUUID()
        const value=store.run('conversation',{approved:true,operation,rev:s.rev,input:{undo:true,undoMaintenance:true}})
        ensure(value.protectedNow&&value.receipt?.id===operation)
        return {value}
      }
      if(op==='undoStep'){
        if(!x.approved)throw Error('Confirm undo first.')
        return {value:require('./talk.cjs').undo(store,x.rev)}
      }
      if(op==='changeScope'){
        const s=store.inspect()
        if(s.rev!==x.rev||s.phase!=='open'||!s.protectedNow)throw Error('Check the current notes.')
        return {value:require('./changes.cjs').packet(s,x.message)}
      }
      if(op==='recall'){
        const s=store.inspect()
        if(s.rev!==x.rev||s.phase!=='open'||typeof x.message!=='string')throw Error('Check the current notes.')
        const index=require('./intake.cjs')
        return {value:x.message.trim()?index.find(s,x.message):index.find(s,"overview")}
      }
      if(op==='amendPromise'){
        const s=store.inspect()
        ensure(s.phase==='setup'&&x.rev===s.rev&&!s.unsent&&typeof x.words==='string','Check your current review first.')
        const input=require('./intake.cjs').amend(s.input,x.id,x.words)
        return {value:store.run('progress',{rev:s.rev,input})}
      }
      if(op==='selectPromise')return ai.select(x)
      if(op==='conversation'||op==='notice')throw Error('Review the change first.')
      if(op==='approveUpdate')return {value:ai.commit(x)}
      if(op==='declineUpdate'){ai.stop();return {}}
      ensure(allowed.has(op)&&!x?.operation&&!x?.input?.localFinding,'This operation is unavailable.')
      return {value:store.run(op,x)}
 }
 return {ai,handle}
}
module.exports={session,desktop}
