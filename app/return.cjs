'use strict'
const {ledger}=require('./completion.cjs')
const {dateKey}=require('./everyday.cjs')
// A one-window view of verified evidence. Never written into provider context.
function welcome(s,now=new Date()){
 if(s.phase!=='open'||!s.protectedNow||s.external)return
 const p=s.projects.find(p=>p.id===s.active)
 if(!p)return
 const hour=now.getHours(),name=s.profile.person.trim()
 const hello=hour<5?'Welcome back':hour<12?'Good morning':hour<18?'Good afternoon':'Good evening'
 const yesterday=new Date(now)
 yesterday.setDate(now.getDate()-1)
 const entries=(s.journal||[]).filter(j=>j.project===p.id&&!j.undone&&j.mixed)
 const mostRecent=kind=>{
  for(const j of entries.slice().reverse()){
   const row=j.changes.findLast(c=>kind.includes(c.action)&&!c.number)
   if(!row)continue
   const day=new Date(j.recorded)
   const label=Number.isFinite(day.valueOf())&&dateKey(day)===dateKey(yesterday)?'Yesterday':'Previously'
   return {text:row.text,label}
  }
 }
 const progress=mostRecent(['progress','finish'])
 const decision=mostRecent(['decision'])
 const promises=ledger(s).filter(r=>r.status==='open'&&(!r.project||r.project===p.title))
 const thought=p.title==='My first thought'&&p.cue==='Continue writing your first thought.'&&p.draft?.trim()
 // Quote the saved writing. It is not a confirmed task or a ledger entry.
 const steps=thought?[...thought.matchAll(/(?:^|(?<=[.!?\n]))[ \t]*(Next,? I (?:will|shall) [^.!?\n]+[.!?]?)/gi)]:[]
 const step=steps.length===1&&thought.endsWith(steps[0][1])&&steps[0][1].length<=180?steps[0][1]:''
 const context=thought?(step?thought.slice(0,-step.length).trim():thought):''
 const cue=thought?step:p.cue.replace(/^Next I (?:will|shall) ([a-z])/i,(_,letter)=>letter.toUpperCase())
 return {greeting:hello+(name?', '+name:'')+'.',progress,decision,cue,promises,context,firstThought:!!thought,
  relative:/\b(?:today|tonight|yesterday|tomorrow|next week|this morning)\b/i.test(cue)}
}
module.exports={welcome}
