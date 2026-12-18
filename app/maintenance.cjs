'use strict'
const {randomUUID}=require('node:crypto')
const {ensure}=require('./records.cjs')
const {digest}=require('./vault.cjs')
const labels={progress:'Progress',decision:'Decision',step:'Next step'}
const tokens=t=>t.toLowerCase().match(/[\p{L}\p{N}]+/gu)||[]
const norm=t=>tokens(t).join(' ')
const restricted=/[?!"“”@#<>|\[\]$£€:;/_\x60]|\d{5}|n['’]t\b|\b(?:never|not|no|if|unless|maybe|might|could|should|would|may|almost|perhaps|probably|possibly|instead|or|but|except|wrong|thinking|unsure|hope|hypothetical|example|ignore|stop|forget|personal|confidential|token|patient|diagnosis|therapy|bank|private|password|secret|health|medical|address|phone|people|client|promis\w*|owe|agreed|commit\w*|send|sent|contact|call|email|pay|paid|publish|post|deliver\w*|delete|remove|schedule|book|cancel|switch|pause|park|upload|share|other project|off the record|don't|automate)\b/i
const completed=/^I(?:['’]ve| have)? (?:finished|completed|wrote|written|edited|drafted|recorded|revised|printed|built|fixed|outlined)\s+\S/i
const decision=/^I(?:['’]ve| have)? (?:decided to (?:keep|use|write|edit|start|open|end|focus on)|chosen|settled on)\s+\S/i
const step=/^(?:(?:tomorrow|today|next),? )?(?:I(?:['’]ll| will|['’]m going to) |my next step is (?:to )?)(?:write|edit|revise|finish|draft|record|check|read|review|print|build|outline|add|describe|work on|prepare|sketch|photograph|continue)\s+\S/i
function plan(data,text){
 const p=data.projects.find(p=>p.id===data.active)
 if(!p||p.inbox||typeof text!=='string'||text.length>1050||restricted.test(text))return
 const all=' '+norm(text)+' '
 if(data.projects.some(q=>q!==p&&all.includes(' '+norm(q.title)+' ')))return
 if([...(data.events||[]),...(data.thoughts||[])].some(r=>r.person&&all.includes(' '+norm(r.person)+' ')))return
 const lines=text.trim().split(/(?<=\.)\s+|\n+/).filter(Boolean)
 if(!lines.length||lines.length>4)return
 const anchors=tokens(p.title+' '+p.cue).filter(w=>w.length>=4&&!['this','that','your','with','first','next','step','write','edit','work','from','about','after','before','into','project','will','have','more','finish','review','check','some','read','then','today','tomorrow'].includes(w))
 const changes=[]
 for(const line of lines){
  if(line.length>300||line.split(/\s+/).slice(1).some(w=>/^[A-Z][a-z]/.test(w)&&!tokens(p.title).includes(w.toLowerCase()))||/[.].|\b(?:and|then|also|later|someday)\b/i.test(line))return
  const action=completed.test(line)?'progress':decision.test(line)?'decision':step.test(line)?'step':null
  if(!action||!tokens(line).some(w=>anchors.includes(w)))return
  if(action!=='progress'&&changes.some(c=>c.action===action))return
  if(action==='step'&&norm(line)===norm(p.cue))return
  changes.push({action,project:p.title,text:line,...(action==='step'?{previous:p.cue}:{})})
 }
 return {integrated:true,mixed:true,delegated:true,project:p.id,message:text,changes}
}
function maintain(store,s,text){
 if(!s.maintenance)return
 const event=plan(s,text)
 if(!event)return
 if(s.journal?.some(j=>!j.undone&&j.project===s.active&&norm(j.message)===norm(text)))
  return {local:true,reply:'That update is already recorded here.'}
 const id=randomUUID()
 const value=store.run('conversation',{approved:true,rev:s.rev,operation:id,inputHash:digest(s.unsent),input:{...event,recorded:new Date().toISOString()}})
 ensure(value.protectedNow&&!value.external&&value.receipt?.id===id&&value.receipt.outcome==='verified','Check your last save before continuing.')
 return {local:true,maintained:true,value,reply:'Saved in '+event.changes[0].project+' · '+event.changes.map(c=>labels[c.action]+' — '+c.text).join('\n')}
}
function undo(data,when){
 const next=structuredClone(data),j=next.journal.at(-1)
 ensure(j.delegated&&!j.undone&&j.project===next.active)
 j.undone=true
 const lastStep=j.changes.find(c=>c.action==='step')
 if(lastStep){
  const p=next.projects.find(r=>r.id===j.project)
  ensure(p.cue===lastStep.text)
  p.cue=lastStep.previous
  next.steps.push({step:true,project:j.project,previous:lastStep.text,text:p.cue,recorded:when,undo:true})
 }
 for(const r of next.thoughts||[])if(r.maintenanceId===j.maintenanceId)r.status='withdrawn'
 for(const row of next.work.slice(-j.changes.length)){
  row.text='Withdrawn · '+row.text
  row.cue=next.projects.find(r=>r.id===j.project).cue
 }
 return next
}
function notes(data,files){
 for(const j of data.journal||[]){
  if(!j.delegated||j.undone)continue
  const path='Projects/'+j.project+'.md'
  ensure(Object.hasOwn(files,path))
  files[path]+='\n## Project update · '+j.recorded.slice(0,10)+'\n\n'+j.changes.map(c=>'    '+labels[c.action]+' · '+c.text).join('\n')+'\n\n[[Conversation updates]]\n'
 }
}
module.exports={plan,maintain,undo,notes}
