'use strict'
const {randomUUID}=require('node:crypto')
const {ledger}=require('./completion.cjs')
const {current}=require('./intake.cjs')
const check=ok=>{if(!ok)throw Error('CHECK_CHANGE')}
const uncertain=/\b(if|might|maybe|perhaps|almost|would|could|probably|possibly|considering|planning to|hope to|haven.t|didn.t|never|not yet|not sure|think|haven’t|wasn.t)\b|\?/i
const negative=/\b(no|not|never|wrong|mistake|incorrect|instead|failed|cancelled)\b|n['’]t\b/i
const roots=s=>s.toLowerCase().match(/[\p{L}\p{N}]+/gu)?.map(w=>w.replace(/(ing|ed|s)$/,'')).filter(w=>w.length>=3&&!['the','and','that','have','promis','with','for','was','about','this','her','him','will','from','had','been','did','now','but','sent','done','didn'].includes(w))||[]
function related(a,b,person=''){
  const words=roots(a).filter(w=>!roots(person).includes(w))
  return roots(b).some(w=>words.includes(w))
}
function split(message){
  // Use complete sentences so evidence cannot omit a leading negation.
  return [...new Intl.Segmenter('en',{granularity:'sentence'}).segment(message)].map(x=>x.segment.trim()).filter(Boolean)
}
function packet(data,message){
  const lines=split(message)
  check(lines.length>0&&lines.length<=32&&lines.every(x=>x.length<=750))
  const records=current(data).filter(r=>!r.replacedBy&&(
    related(r.quote,message)||r.person&&message.toLowerCase().includes(r.person.toLowerCase())||
    r.kind==='Project'||r.kind==='Idea'&&/\b(project|start|business)\b/i.test(message)))
  return {mode:'changes',lines,records:records.map(({id,kind,quote,status,person})=>({id,kind,quote,status,person})),
    projects:data.projects.filter(p=>!p.inbox).map(p=>({title:p.title,status:p.id===data.active?'active':p.paused?'paused':p.parked?'parked':'other'}))}
}
function prepare(s,raw,message){
  const {lines,records,projects}=packet(s,message)
  check(Array.isArray(raw)&&raw.length===lines.length)
  check(!(s.journal||[]).some(item=>item.message.trim()===message.trim()))
  const used=new Set()
  const changes=lines.map((text,i)=>{
    const row=raw.find(r=>r.line===i+1)
    check(row&&typeof row.action==='string')
    const {action,target=0}=row
    const old=records.find(r=>r.id===target)
    const base={text,action,target}
    if(['idea','note','task','uncertain'].includes(action)){
      check(!target)
      return base
    }
    if(['pause','resume'].includes(action)){
      const p=projects.find(p=>p.title===row.project)
      check(p&&!uncertain.test(text)&&!negative.test(text))
      check(action==='pause'?p.status==='active'&&/\b(paus\w*|hold|park\w*|shelv\w*|set aside|break)\b/i.test(text):p.status==='paused'&&/\b(resum\w*|back|restart\w*)\b/i.test(text))
      return {action,text,project:p.title,target:0}
    }
    check(old&&!used.has(target))
    used.add(target)
    check(related(old.quote,text,old.person))
    if(action==='activate'){
      check(old.kind==='Idea'&&!negative.test(text)&&!uncertain.test(text))
      check(/\b(start\w*|active|focus|priority|go ahead|launch\w*|taking on)\b/i.test(text))
      check(typeof row.project==='string'&&row.project.trim()&&row.project.length<=100&&text.toLowerCase().includes(row.project.toLowerCase())&&!/[\n\[\]<>|]/.test(row.project))

      // Multiple mentions need an explicit link proposal and exact shared wording.
      const name=row.project.trim().toLowerCase().replace(/^(?:a|an|the)\s+/,'')
      check(name&&old.quote.toLowerCase().includes(name))
      const existing=projects.filter(p=>p.title.toLowerCase().replace(/^(?:a|an|the)\s+/,'')===name)
      check(existing.length<=1&&(!existing.length||existing[0].status==='parked'))
      const also=row.also||[]
      check(Array.isArray(also)&&also.length<=8)
      const linked=also.map(id=>{
        const candidate=records.find(r=>r.id===id)
        check(candidate?.kind==='Idea'&&!used.has(id)&&name.split(/\s+/).length>=2)
        check([candidate,old].every(r=>r.quote.toLowerCase().includes(name)))
        used.add(id)
        return candidate
      })
      return {...base,project:existing[0]?.title||row.project.trim().replace(/^(?:a|an|the)\s+/i,''),also:linked.map(r=>r.id),previous:[old,...linked].map(r=>r.quote).join(' · ')}
    }
    if(action==='replace'){
      check(['Task','Uncertain','Preference','Memory','Decision','Interest','Idea'].includes(old.kind)&&!uncertain.test(text))
      check(/\b(actually|confirmed|now|moved|changed|instead|rather|correction|rescheduled|checked|switched)\b/i.test(text))
    }else if(action==='finish'||action==='reopen'){
      check(!uncertain.test(text)&&text.length<=420&&!/[\[\]<>|\n]/.test(text))
      if(old.kind==='Promise'){
        check(old.person&&text.toLowerCase().includes(old.person.toLowerCase()))
        check(old.status===(action==='finish'?'open':'completed'))
        const matches=records.filter(r=>r.kind==='Promise'&&r.person===old.person&&r.status===old.status&&related(r.quote,text,r.person))
        check(matches.length===1)
      }else check(old.kind==='Task'&&action==='finish'&&!old.status)
      if(action==='finish')check(!negative.test(text)&&/\b(sent|rang|called|spoke|paid|finished|completed|renewed|delivered|posted|submitted|emailed|returned|handed|made)\b/i.test(text))
      else check(/\b(wrong|mistake|incorrect|reopen|still need)\b/i.test(text))
    }else check(false)
    return {...base,previous:old.quote}
  })
  check(changes.filter(c=>['activate','resume'].includes(c.action)).length<=1&&changes.filter(c=>c.action==='pause').length<=1)
  const event={batch:true,message,changes,recorded:new Date().toISOString()}
  apply(structuredClone(s),event)
  return {token:randomUUID(),rev:s.rev,event,preview:{changes}}
}
function apply(data,event){
  const journal=data.journal??=[]
  check(!journal.some(item=>item.message.trim()===event.message.trim()))
  const items=data.thoughts??=[]
  const events=data.events??=[]
  const {changes,recorded}=event
  const paused=changes.find(c=>c.action==='pause')
  const focus=changes.find(c=>c.action==='activate'||c.action==='resume')
  const prior=data.projects.find(p=>p.id===data.active)
  if(paused){
    check(prior.title===paused.project)
    prior.parked=prior.paused=true
  }
  if(focus){
    let project=data.projects.find(p=>p.title===focus.project)
    if(focus.action==='activate'){
      if(project){
        check(project.parked&&!project.paused)
        project.cue=focus.text.slice(0,360)
      }else{
        project={id:randomUUID(),title:focus.project,cue:focus.text.slice(0,360),draft:'',parked:false}
        data.projects.push(project)
      }
    }
    check(project)
    project.parked=false
    delete project.paused
    data.active=project.id
  }else if(paused){
    let box=data.projects.find(p=>p.inbox)
    if(!box){
      box={id:randomUUID(),title:'My inbox',cue:'Choose what to work on next.',draft:'',inbox:true,parked:false}
      data.projects.push(box)
    }
    data.active=box.id
  }
  for(const c of changes){
    const old=items.find(r=>r.id===c.target)
    const id=items.length+1
    if(c.action==='finish'||c.action==='reopen'){
      if(old.number){
        const promise=ledger(data).find(p=>p.number===old.number)
        check(promise&&promise.status===(c.action==='finish'?'open':'completed'))
        const common={person:promise.person,recorded}
        events.push(c.action==='finish'?{...common,focus:data.active,completed:promise.number,evidence:c.text,confirmed:promise.promise,keepFocus:true}
          :{...common,focus:events[promise.number-1].focus,reopen:promise.number,reason:c.text})
      }else old.status='completed'
    }
    if(['replace','activate'].includes(c.action))old.replacedBy=id
    for(const other of c.also||[]){
      const idea=items.find(r=>r.id===other)
      check(idea?.kind==='Idea'&&!idea.replacedBy)
      idea.replacedBy=id
    }
    const kind=({idea:'Idea',task:'Task',note:'Memory',uncertain:'Uncertain',activate:'Project',replace:'Decision',pause:'Decision',resume:'Decision',finish:'History',reopen:'History'})[c.action]
    check(kind)
    items.push({id,kind,quote:c.text,...(old?.localOnly?{localOnly:true}:{}),person:old?.person||'',when:'',relatedTo:old?.id||0,change:c.action,recorded})
  }
  journal.push(event)
  return data
}
function notes(data,files){
  if(!data.journal?.length)return
  files['Conversation updates.md']='# Conversation updates\n\n[[Home]] · [[My memory]]\n'+data.journal.map((j,i)=>
    '\n## '+(i+1)+' · '+(j.undone?'Withdrawn · ':j.delegated?'Automatic · ':'')+j.recorded+'\n\n'+j.message.split('\n').map(s=>'    '+s).join('\n')+'\n').join('')
  files['Home.md']+='\n[[Conversation updates]]\n'
}
module.exports={packet,prepare,apply,notes}
