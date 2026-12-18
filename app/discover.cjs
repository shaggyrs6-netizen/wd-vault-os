'use strict'
// Approved lab scope: ordinary Markdown directly in the workspace, excluding managed notes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const {render,ensure}=require('./records.cjs')
const stop=new Set('what when where whose which who why have about from into that this your there with would could please tell find said mention mentioned remember notes note does were original recall know anything wrote write again exactly'.split(' '))
function terms(s){
 return new Set((s.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu)||[]).filter(t=>!stop.has(t)))
}
function search(s,message){
 const root=s.paths.workspace
 ensure(s.phase==='open'&&s.protectedNow&&fs.realpathSync(root)===root)
 const managed=render(s),query=terms(message),out=[]
 if(query.size<2)return []
 const files=fs.readdirSync(root,{withFileTypes:true})
 ensure(files.length<=500,'Narrow the folder before searching.')
 let total=0
 for(const file of files){
  const name=file.name
  if(!file.isFile()||!/^([\p{L}\p{N}][^/\x00-\x1f]*)\.md$/iu.test(name)||Object.hasOwn(managed,name))continue
  const p=path.join(root,name)
  const fd=fs.openSync(p,fs.constants.O_RDONLY|fs.constants.O_NOFOLLOW|fs.constants.O_NONBLOCK)
  try{
   const stat=fs.fstatSync(fd)
   if(!stat.isFile()||stat.nlink!==1||stat.size>262144)continue
   total+=stat.size
   ensure(total<=4194304,'Narrow the search folder.')
   const body=Buffer.alloc(stat.size+1)
   ensure(fs.readSync(fd,body,0,body.length,0)===stat.size)
   const bytes=body.subarray(0,stat.size)
   if(bytes.includes(0)||!require('node:buffer').isUtf8(bytes))continue
   const lines=bytes.toString().split(/\r?\n/)
   let props=lines[0]==='---'
   for(let i=0;i<lines.length;i++){
    const quote=lines[i]
    if(props){if(i&&quote==='---')props=false;continue}
    if(!quote.trim()||quote.length>600)continue
    const score=[...terms(quote)].filter(t=>query.has(t)).length
    if(score<2)continue
    out.push({kind:name+' · line '+(i+1),quote,score,hash:crypto.createHash('sha256').update(bytes).digest('hex')})
    ensure(out.length<=100,'Too many matches. Try a more specific question.')
   }
  }finally{fs.closeSync(fd)}
 }
 return out.sort((a,b)=>b.score-a.score).slice(0,5)
}
function preview(s,message){
 const matches=search(s,message)
 return {rev:s.rev,message,token:crypto.randomUUID(),matches}
}
function check(s,review,x){
 ensure(review&&x.approved===true&&x.token===review.token&&x.rev===review.rev&&s.rev===x.rev&&review.message===x.message&&Number.isInteger(x.line))
 const row=review.matches[x.line]
 ensure(row&&JSON.stringify(search(s,x.message)[x.line])===JSON.stringify(row),'STALE_NOTE')
 return {kind:row.kind,quote:row.quote}
}
module.exports={search,preview,check}
