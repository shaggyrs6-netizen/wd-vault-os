'use strict'
const {randomUUID}=require('node:crypto')
const {ensure}=require('./records.cjs')
const {digest}=require('./vault.cjs')
const {terms}=require('./recall.cjs')
function choose(){
 return new Promise((resolve,reject)=>{
  const sock=require('node:net').createConnection('/choose-writing')
  let data=''
  sock.setEncoding('utf8')
  sock.on('connect',()=>sock.write('pick\n'))
  sock.on('data',chunk=>{data+=chunk;if(data.length>14000000)sock.destroy(Error('Too large'))})
  sock.on('error',reject)
  sock.on('end',()=>{try{resolve(JSON.parse(data))}catch{reject(Error('No selection'))}})
 })
}
function search(files,query){
 ensure(Array.isArray(files)&&files.length<=20&&typeof query==='string'&&query.length<=1000,'Choose up to 20 text files and a short question.')
 const words=terms(query),hits=[],seen=new Set()
 let size=0
 for(const {name,body} of files){
  ensure(typeof name==='string'&&/^[^./\\\x00-\x1f][^/\\\x00-\x1f]*\.(md|txt)$/i.test(name)&&typeof body==='string'&&!body.includes('\0')&&body.isWellFormed()&&Buffer.byteLength(body)<=262144&&(size+=Buffer.byteLength(body))<=2097152)
  const hash=digest(body)
  if(seen.has(hash))continue
  seen.add(hash)
  const lines=body.split(/\r?\n/)
  let front=lines[0]?.trim()==='---',code=false,best
  const title=lines.find(l=>/^#\s+\S/.test(l))?.replace(/^#\s+/,'').slice(0,120)||name
  for(const [i,quote] of lines.entries()){
   if(front){if(i&&quote.trim()==='---')front=false;continue}
   if(/^\s*(?:~~~|\x60{3})/.test(quote)){code=!code;continue}
   if(code||!quote.trim()||quote.length>1200||/^\s*#/.test(quote))continue
   const score=[...terms(quote)].filter(w=>words.has(w)).length
   if(score>=2&&(!best||score>best.score))best={score,quote,line:i+1}
  }
  if(best)hits.push({name,body,hash,title,...best})
 }
 return hits.sort((a,b)=>b.score-a.score).slice(0,5)
}
function session(store,pick=choose){
 let review
 return async (op,x)=>{
  const s=store.inspect()
  ensure(s.phase==='open'&&s.protectedNow&&!s.external&&s.rev===x.rev&&x.approved===true,'Check your project before continuing.')
  if(op==='chooseWriting'){
   review=null
   const files=await pick()
   const live=store.inspect()
   ensure(live.rev===s.rev&&live.protectedNow&&!live.external&&live.active===s.active,'Project changed. Choose again.')
   const hits=search(files,x.query)
   review={rev:s.rev,project:s.active,hits,token:randomUUID(),until:Date.now()+600000}
   return {token:review.token,count:files.length,matches:hits.map(({name,title,line,quote,hash})=>({name,title,line,quote,linked:s.projects.find(p=>p.id===s.active).articles?.some(a=>a.hash===hash)}))}
  }
  const r=review
  review=null
  ensure(op==='linkWriting'&&r&&r.token===x.token&&r.rev===s.rev&&r.project===s.active&&r.until>Date.now()&&Number.isInteger(x.index)&&r.hits[x.index],'Choose the article again.')
  const {score,...article}=r.hits[x.index]
  const value=store.run('conversation',{approved:true,rev:s.rev,operation:r.token,inputHash:digest(s.unsent),input:{article,project:r.project,recorded:new Date().toISOString(),preserveInput:true}})
  ensure(value.protectedNow&&value.receipt?.id===r.token,'Check the recovery copy.')
  return {value}
 }
}
function apply(data,e){
 const p=data.projects.find(p=>p.id===data.active),a=e.article
 ensure(p&&e.project===p.id&&digest(a.body)===a.hash&&a.body.split(/\r?\n/)[a.line-1]===a.quote)
 ensure(!p.articles?.some(r=>r.hash===a.hash),'Already linked to this project.')
 ;(p.articles??=[]).push({...a,recorded:e.recorded})
 return data
}
function notes(data,files,label){
 for(const p of data.projects)for(const a of p.articles||[]){
  const stem='Earlier writing '+a.hash
  const title=label(a.title)||'Earlier writing'
  const project='Projects/'+p.id
  files[project+'.md']+='\n## Earlier writing\n\n[['+stem+'|'+title+']] · line '+a.line+'\n\n    '+a.quote+'\n'
  const key=stem+'.md'
  if(!files[key])files[key]='# '+title+'\n\nSource · '+label(a.name)+'\n\n'+a.body.split(/\r?\n/).map(l=>'    '+l).join('\n')+'\n'
  files[key]+='\n[['+project+'|'+label(p.title)+']]\n'
 }
}
module.exports={session,search,apply,notes}
