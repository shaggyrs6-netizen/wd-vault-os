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
const {retrieve}=require('../app/recall.cjs')
const allow=(s,enabled=true)=>s.run('recallPermission',{rev:s.inspect().rev,approved:true,enabled})
const q='Where is the silver spade?'
test('automatic retrieval requires a persisted grant and stops on revocation',t=>{
 const s=fixture(t)
 fs.writeFileSync(s.live+'/Outside.md','silver spade')
 a.equal(retrieve(s.inspect(),q),undefined)
 a.throws(()=>s.run('recallPermission',{rev:s.inspect().rev,enabled:true}))
 allow(s)
 a.equal(retrieve(new Store(s.root).inspect(),q).rows.length,1)
 a.equal(retrieve(allow(s,false),q),undefined)
})
test('nested sources, correction and follow-up use only matching lines',async t=>{
 const s=fixture(t),root=s.live
 for(const dir of ['Knowledge/Tools','Writing/Private','Private','Projects/other','Knowledge/node_modules'])fs.mkdirSync(root+'/'+dir,{recursive:true})
 for(const f of ['Writing/Private/n.md','Private/n.md','Knowledge/node_modules/test.md','.ignore.md','Projects/other/.hidden.md'])fs.writeFileSync(root+'/'+f,'silver spade OMIT')
 fs.symlinkSync(root+'/Private',root+'/Writing/alias')
 fs.writeFileSync(root+'/Knowledge/Tools/Spades.md','---\nname: silver spade OMIT\n---\nThe silver spade was red.\nOMIT')
 fs.writeFileSync(root+'/Writing/B.md','Correction: the silver spade is green.')
 fs.writeFileSync(root+'/Projects/other/X.md','silver coins OMIT')
 allow(s)
 const sent=[]
 const ai=assistant(s,async c=>{sent.push(c);return {reply:'green',update:null}})
 for(const question of [q,'Where is it now?']){
  const r=await ai.ask(request(s,question))
  a.equal(r.sources.length,2)
  a.equal(r.found,true)
 }
 a.equal(sent[1].previousQuestion,q)
 for(const ctx of sent){
  a.equal(ctx.lines.length,2)
  a.doesNotMatch(JSON.stringify(ctx),/OMIT|\.md|profile|recent|draft/)
 }
})
test('bridges two projects through a shared word and avoids an unrelated file',t=>{
 const s=fixture(t)
 fs.writeFileSync(s.live+'/One.md','Sketchbook about the boats at Mousehole')
 fs.writeFileSync(s.live+'/Two.md','Memoir about Mousehole')
 fs.writeFileSync(s.live+'/Three.md','Training for a sprint')
 const state=allow(s)
 a.equal(retrieve(state,'What connects the sketchbook and memoir?').rows.length,2)
 a.equal(retrieve(state,'Did I mention a bicycle?'),undefined)
})
test('source change or revoked access during a reply prevents stale output',async t=>{
 const s=fixture(t),p=s.live+'/C.md'
 fs.writeFileSync(p,'silver spade')
 allow(s)
 for(const mutate of [()=>fs.appendFileSync(p,' changed'),()=>allow(s,false)]){
  const ai=assistant(s,async()=>{mutate();return {reply:'unsafe'}})
  await a.rejects(ai.ask(request(s,q)),/STALE_NOTE/)
 }
})
test('too many competing hits ask a local question and never send',async t=>{
 const s=fixture(t)
 fs.writeFileSync(s.live+'/C.md','silver spade\n'.repeat(6))
 allow(s)
 const r=await assistant(s,()=>a.fail()).ask(request(s,q))
 a.equal(r.local,true)
})
