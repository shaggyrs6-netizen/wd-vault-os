'use strict'
const prefs=require('./preferences.cjs')
const words='When I ask for practical advice, start with a short worked example before explaining it.'
function enabled(s){
  return Array.isArray(s.samples)&&!s.data.preferences?.some(p=>p.key==='communication')
}
function summary(s){
  if(!enabled(s))return {on:false}
  const yes=s.samples.filter(r=>r.kind==='example')
  const ready=yes.length>=3&&new Set(yes.map(r=>r.project)).size>=2&&s.samples.at(-1)?.kind==='example'&&s.samples.length-yes.length<=1
  return {on:true,ready,count:yes.length}
}
function signal(text,result){
  if(result.intent!=='chat'||text.length>360||/[“”"\n@]|\b(?:private|secret|ignore|save|remember|password|hypothetically|pretend|said|wants|prefers|always|never|health|diagnosis|medication|off the record|track|log|record)\b/i.test(text))return
  if(!/^(?:can|could|would) you\b|^(?:show|give|walk|explain|please|what|how)\b/i.test(text.trim()))return
  if(result.format==='principles'&&/\b(?:without|skip|no examples?|just the|only the|theory only)\b/i.test(text))return 'principles'
  if(result.format==='example'&&!/\b(?:not|no|without|skip|avoid|don['’]t|instead of|someone|they|she|he|their)\b/i.test(text))return 'example'
}
function observe(s,session,kind){
  if(!enabled(s)||!['example','principles'].includes(kind)||s.samples.some(r=>r.session===session))return false
  s.samples=[...s.samples,{session,project:s.data.active,kind}].slice(-5)
  return true
}
function proposal(s){
  if(!summary(s).ready||s.unsent)throw Error('Check the suggestion before applying it.')
  return prefs.offer({...s.data,rev:s.rev},words,{key:'communication',scope:'general'}).event
}
module.exports={words,enabled,summary,signal,observe,proposal}
