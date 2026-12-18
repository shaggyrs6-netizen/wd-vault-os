'use strict'
// Read only. Answers and their sources stay in the local turn, never in a provider packet.
const preferences=require('./preferences.cjs')
const {current}=require('./intake.cjs')
const tokens=t=>t.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
const ignore=new Set(tokens('the and a an i my me we us our that this about with did was what were for to again thing there please can you remember promised promise owe owed originally it your'))
const keys=t=>tokens(t).filter(w=>!ignore.has(w))
const contains=(s,terms)=>{
 const words=new Set(tokens(s))
 return terms.every(t=>words.has(t))
}
const answer=(reply,sources=[])=>({local:true,reply,sources})
const paragraphs=(body,kind)=>body.split(/\r?\n|(?<=[.!?])\s+/u).filter(t=>t.trim()).map(quote=>({kind,quote}))
function originals(s,p,setupOnly=false){
 // A setup fragment without an explicit owner cannot safely be assigned to one
 // project after another has been added. Never search a different project's draft.
 return current(s).filter(r=>(!setupOnly||Number.isSafeInteger(r.start))&&!r.replacedBy&&r.status!=='superseded'&&
   (r.project?r.project===p.id:s.projects.length===1))
   .map(r=>({kind:'My memory · '+r.kind+' '+r.id,quote:r.quote,status:r.status}))
}
function one(rows,topic,lead,allowAll=false){
 const terms=keys(topic)
 if(!terms.length&&!allowAll)return
 const hits=rows.filter(r=>contains(r.quote,terms))
 if(!hits.length)return
 if(hits.length>1)return answer('I found several passages. What other detail do you remember?')
 const row=hits[0]
 if(row.quote.length>1500)return answer('That passage is long. You can read it in My memory.')
 return answer(lead+' “'+row.quote+'”'+(row.status?'\nRecorded status: '+row.status+'.':''),[row])
}
function originalQuote(s,p,topic){
 const rows=originals(s,p)
 const found=one(rows,topic,'In your original notes you wrote')
 if(found)return found
 if(s.capture&&s.projects.length===1&&!s.thoughts?.some(r=>r.replacedBy))
   return one(paragraphs(s.capture,'First thought'),topic,'In your first note you wrote')
}
function untracked(s,p,text){
 const topic=text.replace(/\b(?:anything|have|made|still|outstanding|open|commitments?|promises?|do|what|who|any|check|local|only)\b/gi,' ')
 const records=[...paragraphs(p.draft,p.title+' · draft'),...originals(s,p)]
 const candidates=records.filter(r=>!r.status&&/\b(?:promised|agreed|committed|pledged|said I would)\b/i.test(r.quote))
 if(!candidates.length)return
 return one(candidates,topic,'I found this wording, but can’t confirm whether it is outstanding.',true)
}
function lookup(s,p,text){
 if(/^(?:what did I (?:originally say|say (?:originally|at the start))|(?:show|quote|read back)(?: me)? my (?:first|original) (?:message|words|thought))\??$/i.test(text)){
   if(s.projects.length!==1)return answer('The first message may cover several projects. Which passage do you need?')
   if(s.capture)return s.capture.length<=1500?
     answer('Your original message was “'+s.capture+'”',[{kind:'First thought',quote:s.capture}]):
     answer('Your full message is in First thought. Which detail should I find?')
   const excerpts=originals(s,p,true)
   if(excerpts.length)return answer('Here are the saved passages from setup. I don’t have a separate full copy.\n'+
     excerpts.slice(0,5).map(r=>'“'+r.quote.slice(0,300)+(r.quote.length>300?'…':'')+'”').join('\n'),excerpts.slice(0,5))
   return answer('I don’t have a separate original message. You can ask me to quote the current draft.')
 }
 if(/^(?:what(?: is|['’]s) my name|what (?:do you call me|did I ask you to call me))\??$/i.test(text)){
   if(s.profile.person)return answer('Your saved name is '+s.profile.person+'.',[{kind:'About me',quote:s.profile.person}])
   const names=paragraphs(p.draft,'Draft').filter(r=>/^call me /i.test(r.quote))
   if(names.length===1&&names[0].quote.length<100)return answer('You wrote “'+names[0].quote+'”',names)
   return answer('I don’t have a confirmed name for you yet.')
 }
 if(/^(?:what are my (?:working )?preferences|how (?:do I (?:prefer|like) to work|did I ask you to respond))\??$/i.test(text)){
   const rows=preferences.forChat(s,text).map(r=>({kind:preferences.labels[r.key],quote:r.words}))
   return answer(rows.length?rows.map(r=>r.kind+' · '+r.quote).join('\n'):'I have no confirmed working preferences here yet.',rows)
 }
 const exact=text.match(/^(?:please )?(?:quote (?:my |the )?(?:draft|note|original words)|what did I (?:write|say)|what were my (?:exact )?words) (?:about|mentioning|containing) ([^?!\n.]{1,90})[?.!]*$/i)
 if(exact&&!/\b(?:other|another|previous) (?:project|draft)\b/i.test(text)){
   const terms=keys(exact[1])
   if(terms.length){
     // A question about authored words takes precedence over a verb such
     // as “write” in the progress matcher. Never inspect a different draft.
     if(s.projects.some(q=>q.id!==p.id&&text.toLowerCase().includes(q.title.toLowerCase())))
       return answer('Switch to the project you want to quote first.')
     const passage=one(paragraphs(p.draft,p.title+' · draft'),exact[1],'You wrote')
     if(passage)return passage
     const found=originalQuote(s,p,exact[1])
     if(found)return found
   }
 }
 const intent=text.match(/^(?:please |can you |could you )?(?:remind me (?:of |about )?)?(?:what (?:was|am|were|are) (?:I|we) (?:making|planning|creating|building|doing|working on)(?: for| about| with)?|what was (?:that|the|my)|what about|remind me about)\s+([^?!\n.]{1,120})[?.!]*$/i)
 if(!intent||/\b(?:promise\w*|owe|commitment\w*|deadline|done|finished|other project|draft|decision|decide|next step|yesterday|last week)\b/i.test(text))return
 const topic=intent[1],terms=keys(topic).filter(t=>!['discussed','mentioned','discuss','talked','idea','project'].includes(t))
 if(!terms.length)return
 const matches=s.projects.filter(q=>contains(q.title,terms))
 if(!matches.length&&terms.length===1&&terms[0].length>=5){
   const stem=w=>w.replace(/(?:ing|ers?|ed|s)$/,'').replace(/graphy?$/,'')
   const key=stem(terms[0])
   if(key.length>=4)matches.push(...s.projects.filter(q=>tokens(q.title).some(t=>stem(t)===key)))
 }
 if(matches.length>1)return answer('More than one project fits. Which project did you mean?')
 if(matches.length===1){
   if(matches[0]!==p)return answer('That sounds like a different project. Switch projects to pick it up.')
   return answer('Your project is '+p.title+'.\nNext step · '+p.cue,[{kind:'Project',quote:p.title},{kind:'Next step',quote:p.cue}])
 }
 const evidence=one([...originals(s,p).filter(r=>r.kind.startsWith('My memory · Project ')),...paragraphs(p.draft,p.title+' · draft')],terms.join(' '),'In this project you wrote')
 if(evidence)return evidence
}
module.exports={lookup,originalQuote,untracked}
