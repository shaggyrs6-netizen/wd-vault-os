'use strict'
const {randomUUID}=require('node:crypto')
const changes=require('./changes.cjs')
const {ledger}=require('./completion.cjs')
const check=v=>{if(!v)throw Error('CHECK_CHANGE')}
const names={park:'Park idea',start:'Start project',switch:'Return to project',source:'Keep source locally',seed:'Article seed',draft:'Append my words to the draft',promise:'Record personal promise',lesson:'Keep a lesson',handover:'Dated handover',step:'Next step',edit:'Project edit',finish:'Reported complete',reopen:'Correction · reopened',update:'Reviewed update',restoreField:'Selective restore',reconcile:'File review',add:'New project'}
const dateKey=d=>[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
function monday(day){
 const d=new Date(day+'T12:00:00Z')
 d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7)
 return d.toISOString().slice(0,10)
}
const count=(rows,kind,singular,plural=singular+'s')=>{
 const n=rows.filter(r=>r.kind===kind).length
 return n+' '+(n===1?singular:plural)
}
const same=(a,b)=>a.trim().toLowerCase()===b.trim().toLowerCase()
const clean=t=>t.trim().replace(/[.!]$/,'').trim()
const pending=s=>ledger(s).filter(r=>r.status==='open')
const words=t=>new Set(t.toLowerCase().match(/[a-z]{4,}/g)||[])
const overlap=(a,b)=>[...words(a)].filter(x=>words(b).has(x)&&!['that','this','about','with','what','have','when','from','should','will','were'].includes(x)).length
function suggest(s,message){
 const text=message.trim(),p=s.projects.find(x=>x.id===s.active)
 if(!text||text.length>2400||/\b(?:off the record|do not save|don['’]t save|do not keep|don['’]t remember|password|secret)\b/i.test(text))return
 const history=(s.work||[]).filter(r=>r.project===s.active)
 const answer=reply=>({reply,local:true})
 const offer=(kind,extra={},display=text)=>{
  const event={everyday:true,recorded:new Date().toISOString(),kind,text,project:s.active,...extra}
  const duplicate=history.some(r=>r.kind===kind&&same(r.text,text))
  if(duplicate&&!['start','switch','handover','park'].includes(kind))return answer('Those words are already recorded here.')
  return {token:randomUUID(),rev:s.rev,event,preview:{everyday:true,people:kind==='promise',changes:[{action:kind,text:display,project:extra.title||p.title}]}}
 }
 let m
 if((m=text.match(/^(?:please )?(?:save|keep|remember|file) (?:this )?(?:source|link|article)?[ :]*(https?:\/\/[^\s]+)(?:\s+([\s\S]+))?$/i))){
  try{
   const u=new URL(m[1])
   if(u.username||u.password||/[<>\[\]|]/.test(m[1]))throw Error()
   if(history.some(r=>r.url===u.href))return answer('That source is already linked to this project.')
   return offer('source',{url:u.href})
  }catch{return answer('Please check the link. Nothing was opened or saved.')}
 }
 if(/https?:\/\//i.test(text))return answer('Links are offline here. To keep a reference, say “Save this source” followed by the link and your observation.')
 if((m=message.match(/^(?:please )?(?:add|append|put) (?:this|these words) (?:in|to) (?:my |the )?draft:[ \t]?([\s\S]+)$/i))){
  if(!m[1].trim())return answer('What would you like to write?')
  return offer('draft',{prose:m[1]},m[1])
 }
 if(/^(?:please )?(?:make|write|leave|save|create|give me) (?:me )?(?:a |an |the )?hand[ -]?over\b/i.test(text)){
  const open=pending(s).filter(r=>r.project===p.title)
  return offer('handover',{outstanding:open.map(r=>r.number)},'Pick up here · '+p.cue+'\nOutstanding promises for this project · '+open.length)
 }
 if(/^(?:please )?(?:create|start|save|keep|make|capture) (?:this as )?(?:a |an )?(?:article |writing |story )?seed\b/i.test(text)){
  const refs=history.filter(r=>['source','draft','step','lesson','edit'].includes(r.kind)).slice(-5)
  if(!refs.length)return answer('What experience or source should the seed build on?')
  return offer('seed',{refs:refs.map(r=>r.id)},text+'\nEvidence · '+refs.map(r=>names[r.kind]).join(', '))
 }
 if(/^(?:please )?(?:remember (?:this )?lesson|lesson (?:learnt|learned)|save (?:this |a )?lesson)[: ,]/i.test(text)){
  if(!history.some(r=>r.kind==='reopen'||r.kind==='finish'))return answer('What happened that we should learn from?')
  return offer('lesson',{refs:[history.findLast(r=>r.kind==='reopen'||r.kind==='finish').id]})
 }
 if(text.includes('?')){
  if(/\b(?:owe|promise|promises|outstanding)\b/i.test(text))return
  const type=/\b(?:seed|article idea)\b/i.test(text)?'seed':/hand[ -]?over/i.test(text)?'handover':/\b(?:source|reference|link)\b/i.test(text)?'source':null
  const hit=history.findLast(r=>type?r.kind===type:r.kind==='lesson'&&(/\blesson/i.test(text)||overlap(text,r.text)>=2))
  if(hit)return {local:true,reply:hit.kind==='handover'?'At handover · '+hit.cue+'\nCurrent step · '+p.cue+'\nStill open here · '+pending(s).filter(r=>r.project===p.title).length:hit.angle||hit.text,sources:[hit,...history.filter(r=>hit.refs?.includes(r.id))].map(r=>({kind:names[r.kind]+' · '+r.day,quote:r.text}))}
  if(/\b(?:weekly review|daily note|this week|last week)\b/i.test(text)&&s.summaries){
   const period=/daily/i.test(text)?'day':'week'
   const key=Object.keys(s.summaries[period]||{}).sort().at(-1)
   if(key){
    const rows=s.summaries[period][key].map(id=>s.work.find(r=>r.id===id))
    const last=rows.at(-1)
    return {local:true,reply:'Latest completed '+period+' · '+key+'\n'+[...new Set(rows.map(r=>r.title))].join(' · ')+'\n'+count(rows,'promise','promise')+' recorded, '+rows.filter(r=>r.kind==='reopen').length+' reopened.\nAt the end of that period · '+last.cue,sources:rows.map(r=>({kind:names[r.kind]+' · '+r.day,quote:r.text}))}
   }
  }
  return
 }
 if(/[\n\r\[\]<>|]/.test(text)||text.length>420)return
 if((m=text.match(/^(?:please )?(?:park|keep|save) (?:this |an? )?idea[: ,]+(.+)/i))){
  const title=clean(m[1])
  if(title.length>100||!title)return answer('What short name should I use for this idea?')
  if(s.projects.some(r=>same(r.title,title)))return answer('That name is already in use.')
  return offer('park',{title})
 }
 if((m=text.match(/^(?:let['’]s |please |I want to |I['’]ve decided to )?(?:start|pursue|go ahead with|make a home for|switch to|return to|go back to|work on) (?:the )?(.+)$/i))){
  const title=clean(m[1])
  const existing=s.projects.find(r=>same(r.title,title))
  if(existing){
   if(existing.id===p.id)return answer('We’re already working on '+p.title+'.')
   return offer(existing.parked?'start':'switch',{title:existing.title,target:existing.id})
  }
  if(/\b(?:start|pursue|make a home for)\b/i.test(text)&&!/^with\b/i.test(title)&&title.length<=100&&title&&!/\b(if|maybe|might|thinking|possibly|instead|but|later|someday|and)\b/i.test(title))
   return offer('start',{title})
 }
 if((m=text.match(/^I promised ([A-Z][a-zA-Z'-]+) (?:to |I would |I['’]d )(.+)$/))){
  if(/\b(?:maybe|if|might|not|unless|and|or)\b|[.!]\s/i.test(m[2]))return answer('Please give me one definite promise at a time.')
  return offer('promise',{person:m[1]})
 }
 if(/^I (?:sent|called|rang|emailed|delivered|paid|returned)\b/i.test(text)){
  const reopen=/\b(?:wrong|mistake|incorrect)\b/i.test(text)
  const candidates=(s.thoughts||[]).filter(r=>r.kind==='Promise'&&r.number&&r.person&&text.toLowerCase().includes(r.person.toLowerCase()))
  if(candidates.length){
   const offers=[]
   for(const row of candidates){
    try{offers.push(changes.prepare(s,[{line:1,action:reopen?'reopen':'finish',target:row.id}],text))}catch{}
   }
   if(offers.length===1)return offers[0]
   return answer('Which promise do you mean? Nothing has changed.')
  }
 }
}
function apply(data,e){
 const p=data.projects.find(x=>x.id===data.active)
 check(e.project===p.id&&names[e.kind])
 if(['start','park','switch'].includes(e.kind)){
  let target=data.projects.find(x=>x.id===e.target)
  if(!target){
   check(e.kind!=='switch'&&!data.projects.some(r=>same(r.title,e.title)))
   target={id:randomUUID(),title:e.title,cue:e.kind==='park'?'Parked idea':'Choose a first step for '+e.title+'.',draft:'',parked:e.kind==='park'}
   data.projects.push(target)
  }
  if(e.kind!=='park'){
   if(target.cue==='Parked idea')target.cue='Choose a first step for '+e.title+'.'
   target.parked=false
   delete target.paused
   data.active=target.id
  }
  e.subject=target.id
 }else if(e.kind==='draft'){
  p.draft+=(p.draft?'\n\n':'')+e.prose
 }else if(e.kind==='promise'){
  const items=data.thoughts??=[]
  const id=items.length+1
  const number=(data.events??=[]).push({focus:p.id,person:e.person,promise:e.text,contact:'',cue:'Reported promise',recorded:e.recorded,sourceId:id})
  items.push({kind:'Promise',number,id,person:e.person,localOnly:true,quote:e.text,recorded:e.recorded,when:''})
 }
 return data
}
module.exports={suggest,apply,dateKey,monday,names}

function record(previous,data,op,e,clock){
 if(!previous||(!e?.everyday&&JSON.stringify(data)===JSON.stringify(previous)))return
 if(e?.mixed){
  for(const c of e.changes){
   const kind=c.action==='step'?'step':['finish','reopen'].includes(c.action)?c.action:'update'
   record(previous,data,op,{everyday:true,kind,text:c.text,changes:[c]},clock)
  }
  return
 }
 if(!e?.everyday&&e?.step!==true&&!data.work&&!clock.track)return
 const p=data.projects.find(r=>r.id===(e?.subject||data.active))
 const action=e?.batch&&e.changes.length===1?e.changes[0].action:'update'
 const kind=e?.everyday?e.kind:e?.step===true?'step':op==='conversation'?(names[action]?action:'update'):op
 const text=e?.everyday?(e.kind==='draft'?e.prose:e.text):e?.step===true?e.text:e?.message||'Updated '+p.title
 const entry={id:randomUUID(),day:dateKey(clock.now),recorded:clock.now.toISOString(),kind:names[kind]?kind:'update',title:p.title,project:p.id,cue:p.cue,text}
 if(kind==='seed')entry.angle=text.replace(/^(?:please )?(?:create|start|save|keep|make|capture) (?:this as )?(?:a |an )?(?:article |writing |story )?seed(?: about| for| on)?[: ,]*/i,'')||'Develop the project evidence below.'
 if(e?.url)entry.url=e.url
 if(e?.refs)entry.refs=e.refs
 if(e?.outstanding)entry.outstanding=e.outstanding
 if(kind==='handover')entry.refs=(data.work||[]).filter(r=>r.project===p.id&&r.kind!=='handover').slice(-6).map(r=>r.id)
 if(kind==='reopen'||kind==='finish')entry.refs=(data.work||[]).filter(r=>r.kind==='promise'&&e.changes.some(c=>c.previous===r.text)).map(r=>r.id)
 ;(data.work??=[]).push(entry)
}
function catchup(data,grants,now){
 const groups={day:{},week:{}}
 const today=dateKey(now)
 for(const r of data.work||[]){
  if(grants.day&&r.day<today)(groups.day[r.day]??=[]).push(r.id)
  if(grants.week&&monday(r.day)<monday(today))(groups.week[monday(r.day)]??=[]).push(r.id)
 }
 let changed=false
 for(const unit of ['day','week'])for(const [date,ids] of Object.entries(groups[unit])){
  if(JSON.stringify(data.summaries?.[unit]?.[date])===JSON.stringify(ids))continue
  const summary=data.summaries??={}
  ;(summary[unit]??={})[date]=ids
  changed=true
 }
 return changed
}
function notes(data,files,label){
 if(!data.work?.length)return
 const headings=new Map(data.work.map((r,i)=>[r.id,data.layout===3?r.day+' · '+names[r.kind]+' · '+(i+1):r.id]))
 const evidence=r=>'[[Everyday/Activity#'+headings.get(r.id)+'|'+names[r.kind]+' · '+r.day+']]'
 const project=r=>'[[Projects/'+r.project+'|'+label(r.title)+']]'
 const quote=t=>t.split('\n').map(l=>'    '+l).join('\n')
 const entries=new Map(data.work.map(r=>[r.id,r]))
 const list=ids=>(ids||[]).map(id=>'- '+evidence(entries.get(id))).join('\n')
 let log='# Activity\n\n[[Home]]\n'
 files['Home.md']+='\n[[Everyday/Activity|Activity]]\n'
 const links=new Map()
 for(const r of data.work){
  const header=names[r.kind]+' · '+r.day
  log+='\n## '+headings.get(r.id)+'\n\n'+header+' · '+project(r)+'\n\n'+quote(r.text)+'\n'
  if(r.refs?.length)log+='\n'+list(r.refs)+'\n'
  const prefix={source:'Knowledge/Source',seed:'Writing/Seed',handover:'Everyday/Handover',lesson:'Everyday/Lesson'}[r.kind]
  if(!prefix)continue
  const stem=prefix+' '+r.day+' '+r.id.slice(0,12)
  const link='[['+stem+'|'+header+']]'
  log+='\n'+link+'\n'
  const related=links.get(r.project)||[]
  related.push(link)
  links.set(r.project,related)
  let body='# '+header+'\n\n'+project(r)+' · '+evidence(r)+'\n\n'
  if(r.kind==='source')body+='[Original reference](<'+r.url+'>) · Link only, not fetched\n\n'
  if(r.kind==='seed')body+='## Your angle\n\n'
  if(r.kind!=='handover')body+=quote(r.angle||r.text)+'\n'
  if(r.kind==='seed'){
   const source=entries.get(r.refs.find(id=>entries.get(id).kind==='draft'))
   if(source)body+='\n## Your own words\n\n'+quote(source.text)+'\n'
  }
  if(r.refs?.length)body+='\n## Evidence\n\n'+list(r.refs)+'\n'
  if(r.kind==='seed')body+='\n## Willow’s question · suggestion only\n\nWhat happened that changed how you saw this?\n'
  if(r.kind==='handover'){
   const lastLesson=r.refs.map(id=>entries.get(id)).findLast(x=>x.kind==='lesson')
   if(lastLesson)body+='\n## Lesson to carry forward\n\n'+quote(lastLesson.text)+'\n'
   body+='\n## Next step at handover\n\n'+quote(r.cue)+'\n\nOpen at handover · '+r.outstanding.length+'\n'
   if(r.outstanding.length)body+='\n'+r.outstanding.map(n=>quote(data.events[n-1].promise)).join('\n')+'\n\n[[Promises|Check current commitments]]\n'
  }
  files[stem+'.md']=body
 }
 for(const [id,related] of links)files['Projects/'+id+'.md']+='\n## Related work\n\n'+related.map(l=>'- '+l).join('\n')+'\n'
 files['Everyday/Activity.md']=log
 for(const unit of ['day','week']){
  const dates=Object.keys(data.summaries?.[unit]||{}).sort()
  const prefix=unit==='day'?'Daily':'Week of'
  for(const date of dates){
   const rows=data.summaries[unit][date].map(id=>entries.get(id))
   const groups=new Map()
   for(const r of rows){
    const group=groups.get(r.project)||[]
    group.push(r)
    groups.set(r.project,group)
   }
   let body='# '+prefix+' '+date+'\n\n[[Home]] · [[Everyday/Activity|Activity]]\n'
   if(unit==='week')body+='\nRecorded this week · '+count(rows,'promise','new promise')+' · '+rows.filter(r=>r.kind==='reopen').length+' reopened · '+count(rows,'lesson','lesson')+' · '+count(rows,'seed','writing seed')+'\n'
   for(const group of groups.values()){
    const last=group.at(-1)
    body+='\n## '+project(last)+'\n\n'
    const highlight=group.findLast(r=>r.kind==='lesson')
    const angle=group.findLast(r=>r.kind==='seed')
    if(highlight)body+='Lesson · '+label(highlight.text)+'\n\n'
    if(angle)body+='Writing idea · '+label(angle.angle||angle.text)+'\n\n'
    for(const r of group){
     const brief=['draft','promise','reopen','finish','update','source','lesson','seed','handover'].includes(r.kind)?'':' — '+label(r.text).slice(0,220)
     body+='- '+evidence(r)+brief+'\n'
    }
    body+='\nLast recorded step · '+label(last.cue)+'\n'
   }
   files['Everyday/'+prefix+' '+date+'.md']=body
  }
  if(dates.length)files['Home.md']+='\n[[Everyday/'+prefix+' '+dates.at(-1)+'|Latest '+(unit==='day'?'daily note':'weekly review')+']]\n'
 }
}
Object.assign(module.exports,{record,catchup,notes})
