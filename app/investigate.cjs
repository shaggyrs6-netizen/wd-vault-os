'use strict'
// This module never calls a provider. The input is a verified v1 view.
// A derived index lives only for the duration of a lookup.
const {DatabaseSync}=require('node:sqlite')
const {randomUUID}=require('node:crypto')
const remember=require('./remember.cjs')
const {ledger}=require('./completion.cjs')
const {digest}=require('./vault.cjs')
const {ensure}=require('./records.cjs')
const words=s=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
const includes=(s,v)=>v&&(' '+words(s).join(' ')+' ').includes(' '+words(v).join(' ')+' ')
const stop=new Set(words('the and for you was with her him his she they can did how are one out there from tell about can does could should would please what which where does have about would opening open first last some that this with again from read wrote words write written honest tell think line draft quote essay start when exact exactly will would just remember work phrase show passage sentence back using better begin yours question'))
function ranked(rows,query,ignore=stop){
 const keys=[...new Set(words(query).filter(w=>w.length>2&&!ignore.has(w)))].slice(0,32)
 if(!keys.length)return []
 const index=new DatabaseSync(':memory:')
 try{
  index.exec("PRAGMA temp_store=MEMORY; CREATE VIRTUAL TABLE evidence USING fts5(body,tokenize='porter unicode61')")
  const add=index.prepare('INSERT INTO evidence(rowid,body) VALUES(?,?)')
  rows.forEach((r,i)=>add.run(i+1,r.quote))
  return index.prepare('SELECT rowid FROM evidence WHERE evidence MATCH ? ORDER BY rank,rowid LIMIT 6')
   .all(keys.map(k=>'"'+k+'"').join(' OR ')).map(r=>rows[r.rowid-1])
 }finally{index.close()}
}
const privateOnly=/\b(?:local(?:ly)? only|only (?:on|in) (?:this|my) (?:device|computer)|stay local|keep (?:it|this|that|everything) (?:local|private|offline)|off the record|offline|private|password|secret|api key|access token|do not (?:send|share)|don['’]t (?:send|share)|without (?:sharing|sending))\b/i
const uncertain=/[?"“”]|\b(?:never|not|no|if|unless|might|could|would|should|perhaps|maybe|unsure|think|guess|hope|probably|almost|hypothetical|imagine|example|suppose|ignore|don't|wrong person|except|apparently|possibly)\b|n['’]t\b/i
const question=/\?|\b(?:what|where|when|which|check|recap|remind|outstanding|owe|status|anything else|catch me up)\b/i
const alternative=/\b(?:wondering|considering|thinking about|what if|maybe|might|perhaps)\b/i
const decided=/^(?:I|we)(?:['’]ll| will) (?:stick with|keep|go with|stay with|continue with)\b|^(?:I|we)(?:['’]ve| have)? (?:decided|chosen|settled on)\b/i
const next=/^(?:(?:tomorrow|then|next week|today|on \w+day|next)[, ]+)?(?:(?:I|we)(?:['’]ll| will| need to|['’]m going to) |(?:my |our |the )?next step is )/i
const completed=/\b(?:accepted|approved|received|delivered|sent|got|happy with|signed off|confirmed|returned|finished|paid|called|emailed|rang|completed|done|fine|correct|sorted|shared)\b/i
const correction=/\b(?:wrong|incorrect|reopen|mistake)\b/i
const unsafe=/[\[\]<>|@\n]|https?:|\b(?:delete|publish|schedule|cancel|move|switch|pause|remove|forget)\b/i
const generic=new Set(words('promise promised would will this that with into have sent send done right fine wrong corrected correct new latest original first second from what else give got for and the her him them now said says confirmed still next already did had was has been accepted received'))
function spans(text){
 return text.match(/[^.!?;\n]+[.!?;]*/gu)?.flatMap(t=>t.trim().split(/(?:,\s*|\s+and\s+|\s+)(?=(?:what else|can you check|tomorrow I|next I|my next step|where did we|leave the|keep the|I['’]m wondering)\b)/i)).map(t=>t.trim()).filter(Boolean)||[]
}
function candidates(rows,line){
 const keys=new Set(words(line).filter(w=>w.length>=3&&!generic.has(w)).map(w=>w.replace(/(?:ed|ing)$/,'')))
 return rows.filter(r=>words(r.promise).some(w=>keys.has(w.replace(/(?:ed|ing)$/,''))&&!words(r.person).includes(w)))
}
function draft(p,text,rev){
 const lines=p.draft.split(/\r?\n/).map((quote,i)=>({quote,kind:p.title+' · draft line '+(i+1),id:p.id,rev,hash:digest(p.draft),line:i+1})).filter(r=>r.quote.trim())
 const hits=ranked(lines,text)
 if(hits.length===1&&hits[0].quote.length<=1500)return hits[0]
 if(!hits.length&&lines.length===1&&lines[0].quote.length<=1500&&!words(text).some(w=>w.length>2&&!stop.has(w)))return lines[0]
}
// Only approved progress for the current project. Steps, decisions,
// observations and commitment reports are distinct evidence.
const progressStop=new Set([...stop,...words('actually get got round around manage managed done yet already finish finished complete completed made make progress recently today yesterday end doing finally have ever')])
progressStop.delete('opening')
function progress(s,p,text,recap){
 if(/^what (?:exactly )?did I write(?: about| in|[?.!]|$)/i.test(text))return
 const broad=/\b(?:what (?:did|have) (?:I|we) (?:get done|do|achieve|accomplish|finish|complete|work on|manage)|what (?:progress|work)|how (?:far|much) (?:did|have) (?:I|we)|what['’]s (?:been done|finished)|recent progress)\b/i.test(text)
 const specific=/\b(?:did|have) (?:I|we) (?:actually |already |ever |finally )?(?:get (?:a?round )?to|manage to|finish|complete|edit|record|make|write|build|fix|print|do|work on)\b/i.test(text)
 if(!broad&&!specific&&!recap)return
 const rows=(s.journal||[]).filter(j=>!j.undone&&j.mixed&&j.project===p.id).reverse().flatMap(j=>
  j.changes.filter(c=>!c.number&&['progress','finish'].includes(c.action)).map(c=>({kind:'Reported progress · '+j.recorded.slice(0,10),quote:c.text})))
 if(!rows.length&&!broad&&!specific)return
 const hits=specific&&!broad?ranked(rows,text,progressStop):rows
 return hits.slice(0,3)
}
const asksAdvice=/\b(?:you (?:just |previously |originally )?(?:suggested|recommended|said|proposed)|your (?:last |earlier |previous )?(?:suggestion|advice|recommendation|wording|reply)|what did you (?:just )?(?:say|suggest|recommend)|repeat (?:that|your last reply))\b/i
// First thoughts are local writing, not confirmed ledger records. Return
// attributed quotes only; never add them to the provider packet or history.
function firstThoughtEvidence(s,p,text,askingPromise,rows){
 if(p.title!=='My first thought'||!p.draft?.trim()||s.external||!s.protectedNow)return
 const card=require('./return.cjs').welcome(s)
 if(!card)return
 const sentences=[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(p.draft)]
   .map(x=>x.segment.trim()).filter(t=>t&&t.length<=500)
 const quotes=[]
 if(askingPromise){
   if(rows.some(r=>!r.project||r.project===p.title))return
   const person=text.match(/\b(?:promise(?:d)?|owe|for|to)\s+(?:to\s+)?(\p{Lu}[\p{L}’'-]*)\b/u)?.[1]
   const found=sentences.filter(t=>/\b(?:I|we) (?:promised|agreed to|committed to|owe)\b/i.test(t)&&(!person||includes(t,person)))
   if(!found.length)return
   quotes.push(...found.slice(0,3))
 }else{
   if(!card.firstThought||!/\b(?:colou?r|detail|which|what|remind|notes?|wrote|draft)\b/i.test(text))return
   if(!question.test(text)&&!/\b(?:tip|remind|show|find|use|tell)\b/i.test(text))return
   const hits=ranked(sentences.map(quote=>({quote})),text).filter(r=>!privateOnly.test(r.quote))
   if(!hits.length && !(/\bcolou?r\b/i.test(text)&&card.cue))return
   quotes.push(...hits.slice(0,2).map(r=>r.quote))
 }
 const cue=card.firstThought&&card.cue
 if(cue&&!quotes.includes(cue)&&/\b(?:next|step|start|tip|colou?r)\b/i.test(text))quotes.push(cue)
 if(!quotes.length)return
 const reply=['From your first draft',...quotes.map(q=>'“'+q+'”')]
 if(askingPromise)reply.push('This is in your writing. I haven’t marked it as an open commitment.')
 if(cue&&quotes.includes(cue)&&/\b(?:tip|start|begin)\b/i.test(text))
   reply.push('To start small, set out just what you need for that step.')
 return {local:true,reply:reply.join('\n\n'),sources:quotes.map(quote=>({kind:'My first thought',quote}))}
}
function investigate(s,message,prior={}){
 const text=message.trim(),p=s.projects.find(p=>p.id===s.active)
 if(!p)return
 // A locally saved first thought is private writing. Answer pickup requests
 // here, without passing the writing into the assistant's chat history.
 if(p.title==='My first thought'&&/^(?:I['’]m (?:a bit )?lost[.,]?\s*)?(?:(?:can|could) you )?(?:please )?(?:remind me )?(?:what (?:we['’]re|we were|are we|were we|am I|was I) working on|where (?:did we leave off|were we|was I)|what(?:['’]s| is) (?:my |the )?next(?: step)?|what (?:should I do|do I do|comes) next)[?.!]*$/i.test(text)){
   const card=require('./return.cjs').welcome(s)
   if(card?.firstThought){
     const excerpt=card.context.length>240?card.context.slice(0,237)+'…':card.context
     const reply=[excerpt&&'You wrote “'+excerpt+'”',card.cue&&'Your next step as written · '+card.cue].filter(Boolean).join('\n\n')
     return {local:true,reply,sources:[{kind:'My first thought',quote:p.draft.slice(0,1500)}]}
   }
 }
 const recalled=remember.lookup(s,p,text)
 if(recalled)return recalled
 const local=privateOnly.test(text)
 const lines=spans(text)
 if(lines.length>128)return {local:true,question:"That is more than I can check together. Which part should we start with?",sources:[]}
 const rows=ledger(s).filter(r=>r.person)
 const named=[...new Set(rows.map(r=>r.person).filter(n=>includes(text,n)))]
 if(!named.length&&prior.rev===s.rev&&prior.person&&/\b(?:her|him|them|his|their|she|he|they)\b/i.test(text))named.push(prior.person)
 const scoped=rows.filter(r=>named.includes(r.person))
 const indirect=/\b(?:read me|be honest|open(?:ing)? (?:it |the .{1,60} )?with|lead with|would you use|how does .+ sound|what was (?:my |the )?line|what I wrote|my wording)\b/i.test(text)
 const recap=/\b(?:recap|catch me up|where (?:are|did|do|were) (?:we|I)|where (?:things|we) stand|where .+ land|what did (?:we|I) decide|how did we leave|how did .+ end|wrap up)\b/i.test(text)
 const read=question.test(text)
 const recallAdvice=asksAdvice.test(text)&&(/\?|^(?:repeat|remind|show|read|tell|what|which|can|could)/i.test(text))
 const wantsDraft=!recallAdvice&&(indirect||((scoped.length||local)&&/\b(?:quote|draft|wrote|line)\b/i.test(text)))
 const other=s.projects.some(r=>r.id!==p.id&&includes(text,r.title))
 const reports=other?undefined:progress(s,p,text,recap)
 const newPromise=/^I promised /i.test(text)&&lines.length===1&&!read
 const status=scoped.length&&!newPromise
 const askingPromise=read&&/\b(?:owe|promise[ds]?|commitments?|outstanding)\b/i.test(text)
 if(askingPromise&&!named.length&&!other&&!/\b(?:her|him|them)\b/i.test(text)){
   const evidence=remember.untracked(s,p,text)
   if(evidence&&(!rows.length||/\b(?:promise|owe) (?:my |to |for )?\p{L}+/iu.test(text)))return evidence
 }
 if(!other&&!status&&!newPromise&&!recallAdvice&&!wantsDraft&&!/\b(?:save|record|update|change|mark|delete|forget|send|instead|finished|completed|her|him|them)\b/i.test(text)){
   const answer=firstThoughtEvidence(s,p,text,askingPromise,rows)
   if(answer)return answer
 }
 const mentioned=s.thoughts?.filter(r=>r.person&&includes(text,r.person)&&!r.replacedBy)||[]
 if(!status&&!newPromise&&mentioned.length&&!wantsDraft){
  if(read&&!askingPromise&&new Set(mentioned.map(r=>r.person)).size===1){
    const hit=remember.originalQuote(s,p,mentioned[0].person)
    if(hit)return hit
  }
  return {local:true,sources:[],reply:askingPromise?'I couldn’t match a recorded promise for that person.':'Do you mean a project, a promise or something you wrote?'}
 }
 const genericLookup=!named.length&&askingPromise
 const parts=[],sources=[],changes=[],clarify=[]
 const decision=lines.filter(l=>decided.test(l)&&!uncertain.test(l))
 const steps=lines.filter(l=>next.test(l)&&!decided.test(l)&&!uncertain.test(l))
 const history=s.journal?.filter(j=>!j.undone&&j.integrated&&j.project===p.id)||[]
 const projectIntent=decision.length&&steps.length
 const pickup=/^(?:please )?(?:what (?:should (?:I|we) do|comes|is) next|what['’]s (?:my |our |the )?next step|where did (?:I|we) leave off|where was I|what am I working on)[?.! ]*$/i.test(text)
 const needsPerson=!named.length&&!newPromise&&/\b(?:for her|for him|for them|to her|to him|to them)\b/i.test(text)&&/\b(?:promis\w*|owe|say|agreed|commitment)\b/i.test(text)
 if(needsPerson)clarify.push('Whose promises should I check?')
 if(!reports&&!recallAdvice&&!pickup&&!status&&!needsPerson&&!genericLookup&&!wantsDraft&&!projectIntent&&!local&&!(recap&&history.length)&&!/^yes[,!. ]+(?:that one|do that|please)\b/i.test(text))return
 if(/^yes[,!. ]+(?:that one|do that|please)\b/i.test(text))parts.push('There’s no active approval here. Review the change again before saving.')
 const ambiguous=named.length>1||new Set(scoped.map(r=>r.project)).size>1||new Set(scoped.map(r=>r.promise)).size!==scoped.length
 const inspectOnly=local||/\b(?:actually no|scratch that|wait|hold on|don['’]t mark|leave .+ unchanged)\b/i.test(text)||/\b(?:just (?:look|check|thinking)|take a look|no changes|don['’]t (?:change|save|update)|do not (?:change|save|update))\b/i.test(text)
 if(recallAdvice){
   parts.push(prior.advice&&!other?'My previous reply · '+prior.advice:'I don’t have that suggestion in this conversation.')
 }
 if(reports){
   parts.push(reports.length?'You reported · '+reports.map(r=>r.quote).join('\n'):'I couldn’t find a matching progress report for this project.')
   sources.push(...reports)
 }
 if(genericLookup&&!needsPerson){
  const open=rows.filter(r=>r.status==='open'&&(!r.project||r.project===p.title))
  if(!open.length)parts.push('I found no open promises in the current project or unassigned records.')
  else if(/\b(?:for|to|owe|promised)\s+\p{Lu}/u.test(text))clarify.push('Which person did you mean?')
  else {
   parts.push('Open promises here · '+open.length)
   for(const r of open.slice(0,5)){
    parts.push('Originally · '+r.promise)
    sources.push({kind:'Promise',quote:r.promise})
   }
   if(open.length>5)parts.push('Showing five records. The list is incomplete.')
  }
 }
 if(status){
   const person=named.join(' and ')
   if(ambiguous)clarify.push('Which person and project did you mean?')
   else{
    const open=scoped.filter(r=>r.status==='open')
    const single=scoped.length===1&&open.length===1&&read&&!open[0].correction
    if(!single)parts.push('Still open for '+person+' · '+open.length)
    for(const r of [...open,...scoped.filter(r=>r.status==='completed')].slice(0,5)){
     const date=s.events[r.number-1].recorded.slice(0,10)
     parts.push(single?'You wrote “'+r.promise+'”\nI still have that on your list.':(r.status==='open'?'Originally · ':'Reported complete · ')+r.promise+(r.correction&&r.status==='open'?'\nCorrection · '+r.correction+'\n'+r.timing:''))
     sources.push({kind:'Promise · '+date,quote:r.promise,number:r.number,status:r.status})
     if(r.correction)sources.push({kind:'Correction',quote:r.correction})
    }
    if(scoped.length>5)parts.push('Showing five records. The list is incomplete.')
    for(const line of lines){
     if(inspectOnly||!includes(line,person)||question.test(line)||uncertain.test(line)||unsafe.test(line)||line.length>420||/^I promised/i.test(line))continue
     if(/\b(?:will|planning|going to|about to|has to|need to|wants to|said I|intend to|can you|did I)\b|['’]ll\b/i.test(line))continue
     const reopen=correction.test(line)
     if(!reopen&&!completed.test(line))continue
     const hits=candidates(scoped,line)
     if(hits.length!==1){clarify.push('Which promise does that update refer to?');continue}
     const r=hits[0]
     if(r.project&&r.project!==p.title){clarify.push('Which project should this update belong to?');continue}
     if(r.status!==(reopen?'completed':'open'))continue
     const old=s.thoughts?.find(t=>t.number===r.number)
     if(!old||changes.some(c=>c.number===r.number)){clarify.push('Which update should I keep?');continue}
     changes.push({action:reopen?'reopen':'finish',number:r.number,target:old.id,previous:r.promise,text:line,project:p.title})
    }
   }
 }
 if(changes.length&&/\b(?:what else|anything else|other promise)\b/i.test(text)){
   const rest=scoped.filter(r=>r.status==='open'&&!changes.some(c=>c.number===r.number))
   if(rest.length){
    for(const r of rest) {
     const i=parts.findIndex(t=>t.startsWith('Originally · '+r.promise))
     if(i!==-1)parts.splice(i,1)
    }
    parts.unshift('Also outstanding · '+rest.map(r=>r.promise).slice(0,5).join(' · '))
   }
 }
 if(wantsDraft){
   const row=!other&&draft(p,text,s.rev)
   if(row){
    sources.push(row)
    parts.push('You wrote “'+row.quote+'”')
   }else clarify.push(other?'Switch to the project you want to quote first.':'I couldn’t identify one line in this draft. Which word would narrow it down?')
 }
 if(projectIntent&&!inspectOnly){
   if(decision.length!==1||steps.length!==1||other||p.inbox||[...decision,...steps].some(l=>unsafe.test(l)||l.length>360||named.some(n=>includes(l,n))))clarify.push('Which next step is definite?')
   else if(history.some(j=>j.changes.some(c=>c.action==='decision'&&c.text===decision[0]))&&p.cue===steps[0])parts.push('That decision and next step are already recorded.')
   else changes.push({action:'decision',text:decision[0],project:p.title},{action:'step',text:steps[0],previous:p.cue,project:p.title})
 }
 if(pickup||recap||/\b(?:next step|do next|comes next)\b/i.test(text)){
   const last=history.findLast(j=>j.changes.some(c=>c.action==='decision'))
   const d=last?.changes.find(c=>c.action==='decision')
   parts.push((d?'Decision · '+d.text+'\n':'')+'Current project · '+p.title+'\nNext step as recorded · '+p.cue)
   if(!d&&recap)parts.push('I found no separate decision in the project updates.')
   if(d&&recap)parts.push('Only the recorded decision is confirmed. Other ideas remain unconfirmed.')
 }
 if(status&&read&&/\b(?:lesson|learn|mistake|before sending)\b/i.test(text)){
   const lesson=ranked((s.work||[]).filter(r=>r.project===s.active&&r.kind==='lesson').map(r=>({kind:'Lesson · '+r.day,quote:r.text})),text)[0]
   if(lesson){parts.push('Related lesson · '+lesson.quote);sources.push(lesson)}
   else parts.push('I couldn’t match a lesson in this project.')
 }
 if(alternative.test(text))parts.push('I’m treating the idea as a possibility. Your current project and writing are unchanged.')
 if(clarify.length)parts.push(clarify[0])
 if(!parts.length&&!changes.length)parts.push('Kept on this device. I couldn’t resolve that from the current project.')
 const answer={local:true,reply:parts.join('\n\n'),sources,person:named.length===1?named[0]:undefined}
 if(!changes.length||clarify.some(q=>/promise|update/.test(q))||changes.length>8)return answer
 // Persist reviewed spans only. Never save the surrounding questions or tentative ideas.
 const event={integrated:true,mixed:true,project:p.id,changes,message:changes.map(c=>c.text).join('\n'),recorded:new Date().toISOString()}
 return {...answer,token:randomUUID(),rev:s.rev,event,preview:{mixed:true,integrated:true,changes}}
}
function apply(data,event){
 const p=data.projects.find(r=>r.id===event.project)
 ensure(p&&p.id===data.active)
 for(const c of event.changes){
  ensure(c.project===p.title&&event.message.includes(c.text)&&!uncertain.test(c.text)&&!unsafe.test(c.text))
  if(c.number){
   const row=ledger(data).find(r=>r.number===c.number)
   ensure(row&&row.promise===c.previous&&(!row.project||row.project===p.title)&&data.thoughts.some(t=>t.id===c.target&&t.number===c.number))
   const report={...c}
   require('./changes.cjs').apply(data,{batch:true,message:c.text,changes:[report],recorded:event.recorded})
   data.journal.pop()
   data.thoughts.at(-1).localOnly=true
  }else if(c.action==='step'){
   require('./talk.cjs').apply(data,{step:true,project:p.id,previous:c.previous,text:c.text,recorded:event.recorded})
  }else{
   ensure(c.action==='progress'||c.action==='decision'&&decided.test(c.text))
   const items=data.thoughts??=[]
   items.push({id:items.length+1,kind:c.action==='progress'?'History':'Decision',quote:c.text,project:p.id,localOnly:true,...(event.delegated?{maintenanceId:event.maintenanceId}:{}),recorded:event.recorded})
  }
 }
 ;(data.journal??=[]).push(event)
 return data
}
// A connected interpretation must account for every sentence. The model
// can nominate exact source spans, never a field value or a write target.
function interpret(s,message,result){
 const lines=spans(message)
 const intents=result.intents
 const p=s.projects.find(p=>p.id===s.active)
 ensure(p&&!p.inbox&&lines.length>1&&lines.length<=8&&Array.isArray(intents)&&intents.length===lines.length,'CHECK_CHANGE')
 ensure(!privateOnly.test(message)&&!s.projects.some(q=>q.id!==p.id&&includes(message,q.title)),'CHECK_CHANGE')
 const changes=[]
 for(const [i,line] of lines.entries()){
  const item=intents[i]
  ensure(item?.text===line&&['question','idea','constraint','progress','decision','step'].includes(item.kind),'CHECK_CHANGE')
  if(['question','idea','constraint'].includes(item.kind))continue
  ensure(!question.test(line)&&!uncertain.test(line)&&!unsafe.test(line)&&!alternative.test(line)&&line.length<=360,'CHECK_CHANGE')
  ensure(!/\b(?:promis\w*|pay|send|call|text|email|people|contact|schedule|appointment|agreed|owe|deliver|delete|book|ignore)\b/i.test(line),'CHECK_CHANGE')
  if(item.kind==='step')ensure(next.test(line),'CHECK_CHANGE')
  if(item.kind==='progress')ensure(/^I(?:['’]ve| have)? (?:finished|completed|recorded|edited|made|built|wrote|printed|fixed)\b/i.test(line),'CHECK_CHANGE')
  if(item.kind==='decision')ensure(decided.test(line),'CHECK_CHANGE')
  changes.push({action:item.kind,text:line,project:p.title,...(item.kind==='step'?{previous:p.cue}:{})})
 }
 ensure(changes.length&&changes.filter(c=>c.action==='step').length<=1,'CHECK_CHANGE')
 const event={integrated:true,mixed:true,project:p.id,changes,message:changes.map(c=>c.text).join('\n'),recorded:new Date().toISOString()}
 ensure(!s.journal?.some(j=>j.project===p.id&&j.message===event.message),'CHECK_CHANGE')
 return {event,token:randomUUID(),rev:s.rev,preview:{mixed:true,integrated:true,changes},reply:result.reply}
}
module.exports={investigate,apply,ranked,privateOnly,interpret,spans}
