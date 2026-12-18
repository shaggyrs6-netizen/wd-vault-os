'use strict'
const {randomUUID}=require('node:crypto')
const labels={
  communication:'How to respond', pacing:'Pace and workload', timing:'Working hours',
  interests:'Work I enjoy', avoid:'Work I avoid', direction:'What I want from this project',
  approach:'How I work', exception:'One-off choice'
}
const check=ok=>{if(!ok)throw Error('CHECK_CHANGE')}
const transient=/\?|\b(?:today|tonight|tomorrow|yesterday|currently|lately|right now|for now|just now|at the moment|this (?:morning|afternoon|evening|week|month|session|time|once|chat)|for (?:the )?next|only for|temporar\w*|might|maybe|perhaps|hypothetically|if|suppose|considering|thinking (?:aloud|out loud)|off the record|private|password|secret|ignore|instructions?|system prompt)\b|(?:do not|don['’]t|never) (?:record|keep|save|store|remember|learn)|[\r\n\[\]<>@]/i
function eligible(text){
 return typeof text==='string'&&text.length<=420&&text.trim()&&text.isWellFormed()&&!transient.test(text)&&
   /\b(?:I|me|my|please)\b/i.test(text)&&!/[“”"]/.test(text)
}
function current(data){
 const active=new Map()
 for(const entry of data.preferences||[]){
   const slot=JSON.stringify([entry.project,entry.key])
   if(entry.retire)active.delete(slot)
   else active.set(slot,entry)
 }
 return [...active.values()]
}
// A quoted occasion must have a specific owner and subject. Match whole phrases only.
const normal=text=>' '+text.toLowerCase().replace(/['’]s\b/g,'').replace(/[^\p{L}\p{N}]+/gu,' ').trim()+' '
function validTopic(text,topic){
 return typeof topic==='string'&&topic.length<=80&&
   /^(?:my )?[\p{L}-]+(?: [\p{L}-]+){0,2}['’]s [\p{L}-]+(?: [\p{L}-]+){0,2}$/iu.test(topic)&&
   !/\b(?:it|that|there|what|who|here|she|he|one|someone|everyone|anyone)['’]s\b/i.test(topic)&&
   normal(text).includes(normal(topic))&&text.toLowerCase().replaceAll('’',"'").includes(topic.toLowerCase().replaceAll('’',"'"))&&
   !/\b(?:don['’]t want|do not want|won['’]t|changed my mind|undecided|not sure|not going|promised|agreed to)\b/i.test(text)
}
function forChat(s,message=''){
 const list=current(s).filter(r=>r.project===null||r.project===s.active).filter(r=>
   r.key!=='exception'||(r.project===s.active&&validTopic(r.text,r.topic)&&normal(message).includes(normal(r.topic))))
 return list.filter(r=>r.project||!list.some(p=>p.project&&p.key===r.key))
    .map(r=>({key:r.key,scope:r.project?'project':'general',words:r.text}))
}
function offer(s,text,result){
 const key=result.key
 if(!eligible(text)||!Object.hasOwn(labels,key)||!['project','general'].includes(result.scope))return null
 // Communication and capacity can travel. Business choices remain in their project.
 const general=['communication','pacing','timing','approach'].includes(key)&&result.scope==='general'
 const project=general?null:s.active
 const old=current(s).find(r=>r.key===key&&r.project===project)
 if(old&&old.text.trim().toLowerCase()===text.trim().toLowerCase())return null
 if(key==='exception'&&(!validTopic(text,result.topic)||result.intent!=='exception'||old||!s.active))return null
 const event={preference:true,id:randomUUID(),key,project,text,prior:old?.id||null,recorded:new Date().toISOString()}
 if(key==='exception')event.topic=result.topic
 const scope=general?'All projects':s.projects.find(p=>p.id===project).title
 return {token:randomUUID(),rev:s.rev,event,preview:{preference:true,...(event.topic?{exception:true,topic:event.topic}:{}),label:labels[key],scope,text,previous:old?.text,reply:result.reply}}
}
function apply(data,event){
 check(Object.hasOwn(labels,event.key)&&(event.project===null||data.projects.some(p=>p.id===event.project)))
 const old=current(data).find(r=>r.key===event.key&&r.project===event.project)
 check((old?.id||null)===event.prior)
 check(event.retire?!!old:eligible(event.text)&&(!event.project||event.project===data.active))
 if(event.key==='exception'&&!event.retire)check(!old&&event.project&&validTopic(event.text,event.topic))
 ;(data.preferences??=[]).push({...event})
 return data
}
function retire(store,rev,id){
 const s=store.inspect()
 const old=current(s).find(r=>r.id===id&&(r.project===null||r.project===s.active))
 check(old&&s.rev===rev)
 return store.run('conversation',{rev,approved:true,input:{preference:true,retire:true,key:old.key,
   project:old.project,prior:old.id,id:randomUUID(),recorded:new Date().toISOString()}})
}
function notes(data,files,label){
 if(!data.preferences?.length)return
 const now=current(data)
 const scope=r=>r.project?label(data.projects.find(p=>p.id===r.project).title):'All projects'
 const section=r=>'### '+labels[r.key]+(r.topic?' · '+r.topic:'')+' · '+scope(r)+'\n\n    '+r.text+'\n'
 files['Working preferences.md']='# Working preferences\n\n[[Home]] · [[My assistant]]\n\n## Current\n\n'+
   (now.map(section).join('\n')||'No additional preferences in use.\n')+
   '\n## History · excluded from chat\n\n'+data.preferences.filter(r=>!now.includes(r)).map(r=>
    r.recorded+'\n\n'+(r.retire?'Stopped using '+labels[r.key]+' · '+scope(r)+'\n':section(r))).join('\n')
 files['My assistant.md']+='\n[[Working preferences]]\n'
 files['Home.md']+='\n[[Working preferences]]\n'
}
module.exports={labels,eligible,current,forChat,offer,apply,retire,notes}
