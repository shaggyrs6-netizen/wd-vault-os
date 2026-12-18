const test=require('node:test'),a=require('node:assert/strict')
const {Store}=require('../app/memory.cjs'),{assistant}=require('../app/assistant.cjs'),{undo}=require('../app/talk.cjs'),fs=require('node:fs')
function fixture(t){
 const dir=fs.mkdtempSync('/tmp/wd-talk-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const s=new Store(dir+'/vault')
 s.run('begin',{approved:true})
 const input={person:'Jules',assistant:'Lark',title:'Garden',cue:'Find seeds',draft:'Private draft',style:'Short answers first',step:2,source:'Private draft. I promised Tom the seeds. Ask Lily.',more:[],thoughts:[{kind:'Promise',person:'Tom',quote:'I promised Tom the seeds.'},{kind:'People',person:'Lily',quote:'Ask Lily.'}]}
 s.run('progress',{rev:0,input})
 s.run('build',{rev:1,approved:true,allowPeople:true})
 return s
}
const request=(s,message)=>({rev:s.inspect().rev,mode:'chat',approved:true,natural:true,message})
const ask=(s,mode='discover',extra={})=>({...request(s,'Where did we put the silver spade?'),natural:false,mode,...extra})
test('read locally, send only the reviewed line once and keep all records intact',async t=>{
 const s=fixture(t),initial=s.inspect(),file=s.live+'/Afternoon.md'
 const quote='A silver spade is lying by the pear tree.'
 fs.writeFileSync(file,'---\nsecret: silver spade\n---\n'+quote+'\nOther family details.')
 let sent=[]
 const ai=assistant(s,async c=>{sent.push(c);return {reply:quote,update:null}})
 const r=await ai.ask(ask(s))
 a.deepEqual(sent,[])
 a.deepEqual(r.matches,[{kind:'Afternoon.md · line 4',quote}])
 const x=ask(s,'excerpt',{line:0,token:r.token})
 const result=await ai.ask(x)
 a.equal(result.reply,quote)
 a.deepEqual(sent,[{mode:'excerpt',message:x.message,quote}])
 await a.rejects(ai.ask(x))
 a.equal(sent.length,1)
 a.deepEqual(initial,s.inspect())
})
test('exclude links, hidden and managed files, binary, oversized, unrelated and nested material',async t=>{
 const s=fixture(t),folder=s.live
 const v='silver spade'
 for(const f of ['.hidden.md','Drafts/Private.md','links.md','misc.txt'])fs.writeFileSync(folder+'/'+f,v)
 fs.linkSync(folder+'/links.md',folder+'/also.md')
 fs.symlinkSync(folder+'/misc.txt',folder+'/point.md')
 fs.writeFileSync(folder+'/bin.md',v+'\0')
 fs.writeFileSync(folder+'/big.md',v+' '.repeat(270000))
 fs.writeFileSync(folder+'/other.md','silver tomorrow')
 const ai=assistant(s,()=>a.fail())
 a.deepEqual((await ai.ask(ask(s))).matches,[])
 a.deepEqual((await ai.ask({...ask(s),message:'Where do I find seeds?'})).matches,[])
})
test('source changed, disallowed or mismatched request cannot be sent',async t=>{
 const s=fixture(t),file=s.live+'/Tools.md'
 fs.writeFileSync(file,'silver spade')
 const ai=assistant(s,()=>a.fail())
 for(const patch of [{message:'new question'},{approved:false},{line:2},{token:'wrong'},{}]){
  const {token}=await ai.ask(ask(s))
  if(!Object.keys(patch).length)fs.appendFileSync(file,'\nnew line')
  await a.rejects(ai.ask(ask(s,'excerpt',{token,line:0,...patch})))
 }
})
test('a concurrent edit withholds a superseded reply',async t=>{
 const s=fixture(t),file=s.live+'/Tools.md'
 fs.writeFileSync(file,'silver spade')
 const ai=assistant(s,async()=>{fs.appendFileSync(file,' changed');return {reply:'obsolete'}})
 const {token}=await ai.ask(ask(s))
 await a.rejects(ai.ask(ask(s,'excerpt',{token,line:0})),/STALE_NOTE/)
})
