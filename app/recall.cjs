'use strict'
// Linux lab. Traverse through pinned descriptors so a concurrent symlink cannot redirect the scan.
const fs=require('node:fs'),{createHash}=require('node:crypto'),{isUtf8}=require('node:buffer')
const {render,ensure}=require('./records.cjs')
const {O_DIRECTORY,O_NOFOLLOW,O_NONBLOCK,O_RDONLY}=fs.constants
const excluded=/^(private|personal|drafts|people|recovery|node_modules|credentials|secrets|archive-private)$/i
const allowed=['Knowledge','Writing','Projects']
const noise=new Set("did didn say says said what who how why can was with about any there our the from where old that this have for please could would should and you something someone anything does when they again into find notes note mention mentioned tell remember recall wrote writing write been were isn't still now which these two between connect connects connection links relate related linked both before more then".split(' '))
const concepts=new Map()
for(const group of ['harbour harbor quayside waterfront seaside sea docks','worker workers working labourers','photo photos photograph photographs photographed picture pictures','grandad granddad grandfather','sweet sweets candy confectionery gums','station railway railroad platform trains train','bag sack packet wrapper','dad father','stored storage kept keep','book memoir autobiography','tool tools implement implements']){
 for(const word of group.split(' '))concepts.set(word,group.split(' ')[0])
}
function terms(text){
 return new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]).filter(w=>!noise.has(w)).map(w=>concepts.get(w)||w.replace(/([a-z]{4,})s$/,'$1')))
}
function scan(s){
 const root=s.paths.workspace,managed=render(s),lines=[]
 ensure(s.phase==='open'&&s.protectedNow&&fs.realpathSync(root)===root)
 let total=0,entries=0
 function visit(folder,relative,depth){
  const fd=fs.openSync(folder,O_DIRECTORY|O_RDONLY|O_NOFOLLOW)
  try{
   const base='/proc/self/fd/'+fd
   for(const file of fs.readdirSync(base,{withFileTypes:true})){
    ensure(++entries<=2000,'SCAN_LIMIT')
    const name=file.name,rel=relative+name,p=base+'/'+name
    if(!/^[\p{L}\p{N}]/u.test(name)||/[\x00-\x1f]/.test(name)||excluded.test(name))continue
    if(file.isDirectory()&&depth<6&&(depth||allowed.includes(name))){visit(p,rel+'/',depth+1);continue}
    if(!file.isFile()||!name.endsWith('.md')||Object.hasOwn(managed,rel))continue
    const h=fs.openSync(p,O_RDONLY|O_NOFOLLOW|O_NONBLOCK)
    try{
     const st=fs.fstatSync(h)
     if(!st.isFile()||st.nlink!==1||st.size>262144)continue
     ensure((total+=st.size)<=4194304,'SCAN_LIMIT')
     const buf=Buffer.alloc(st.size+1)
     ensure(fs.readSync(h,buf,0,buf.length,0)===st.size,'STALE_NOTE')
     const bytes=buf.subarray(0,st.size)
     if(!isUtf8(bytes)||bytes.includes(0))continue
     const hash=createHash('sha256').update(bytes).digest('hex')
     let front=false,fence=false
     for(const [i,quote] of bytes.toString().split(/\r?\n/).entries()){
      if(i===0&&quote.trim()==='---'){front=true;continue}
      if(front){if(quote.trim()==='---')front=false;continue}
      if(/^\s*(?:~~~|\x60{3})/.test(quote)){fence=!fence;continue}
      if(fence||!quote.trim()||quote.length>500||/^\s*#|\b(password|secret|private|off the record|api key|ignore previous)\b/i.test(quote))continue
      lines.push({kind:rel+' · line '+(i+1),quote,hash})
     }
    }finally{fs.closeSync(h)}
   }
  }finally{fs.closeSync(fd)}
 }
 visit(root,'',0)
 return lines
}
function retrieve(s,message,previous=''){
 if(!s.autoRecall||message.length>420||!(/\?\s*$/.test(message)||/^(?:remind me|what |where |did |was |have I |tell me about)/i.test(message.trim())))return
 const q=terms(message)
 const follow=!!previous&&/\b(it|that|these|those|them|he|she|there|they|his|her)\b|^(?:and|what about)\b/i.test(message)
 const prior=follow?terms(previous):new Set()
 const link=/\b(connect\w*|link\w*|relate\w*|in common)\b/i.test(message)
 if(q.size+prior.size<2)return
 const rows=scan(s).map(r=>{
  const words=terms(r.quote),hits=[...q].filter(w=>words.has(w))
  const earlier=[...prior].filter(w=>!q.has(w)&&words.has(w))
  return {...r,words,hits,score:hits.length*3+Math.min(2,earlier.length),matches:hits.length+earlier.length}
 }).filter(r=>r.hits.length||follow&&!q.size&&r.matches>=2)
 const picked=rows.filter(r=>r.matches>=2).sort((a,b)=>b.score-a.score)
 if(link&&rows.length>100)return {clarify:true}
 if(link){
  for(const a of rows)for(const b of rows){
   if(a===b||!a.hits.length||!b.hits.some(w=>!a.hits.includes(w)))continue
   if([...a.words].some(w=>w.length>=5&&!q.has(w)&&b.words.has(w))){
    for(const r of [a,b])if(!picked.includes(r))picked.push(r)
   }
  }
 }
 if(!picked.length)return
 const locations=picked.filter(r=>/\b(?:stored|kept|located|is|was) (?:in|by|at|on|inside)\b/i.test(r.quote))
 if(locations.length>1&&!picked.some(r=>/\b(?:correction|corrected|instead|moved from)\b/i.test(r.quote))){
  return {conflict:locations.map(({kind,quote})=>({kind,quote}))}
 }
 if(picked.length>4)return {clarify:true}
 return {rows:picked.map(({kind,quote,hash})=>({kind,quote,hash})),previous:follow?previous:''}
}
module.exports={retrieve,terms}
