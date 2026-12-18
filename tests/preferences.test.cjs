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
const prefs=require('../app/preferences.cjs')
const suggest=(s,key,scope='general')=>assistant(s,async()=>({reply:'Understood',intent:'preference',scope,key,text:'invented'}))
async function agree(s,key,text,scope){
 const ai=suggest(s,key,scope),req=request(s,text)
 const result=await ai.ask(req)
 a.equal(result.preview.text,text)
 return ai.commit({approved:true,token:result.token,rev:req.rev})
}
test('temporary states and requests cannot become durable even with wrong provider classification',async t=>{
 const s=fixture(t),initial=s.inspect()
 for(const message of ['I prefer mornings today.','Just this once I want lots of detail.','I like the idea, maybe.','I feel overwhelmed right now.','What do I prefer?','My friend said “I prefer jazz”.','Please don’t remember this.','This afternoon I only have ten minutes.']){
  const r=await suggest(s,'timing').ask(request(s,message))
  a.equal(r.preview,undefined,message)
 }
 a.deepEqual(s.inspect(),initial)
})
test('review required even with automatic next steps, no replays or unknown keys',async t=>{
 const s=fixture(t)
 s.run('stepPermission',{rev:2,approved:true,enabled:true})
 const message='I prefer a short answer.'
 const ai=suggest(s,'communication')
 const req=request(s,message),r=await ai.ask(req)
 a.equal(s.inspect().preferences,undefined)
 ai.stop()
 a.throws(()=>ai.commit({approved:true,token:r.token,rev:req.rev}))
 a.equal((await suggest(s,'publish').ask(req)).preview,undefined)
})
test('only approved words go to another fresh chat, no cross-project spill',async t=>{
 const s=fixture(t)
 await agree(s,'interests','I enjoy growing herbs.')
 await agree(s,'timing','I prefer writing at lunchtime.')
 const other=s.run('add',{input:{title:'Other',draft:'',cue:'Think'},rev:s.inspect().rev,approved:true})
 a.deepEqual(prefs.forChat(other).map(p=>p.key),['timing'])
 const packet=require('../app/talk.cjs').packet(other,'Any ideas?',[])
 a.doesNotMatch(JSON.stringify(packet),/herbs|invented/)
 a.match(JSON.stringify(packet),/lunchtime/)
})
test('revision removes stale preference from chat but preserves local provenance and recovery',async t=>{
 const s=fixture(t)
 const x=await agree(s,'timing','I prefer mornings.')
 const v=await agree(s,'timing','I now prefer evenings.')
 a.equal(v.preferences[1].prior,x.preferences[0].id)
 a.doesNotMatch(JSON.stringify(prefs.forChat(new Store(s.root).inspect())),/mornings/)
 a.match(fs.readFileSync(s.live+'/Working preferences.md','utf8'),/mornings/)
 a.throws(()=>prefs.retire(s,v.rev,x.preferences[0].id))
 const off=prefs.retire(s,v.rev,v.preferences[1].id)
 a.deepEqual(prefs.forChat(off),[])
 a.ok(off.protectedNow)
})
test('project exception overrides general setting, and revocation restores baseline',async t=>{
 const s=fixture(t)
 await agree(s,'pacing','I prefer one thing at a time.')
 const v=await agree(s,'pacing','For gardening I like several choices.','project')
 a.equal(prefs.forChat(v).length,1)
 a.equal(prefs.forChat(v)[0].scope,'project')
 const off=prefs.retire(s,v.rev,v.preferences[1].id)
 a.equal(prefs.forChat(off)[0].scope,'general')
})
