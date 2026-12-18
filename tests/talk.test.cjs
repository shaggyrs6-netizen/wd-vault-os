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
const decision='I’ve decided to start with thyme in my garden.'
const model=async()=>({intent:'step',reply:'Which variety?'})
const permit=(s,enabled)=>s.run('stepPermission',{approved:true,enabled,rev:s.inspect().rev})
test('default review, explicit opt-in, verified cue, restart and undo',async t=>{
 const s=fixture(t),ai=assistant(s,model)
 const x=await ai.ask(request(s,decision))
 a.ok(x.preview);a.equal(s.inspect().versions,1)
 permit(s,true)
 a.throws(()=>ai.commit({approved:true,token:x.token,rev:2}))
 const r=await ai.ask(request(s,decision))
 a.ok(r.value.protectedNow)
 const v=new Store(s.root).inspect()
 a.equal(v.projects[0].cue,decision)
 a.equal(v.versions,2)
 a.match(fs.readFileSync(s.live+'/Focused List.md','utf8'),/thyme/)
 await ai.ask(request(s,decision))
 a.equal(s.inspect().versions,2)
 const after=undo(s,v.rev)
 a.equal(after.projects[0].cue,'Find seeds')
 a.ok(after.protectedNow)
 a.throws(()=>undo(s,after.rev))
})
test('even a wrong model classification cannot auto-save risky or passing statements',async t=>{
 const s=fixture(t),ai=assistant(s,model)
 permit(s,true)
 const old=s.inspect()
 for(const text of ['I might start a garden.','I’ll send Tom my garden plan.','I’ll pay for garden supplies.','I will take a look at the garden.','I will plant the garden if it rains.','I’ve decided to pause my garden.','I’ve decided to start with roses in my garden. What do you think?','I’ve decided not to plant my garden.','I will do it.','I’ve decided to focus on coding.'])await ai.ask(request(s,text))
 a.deepEqual(s.inspect(),old)
})
test('revocation invalidates pending reply and requires review on the next message',async t=>{
 const s=fixture(t)
 permit(s,true)
 const ai=assistant(s,async()=>{permit(s,false);return model()})
 await a.rejects(ai.ask(request(s,decision)))
 a.equal(s.inspect().versions,1)
 a.ok((await assistant(s,model).ask(request(s,decision))).preview)
})
test('scoped question skips unrelated notes, draft and chat history',async t=>{
 const s=fixture(t),calls=[]
 const ai=assistant(s,async c=>{calls.push(c);return {reply:'Hello',intent:'chat'}})
 await ai.ask(request(s,'Different subject'))
 const reply=await ai.ask(request(s,'What do you remember about Tom?'))
 a.match(reply.reply,/seeds/)
 a.doesNotMatch(JSON.stringify(reply),/Lily|Private draft|Different subject/)
 a.equal(calls.length,1) // the unrelated first message only
 a.doesNotMatch(JSON.stringify(calls),/Tom|Lily|promised|Private draft/)
})
test('commitments require review, vague reference does not count as completion',async t=>{
 const s=fixture(t)
 permit(s,true)
 const ai=assistant(s,async()=>({reply:'Review',intent:'change',changes:[{line:1,action:'finish',target:2}]}))
 const before=s.inspect()
 a.match((await ai.ask(request(s,'I did that.'))).reply,/Which/)
 const r=await ai.ask(request(s,'I sent Tom the seeds.'))
 a.ok(r.preview);a.deepEqual(s.inspect(),before)
 const v=ai.commit({rev:before.rev,token:r.token,approved:true})
 a.equal(require('../app/completion.cjs').ledger(v)[0].status,'completed')
})
test('promise question uses only the local register, incidental overlap stays private',async t=>{
 const s=fixture(t)
 const ai=assistant(s,async()=>{throw Error('unexpected transmission')})
 const reply=await ai.ask(request(s,'What do I owe Tom?'))
 a.equal(reply.local,true)
 a.match(reply.reply,/seeds/)
 const {packet}=require('../app/talk.cjs')
 for(const msg of ['Seeds might make an interesting theme','Where did we get to?']){
   const payload=packet(s.inspect(),msg,[])
   a.doesNotMatch(JSON.stringify(payload),/promised Tom/)
 }
})
test('new decision can follow the current cue without restating the project',async t=>{
 const s=fixture(t)
 permit(s,true)
 const ai=assistant(s,model)
 const initial='I’ll start my garden with fragrant thyme and mint.'
 const r=await ai.ask(request(s,initial))
 a.equal(r.value.projects[0].cue,initial)
 const next='I’ll start with the fragrant thyme in a pot.'
 const r2=await ai.ask(request(s,next))
 a.equal(r2.value.projects[0].cue,next)
 const v=undo(s,r2.value.rev)
 a.equal(v.projects[0].cue,initial)
})
test('contact sheet differs from contacting a person',()=>{
 const {clearStep}=require('../app/talk.cjs')
 const s={active:'x',projects:[{id:'x',title:'Photography',cue:'Choose images'}]}
 a.ok(clearStep(s,'I’ve decided to make a photography contact sheet next.'))
 a.ok(!clearStep(s,'I’ll contact a photography supplier.'))
})
