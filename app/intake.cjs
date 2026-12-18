'use strict'
const {ledger}=require('./completion.cjs')
const kinds=['Project','Writing','Memory','Promise','Task','People','Interest','Idea','Decision','Preference','Uncertain','History','Inbox']
const check=ok=>{if(!ok)throw Error('Review the original wording before continuing.')}
const unsafe=/[\x00-\x1f<>|\[\]]/
const possible=/\b(might|maybe|perhaps|unsure|possibly|if|never|not|cancelled|could|offered)\b|n['’]t\b|\?/i
// Quotes locate evidence. Reconstruct offsets locally, never accept generated prose as source.
function match(source,proposed=[]){
  check(typeof source==='string'&&source.trim()&&source.length<=16000&&Array.isArray(proposed)&&proposed.length<=160)
  const rows=[]
  for(const item of proposed){
    if(typeof item?.quote!=='string'||!item.quote.trim())continue
    const quote=item.quote.trim()
    let start=source.indexOf(quote)
    while(start>=0&&rows.some(r=>start<r.end&&start+quote.length>r.start))start=source.indexOf(quote,start+1)
    if(start<0)continue
    let kind=kinds.includes(item.kind)?item.kind:'Inbox'
    let person=typeof item.person==='string'&&item.person.trim()===item.person&&item.person.length<=64&&quote.includes(item.person)&&!unsafe.test(item.person)?item.person:''
    const when=typeof item.when==='string'&&item.when.length<=80&&quote.includes(item.when)?item.when:''
    // A provider can label a literal first-person promise as a task.
    // Only propose a complete, unqualified sentence for the same people review.
    if(kind==='Task'&&/(?:^|[.!?\n])\s*$/u.test(source.slice(0,start))&&
       (/[.!]$/.test(quote)||/^\s*(?:$|[.!\n])/.test(source.slice(start+quote.length)))){
      const explicit=quote.match(/^I promised ((?:my [\p{L}-]+|\p{Lu}[\p{L}'’-]+(?: \p{Lu}[\p{L}'’-]+)?)) (?:that )?(?:I['’]d|I would|I will|I['’]ll|to) \p{L}/u)
      if(explicit&&!/\b(?:already|cancelled|instead|but|except|actually|didn['’]t|never|done)\b/i.test(quote)){
        person=explicit[1]
        kind='Promise'
      }
    }
    if(kind==='Promise'){
      const prefix=source.slice(0,start).split(/[.!?;\n]/).pop()
      if(!person||possible.test(quote)||/\b(never|not|if|maybe)\b|n['’]t\b/i.test(prefix)||unsafe.test(quote)||quote.length>420||!(/\b(promised|promise|agreed|committed|pledged)\b|\b(told|said)\b.*\b(I would|I['’]d|I will|I['’]ll)\b/i.test(quote)))kind='Uncertain'
      if(rows.some(r=>r.kind==='Promise'&&r.quote.toLowerCase()===quote.toLowerCase()))kind='History'
    }
    rows.push({kind,quote,start,end:start+quote.length,person,when})
  }
  const result=[]
  let pos=0
  function gap(end){
    const raw=source.slice(pos,end), quote=raw.trim()
    if(/[\p{L}\p{N}\p{S}]/u.test(quote)){
      const start=pos+raw.indexOf(quote)
      result.push({kind:'Inbox',quote,start,end:start+quote.length,person:'',when:''})
    }
  }
  for(const row of rows.sort((a,b)=>a.start-b.start)){
    gap(row.start)
    result.push(row)
    pos=row.end
  }
  gap(source.length)
  // A qualifier split from an uncertain date has no useful independent meaning.
  const joined=[]
  for(const r of result){
    const prev=joined.at(-1)
    if(prev?.kind==='Uncertain'&&/^(?:I )?(?:must|need to|should) (?:double[- ]?)?(?:check|confirm)[.!]?$/i.test(r.quote)){
      prev.end=r.end
      prev.quote=source.slice(prev.start,prev.end)
    }else joined.push(r)
  }
  return joined.map((r,i)=>({...r,id:i+1}))
}
function attach(data,input){
  if(!input.thoughts)return
  data.thoughts=input.thoughts.map(r=>({...r}))
  const recorded=new Date().toISOString()
  for(const r of data.thoughts){
    if(r.kind!=='Promise')continue
    const event={focus:null,sourceId:r.id,recorded,person:r.person,promise:r.quote,when:r.when,contact:'',cue:'Independent promise'}
    r.number=(data.events??=[]).push(event)
  }
}
function current(data){
  const promises=ledger(data)
  return (data.thoughts||[]).map(r=>{
    if(r.replacedBy)return {...r,status:'superseded'}
    if(!r.number)return r
    const entry=promises.find(p=>p.number===r.number)
    check(entry&&entry.promise===r.quote)
    return {...r,status:entry.status}
  })
}
function notes(data,files){
  if(!data.thoughts?.length)return
  const items=current(data)
  files['My memory.md']='# My memory\n\n[[Home]] · '+(data.journal?'Original wording and updates':'Original wording from setup')+'\n'+kinds.map(k=>{
    const list=items.filter(r=>r.kind===k)
    if(!list.length)return ''
    return '\n## '+k+'\n\n'+list.map(r=>'### '+r.id+(r.status?' · '+r.status:'')+'\n\n'+r.quote.split('\n').map(l=>'    '+l).join('\n')+'\n').join('\n')
  }).join('')
  files['Home.md']+='\n[[My memory]]\n'
}
const stop=new Set('the and for what was were are have about from where did with how had that this who you she they said tell give any got can could does will when all doing should need want still exactly'.split(' '))
function find(data,message){
  const rows=current(data)
  const q=message.toLowerCase()
  const terms=new Set((q.match(/[\p{L}\p{N}]+/gu)||[]).filter(w=>w.length>=3&&!stop.has(w)).map(w=>w.replace(/s$/,'')))
  const matches=rows.filter(r=>{
    const value=r.quote.toLowerCase()
    return [...terms].some(t=>value.includes(t))
  })
  const named=rows.filter(r=>r.person&&(' '+q.replace(/[^\p{L}\p{N}]+/gu,' ')+' ').includes(' '+r.person.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ')+' '))
  // Keep changes of mind together even if the correction omits the subject.
  function linked(selected){
    const included=new Set(selected)
    for(let i=1;i<rows.length;i++){
      const old=rows[i-1],next=rows[i]
      if(old.kind==='History'&&/^(?:no\b|actually\b|hang on\b|sorry\b|instead\b|it (?:was|got|is)\b|make that\b|correction\b)/i.test(next.quote)){
        if(included.has(old)||included.has(next)){included.add(old);included.add(next)}
      }
    }
    for(const row of rows){
      if(included.has(row)&&row.replacedBy)included.add(rows.find(r=>r.id===row.replacedBy))
      if(row.relatedTo&&included.has(rows.find(r=>r.id===row.relatedTo)))included.add(row)
    }
    return rows.filter(r=>included.has(r))
  }
  if(named.length)return linked(named)
  if(data.journal?.length&&/\b(overview|everything|recap|catch me up|going on|on my plate|all my|whole list|roundup)\b/.test(q)){
    const focus=data.projects.filter(p=>!p.inbox).map(p=>({kind:'Project',status:p.paused?'paused':p.parked?'parked':p.id===data.active?'active':'other',quote:p.title+' — '+p.cue}))
    return [...rows,...focus]
  }
  if(/\b(overview|everything|recap|catch me up|going on|on my plate|all my|whole list|roundup)\b/.test(q))return rows
  if(/\b(promises?|promised|commitments?|owe|agreed)\b/.test(q))return rows.filter(r=>r.kind==='Promise')
  return linked(matches)
}
module.exports={kinds,match,attach,current,notes,find}

// Amend one reviewed promise locally. Preserve its old words as history,
// keep other records stable and refuse to change a project or draft by proxy.
function amend(plan,id,answer){
 const old=plan.thoughts?.find(r=>r.id===id&&r.kind==='Promise')
 check(plan.step===2&&plan.more&&old&&answer.trim()&&answer.length<=420)
 const weekday=/\b(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/gi
 const days=old.quote.match(weekday)||[]
 const short=answer.trim().match(/^(?:actually[, ]+)?(?:make (?:that|it) )?(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)(?:,? (?:not|instead of) (Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday))?[.!]?$/i)
 let quote=answer.trim()
 if(short){
  check(days.length===1&&(!short[2]||short[2].toLowerCase()===days[0].toLowerCase()))
  quote=old.quote.replace(weekday,short[1][0].toUpperCase()+short[1].slice(1).toLowerCase())
 }
 check(quote!==old.quote&&!plan.thoughts.some(r=>r.quote===quote))
 const timing=quote.match(weekday)||[]
 const item={kind:'Promise',quote,person:old.person,when:timing.length===1?timing[0]:''}
 check(match(quote,[item])[0]?.kind==='Promise')
 const source=plan.source+'\n'+quote
 check(source.length<=16000)
 const proposed=plan.thoughts.map(r=>r===old?{...r,kind:'History'}:r).concat(item)
 const thoughts=match(source,proposed)
 check(thoughts.length===proposed.length&&thoughts.every((r,i)=>r.kind===proposed[i].kind&&r.quote===proposed[i].quote))
 return {...plan,source,thoughts}
}
module.exports.amend=amend
