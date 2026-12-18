'use strict'
// Only handle explicit lookups and bounded progress reports. Neither route
// needs a model. Never add locally retrieved words to a future chat packet.
const {randomUUID}=require('node:crypto')
const {current}=require('./intake.cjs')
const clean=t=>t.toLowerCase().replace(/\s+/g,' ').trim()
const tokens=t=>clean(t).match(/[\p{L}\p{N}]+/gu)||[]
const other=(s,t)=>s.projects.some(p=>p.id!==s.active&&clean(t).includes(clean(p.title)))
const nextQuestion=/\b(?:what (?:should (?:I|we) do|do I do|comes|is|was)|what['’]s|my) (?:my |our |the )?next\b|\b(?:next step|pick up|where (?:was I|did (?:we|I) leave off))\b/i
function quote(s,p,text){
 const wants=/\b(?:quote|read (?:me )?back|show me|find|repeat|remind me of)\b.{0,50}\b(?:line|sentence|passage|words|paragraph|draft|wrote|writing)\b|\bwhat (?:exactly )?(?:was (?:my |the )?(?:line|sentence|passage)|did I (?:write|say in my draft)|have I written|does my draft say)\b|\bhow did I (?:word|phrase)\b/i
 if(!wants.test(text)||/^(?:add|append|put|save|keep)\b/i.test(text))return
 const answer=(reply,sources=[])=>({reply,local:true,sources})
 if(other(s,text)||/\b(?:another|other|previous|different) (?:project|draft)\b/i.test(text))return answer('I only checked the current project. Switch to the project you want to quote first.')
 const prefix=nextQuestion.test(text)?'Next step · '+p.cue+'\n\n':''
 const lines=p.draft.split(/\r?\n/).map((quote,i)=>({kind:p.title+' · draft line '+(i+1),quote})).filter(r=>r.quote.trim())
 const request=text.split(/[?!]/).find(t=>wants.test(t))||text
 const hint=request.match(/\b(?:about|mentioning|containing|with|on)\s+([^?!.]+)/i)
 const topic=(hint?hint[1]:request).split(/,?\s+and\s+(?:tell me |what|where|remind me )/i)[0]
 const ignore=new Set('what exactly did i write wrote my the a an about me you can could please in from that this was it do say have written does quote read back draft line words sentence passage paragraph show find repeat remind of how word phrase writing one and we so far'.split(' '))
 const keys=tokens(topic).filter(w=>!ignore.has(w))
 let hits=lines.filter(r=>{const words=new Set(tokens(r.quote));return keys.every(k=>words.has(k))})
 if(!keys.length||/^(?:first|last|opening|latest)$/.test(keys.join(' '))){
   if(/\b(?:last|latest)\b/i.test(topic))hits=lines.slice(-1)
   else if(/\b(?:first|opening)\b/i.test(topic))hits=lines.slice(0,1)
   else hits=lines
 }
 if(!hits.length&&keys.length){
   const original=require('./remember.cjs').originalQuote(s,p,keys.join(' '))
   if(original)return {...original,reply:prefix+original.reply}
 }
 if(!hits.length)return answer(prefix+'I couldn’t find that in the current draft. Which word should I look for?')
 if(hits.length>1)return answer(prefix+'I found '+hits.length+' lines in the current draft. Which other word would narrow it down?')
 const row=hits[0]
 if(row.quote.length>1500)return answer(prefix+'That line is long. Open My memory to read it in full.')
 return answer(prefix+'You wrote “'+row.quote+'”',[row])
}
const cue=/^(?:(?:so |then |now )?(?:I['’]ll|I will|I['’]m going to|we['’]ll|we will)\s+\p{L}+|(?:my |our |the )?next (?:step|move|job|task) (?:is|will be)\b|next(?: up)?[, :]+(?:I(?:['’]ll| will| need to)|we(?:['’]ll| will| need to))\b|I(?:['’]ll| will| need to)\b.+\bnext\b)/iu
const unsure=/\b(?:if|maybe|perhaps|possibly|might|could|should|would|unless|probably|not|never|unsure|thinking|considering|suppose|hypothetical|wrong|incorrect|almost|instead|trying to|going to try|not yet|nearly|if only|needn['’]t)\b|n['’]t\b/i
const reserved=/[?@<>\[\]|]|https?:|\b(?:promise\w*|owe|people|send|sent|call|called|email|pay|delete|publish|schedule|switch|pause|park|draft|password|secret|private|off the record|ignore|forget|don['’]t|do not|just thinking|no changes)\b/i
const completion=/^(?:I(?:['’]ve| have)? (?:also )?(?:finished|completed|recorded|edited|made|wrote|fixed|took|built|printed|photographed)\b|.{1,90}\b(?:are|is|was|were) (?:now )?(?:done|recorded|finished|complete|completed|printed|edited|fixed)\b)/i
function matchTask(s,line){
 // Only a single open setup task in a single-project workspace can be
 // reconciled by wording alone. A promise is never a candidate.
 const tasks=current(s).filter(r=>r.kind==='Task'&&!r.status&&!r.replacedBy)
 const words=tokens(line).filter(w=>w.length>=3&&!['the','was','were','are','now','done','finished','completed','complete','have','just'].includes(w))
 const stem=w=>w.replace(/(?:ed|ing|s)$/,'')
 const matches=tasks.filter(t=>{
   const old=new Set(tokens(t.quote).map(stem))
   return words.length>=2&&words.every(w=>old.has(stem(w)))
 })
 return s.projects.length===1&&matches.length===1?matches[0]:null
}
function mixed(s,p,text){
 if(p.inbox||text.length>1800||reserved.test(text)||other(s,text))return
 const lines=[...new Intl.Segmenter('en',{granularity:'sentence'}).segment(text)]
   .flatMap(r=>r.segment.trim().split(/(?:\n+|[,;]\s+(?:and\s+)?(?=(?:so )?(?:my next |next |I['’]ll |I will |I['’]m going to ))|\s+and\s+(?=my next |next I))/i))
   .map(x=>x.trim()).filter(Boolean)
 if(lines.length<2||lines.length>8)return
 const steps=lines.filter(t=>cue.test(t))
 if(!steps.length&&!lines.every(t=>completion.test(t)))return
 if(!lines.some(t=>completion.test(t))&&!lines.some(t=>/^(?:my |our |the )?next/i.test(t)))return
 if(unsure.test(text)||steps.length>1||lines.some(t=>t.length>360))
   return {local:true,question:'Which next step is definite? Your message is still here. Nothing has changed.'}
 if(s.journal?.some(r=>!r.undone&&r.mixed&&r.project===p.id&&clean(r.message)===clean(text)))
   return {local:true,reply:'That update is already in this project.'}
 // Keep explicit save commands out of the memory event and its history.
 const directive=/^(?:please[,\s]+)?(?:save|record|remember|keep|set|log)\s+(?:this|that|it)(?:\s+as\s+(?:my|our|the)\s+next\s+(?:step|action|task))?[.!]*$/i
 if(steps.length===1 && lines.some(t=>directive.test(t))){
   const facts=lines.filter(t=>!directive.test(t))
   if(facts.length===1)return require('./talk.cjs').stepOffer(s,steps[0])
   return mixed(s,p,facts.join('\n'))
 }
 const used=new Set()
 const changes=lines.map(line=>{
   const base={text:line,project:p.title,target:0}
   if(cue.test(line))return {...base,action:'step',previous:p.cue}
   if(!completion.test(line))return {...base,action:'observation'}
   const target=matchTask(s,line)
   if(!target||used.has(target.id))return {...base,action:'progress'}
   used.add(target.id)
   return {...base,action:'finish',target:target.id,previous:target.quote}
 })
 const event={mixed:true,project:p.id,message:text,changes,recorded:new Date().toISOString()}
 return {event,rev:s.rev,token:randomUUID(),preview:{mixed:true,changes}}
}
function suggest(s,message){
 const p=s.projects.find(r=>r.id===s.active)
 if(!p)return
 const text=message.trim()
 const excerpt=quote(s,p,text)
 if(excerpt)return excerpt
 const recent=s.journal?.findLast(j=>!j.undone&&j.mixed&&j.project===p.id)
 if(recent&&!other(s,text)&&/\b(?:what did (?:I|we) (?:finish|complete|record)|what went wrong|(?:last|latest) (?:project )?update|where did (?:I|we) leave off)\b/i.test(text)&&!(/\b(?:owe|promis\w*|last week|yesterday)\b/i.test(text))&&/\?|^(?:recap|show|remind)/i.test(text)){
   const notes=recent.changes.filter(c=>c.action!=='step')
   return {local:true,reply:'Last project update · '+p.title+'\n'+notes.map(c=>c.text).join('\n')+'\n\nCurrent next step · '+p.cue,
    sources:[{kind:'Reviewed update',quote:recent.message}]}
 }
 return mixed(s,p,text)
}
function apply(data,event){
 const p=data.projects.find(r=>r.id===data.active)
 const proposed=p&&mixed(data,p,event.message)
 if(!proposed?.event||p.id!==event.project||JSON.stringify(event.changes)!==JSON.stringify(proposed.event.changes))throw Error('CHECK_CHANGE')
 const items=data.thoughts??=[]
 for(const c of event.changes){
   if(c.action==='step'){
     require('./talk.cjs').apply(data,{step:true,project:p.id,previous:p.cue,text:c.text,recorded:event.recorded})
     continue
   }
   if(c.target)items.find(r=>r.id===c.target).status='completed'
   items.push({id:items.length+1,kind:c.action==='observation'?'Memory':'History',quote:c.text,change:c.action,relatedTo:c.target,project:p.id,localOnly:true,recorded:event.recorded})
 }
 ;(data.journal??=[]).push(event)
 return data
}
module.exports={suggest,apply}
