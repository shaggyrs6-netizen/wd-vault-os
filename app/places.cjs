'use strict'
const {randomUUID,createHash}=require('node:crypto')
const {ensure}=require('./records.cjs')
function request(data){
 return new Promise((resolve,reject)=>{
  const sock=require('node:net').createConnection('/choose-writing')
  let raw=''
  sock.setEncoding('utf8')
  sock.setTimeout(310000,()=>sock.destroy(Error()))
  sock.on('connect',()=>sock.write('places\n'+JSON.stringify(data)+'\n'))
  sock.on('data',s=>{raw+=s;if(raw.length>2000000)sock.destroy(Error())})
  sock.on('error',reject)
  sock.on('end',()=>{try{const obj=JSON.parse(raw);ensure(!obj.error);resolve(obj)}catch{reject(Error())}})
 })
}
function session(store,send,transport=request){
 let review,offer,pending,continuation,epoch=0,suggested=false
 function cancel(){
  epoch++
  review=offer=continuation=null
  pending?.abort()
 }
 async function act(x){
  const op=x.op
  if(op==='cancel'){cancel();return {}}
  const current=()=>{
   const s=store.inspect()
   ensure(s.phase==='open'&&s.rev===x.rev&&s.protectedNow&&!s.external)
   return s
  }
  const s=current()
  if(op==='auto'&&x.continueToken&&continuation?.token===x.continueToken&&continuation.query===x.query&&continuation.rev===x.rev){
   continuation=null
   return null
  }
  if(['choose','allow','manual','paused','disconnect','hide','status','auto','search'].includes(op)){
   cancel()
   const version=epoch
   if(op==='auto'){
    const {places}=await transport({op:'status'})
    if(!places.length&&!suggested&&/\b(old notes|old writing|old files|previous vault|old vault)\b/i.test(x.query)){
     suggested=true
     continuation={token:randomUUID(),query:x.query,rev:s.rev}
     return {offer:true,continueToken:continuation.token,rows:[]}
    }
    if(!places.some(g=>!g.paused))return null
    if(!/\b(thinking about|getting back|returning to|remember|wrote|written|previous|earlier|before|old|past|used to|notes|find|again|ever)\b/i.test(x.query)&&!x.query.includes('?'))return null
    const explicit=/\b(my old|old notes|old writing|previously|ever write|earlier notes|old project|used to)\b/i.test(x.query)
    if(!explicit&&!places.some(g=>!g.paused&&!g.manual))return null
    x={op:'search',rev:s.rev,query:x.query,auto:!explicit}
   }
   const result=await transport(x)
   ensure(version===epoch)
   if(x.op==='search'){
    current()
    if(op==='auto'&&!result.rows.length&&!result.skips&&!/\b(old|previously|earlier|ever write|used to)\b/i.test(x.query))return null
    review={query:op==='auto'?x.query:null,rows:result.rows,rev:s.rev,until:Date.now()+600000}
    if(op==='auto'){
     continuation={token:randomUUID(),query:x.query,rev:s.rev}
     result.continueToken=continuation.token
    }
   }
   return result
  }
  const version=epoch
  const row=review?.rows.find(r=>r.ref===x.ref)
  ensure(row&&review.rev===s.rev&&review.until>Date.now())
  const check=async()=>{
   ensure((await transport({op:'check',ref:x.ref})).verified&&epoch===version)
   current()
  }
  if(op==='preview'){
   await check()
   ensure(['share','keep'].includes(x.kind))
   offer={token:randomUUID(),ref:x.ref,kind:x.kind}
   return {...row,...offer}
  }
  const grant=offer
  offer=null
  ensure(grant&&x.approved===true&&grant.token===x.token&&grant.kind===op&&grant.ref===x.ref)
  await check()
  if(op==='share'){
   const controller=pending=new AbortController()
   try{
    const result=await send({mode:'editorial',quote:row.quote},controller.signal)
    await check()
    ensure(!controller.signal.aborted&&typeof result.advice==='string'&&result.advice.length<1200&&!result.update&&!result.changes)
    return {advice:result.advice}
   }finally{if(pending===controller)pending=null}
  }
  ensure(op==='keep')
  const key=createHash('sha256').update(row.quote).digest('hex')
  const existing=s.localFindings?.find(r=>r.key===key)
  if(existing)return {duplicate:true}
  const input={title:x.title.trim(),cue:x.cue.trim(),draft:'',localFinding:{key,label:row.label,quote:row.quote}}
  ensure(input.title&&input.cue)
  if(s.projects.some(p=>p.title.toLowerCase()===input.title.toLowerCase()))return {nameTaken:true}
  const answered=review.query
  cancel()
  store.run('add',{input,rev:s.rev,approved:true,answered})
  const value=store.inspect()
  ensure(value.protectedNow&&value.localFindings.some(f=>f.key===key&&f.project===value.active))
  return {value}
 }
 act.cancel=cancel
 return act
}
module.exports={session}
