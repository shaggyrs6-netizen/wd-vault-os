const test=require('node:test'),a=require('node:assert/strict')
const {assistant}=require('../app/assistant.cjs')
const {Store}=require('../app/memory.cjs'),fs=require('node:fs')
function fixture(t){
  const d=fs.mkdtempSync('/tmp/wd-test-')
  t.after(()=>fs.rmSync(d,{recursive:true,force:true}))
  const store=new Store(d+'/vault')
  store.run('begin',{approved:true})
  return store
}
const plan={person:'Sue',assistant:'Ash',style:'Short answers first',projects:[
  {title:'Song',draft:'A road',cue:'Bridge',parked:false},
  {title:'Tours',draft:'Private second draft',cue:'Maybe',parked:true}]}
const q={mode:'plan',approved:true,rev:0,message:'A road and Private second draft'}
async function built(t){
  const s=fixture(t),{proposal}=await assistant(s,async()=>plan).ask(q)
  s.run('progress',{rev:0,input:proposal})
  s.run('build',{rev:1,approved:true})
  return s
}
test('permission and fabricated draft rejected',async t=>{
  const s=fixture(t)
  let calls=0
  const ai=assistant(s,async()=>{calls++;return plan})
  await a.rejects(ai.ask({...q,approved:false}))
  a.equal(calls,0)
  await a.rejects(ai.ask({...q,message:'unrelated'}))
  a.equal(s.inspect().input,null)
})
test('stop discards late response',async t=>{
  const s=fixture(t),ai=assistant(s,async()=>plan)
  const pending=ai.ask(q)
  ai.stop()
  await a.rejects(pending)
  a.equal(s.inspect().input,null)
})
test('profile change clears context and unrelated draft stays local',async t=>{
  const s=await built(t),calls=[]
  const ai=assistant(s,async c=>{calls.push(c);return {reply:'ok',update:null}})
  const x={...q,rev:2,expanded:true,mode:'chat',message:'hello'}
  await ai.ask(x)
  s.run('profile',{rev:2,approved:true,input:{...plan,assistant:'Cedar'}})
  await ai.ask({...x,rev:3})
  a.equal(calls[1].profile.assistant,'Cedar')
  a.equal(calls[1].recent.length,0)
  a.ok(!JSON.stringify(calls).includes('Private second draft'))
  a.equal(calls[1].other[0].parked,true)
})
test('disconnected provider leaves local editor available',async t=>{
  const s=await built(t),v=s.inspect()
  await a.rejects(assistant(s,async()=>{throw Error('Offline')}).ask({...q,rev:2,mode:'chat'}))
  a.deepEqual(s.inspect(),v)
  a.ok(s.run('edit',{approved:true,rev:2,input:{id:v.active,draft:'Local only',cue:'Next'}}).protectedNow)
})
const message='Start Tours. Pause Song. Fran offered a tent. I promised samples by Friday.'
const update={focus:'Tours',pause:'Song',cue:'Prepare the samples for Fran',reason:'Pause Song',person:'Fran',contact:'Fran offered a tent',promise:'I promised samples by Friday',when:'Friday'}
const request={mode:'chat',rev:2,message,approved:true}
const mock=(s,u=update)=>assistant(s,async()=>({reply:'Review',update:u}))
test('proposal, cancellation, invalid permission and stale replay',async t=>{
  const s=await built(t),v=s.inspect(),ai=mock(s)
  const offer=await ai.ask(request)
  const action={token:offer.token,approved:true,rev:2}
  a.throws(()=>ai.commit({...action,approved:false}))
  a.throws(()=>ai.commit({...action,token:'fake'}))
  ai.stop()
  a.throws(()=>ai.commit(action))
  a.deepEqual(s.inspect(),v)
  const next=await ai.ask(request)
  s.run('profile',{rev:2,approved:true,input:{...plan,assistant:'Sky'}})
  a.throws(()=>ai.commit({...action,token:next.token}),/out of date/)
})
test('single save, drafts preserved, verified history and fresh recall',async t=>{
  const s=await built(t),ai=mock(s),v=s.inspect()
  const {token}=await ai.ask(request)
  const action={token,approved:true,rev:2}
  const w=ai.commit(action)
  a.equal(w.versions,2)
  a.ok(w.protectedNow)
  a.throws(()=>ai.commit(action))
  a.deepEqual(w.projects.map(p=>p.draft),v.projects.map(p=>p.draft))
  a.equal(w.projects[0].cue,v.projects[0].cue)
  const read=name=>fs.readFileSync(s.live+'/'+name+'.md','utf8')
  a.match(read('Promises'),/Fran.*by Friday/)
  a.match(read('People'),/offered a tent/)
  a.doesNotMatch(read('Focused List'),/Song/)
  const ai2=assistant(new Store(s.root),async c=>{
    a.deepEqual(c.recent,[])
    a.equal(c.updates[0].promise,update.promise)
    a.equal(c.other[0].paused,true)
    return {reply:'Recall',update:null}
  })
  await ai2.ask({...request,rev:3,expanded:true,message:'What did I promise?'})
  a.deepEqual(s.inspect(),w)
})
test('no model-selected files, fabricated promises or dates',async t=>{
  const s=await built(t),v=s.inspect()
  for(const bad of [{path:'/tmp/other'},{promise:'Invented'},{when:'2026-12-18'},{focus:'Unknown'}])
    await a.rejects(mock(s,{...update,...bad}).ask(request))
  a.deepEqual(s.inspect(),v)
})
test('external edit while reviewing preserved',async t=>{
  const s=await built(t),ai=mock(s)
  const {token}=await ai.ask(request)
  fs.appendFileSync(s.live+'/Home.md','outside edit')
  a.throws(()=>ai.commit({token,rev:2,approved:true}),/outside/)
  a.match(fs.readFileSync(s.live+'/Home.md','utf8'),/outside edit$/)
})
const done={completed:1,evidence:'I sent the samples to Fran',feedback:'She loved them',change:'The tent is gone',suggestion:'Maybe in May',focus:'Song',reason:'Song first'}
const complete={...request,rev:3,message:'I sent the samples to Fran. She loved them. The tent is gone. Maybe in May. Song first.'}
async function promised(t){
  const s=await built(t),ai=mock(s)
  const {token}=await ai.ask(request)
  ai.commit({token,rev:2,approved:true})
  return s
}
test('completion keeps exact history and cues through fresh inspection and recall',async t=>{
  const s=await promised(t),v=s.inspect(),ai=mock(s,done)
  const {token,preview}=await ai.ask(complete)
  a.equal(preview.original,update.promise)
  a.deepEqual(v,s.inspect())
  const w=ai.commit({token,rev:3,approved:true})
  a.equal(w.versions,3)
  a.deepEqual(w.events[0],v.events[0])
  a.equal(w.projects[0].cue,v.projects[0].cue)
  a.equal(w.projects[1].paused,true)
  a.deepEqual(w.projects.map(p=>p.draft),v.projects.map(p=>p.draft))
  a.match(fs.readFileSync(s.live+'/Promises.md','utf8'),/Outstanding\s+None recorded.\s+## Completed[\s\S]*Friday/)
  await a.rejects(ai.ask({...complete,rev:4}))
  await assistant(new Store(s.root),async ctx=>{
    a.equal(ctx.promises.length,1)
    a.equal(ctx.promises[0].status,'completed')
    a.match(ctx.other[0].cue,/Tentative only/)
    a.deepEqual(ctx.recent,[])
    return {reply:'Done',update:null}
  }).ask({...request,rev:4,expanded:true,message:'Any promises?'})
})
test('negated, hypothetical, uncertain, wrong-person and invented completions blocked',async t=>{
  const s=await promised(t),v=s.inspect()
  for(const prefix of ['If ','I never said ','I think ','Maybe '])
    await a.rejects(mock(s,done).ask({...complete,message:prefix+complete.message}))
  for(const patch of [{completed:5},{focus:'No such project'},{suggestion:'Booked'},{evidence:'I sent the samples'}])
    await a.rejects(mock(s,{...done,...patch}).ask(complete))
  a.deepEqual(s.inspect(),v)
})
test('cancelled review cannot close a promise',async t=>{
  const s=await promised(t),v=s.inspect(),ai=mock(s,done)
  const {token}=await ai.ask(complete)
  ai.stop()
  a.throws(()=>ai.commit({token,rev:3,approved:true}))
  a.deepEqual(s.inspect(),v)
})
test('multiple promises to same person require clarification',async t=>{
  const s=await promised(t),v=s.inspect()
  v.events.push({...v.events[0],promise:'Send a leaflet'})
  a.throws(()=>require('../app/updates.cjs').prepare(v,done,complete.message))
})
const fix={reopen:1,reason:'I sent Fran the wrong samples.',promise:'I promised to call her on Monday.',when:'on Monday'}
const correcting={...request,rev:4,message:fix.reason+' '+fix.promise}
async function closed(t){
  const s=await promised(t),ai=mock(s,done)
  const {token}=await ai.ask(complete)
  ai.commit({token,rev:3,approved:true})
  return s
}
const {ledger}=require('../app/completion.cjs')
async function corrected(t){
  const s=await closed(t),ai=mock(s,fix),v=s.inspect()
  const {token}=await ai.ask(correcting)
  const w=ai.commit({token,rev:4,approved:true})
  a.deepEqual(w.events.slice(0,2),v.events)
  a.deepEqual(w.projects,v.projects)
  a.equal(w.active,v.active)
  a.deepEqual(ledger(w).map(r=>[r.number,r.status]),[[1,'open'],[3,'open']])
  return s
}
test('reopen keeps history, prior snapshots and independent promise, rejects replay',async t=>{
  const s=await corrected(t),before=s.inspect()
  await a.rejects(mock(s,fix).ask({...correcting,rev:5}))
  a.deepEqual(before,s.inspect())
  const {s:state}=s.read()
  for(const id of Object.keys(state.versions))s.snapshot(state,id)
})
test('fabricated deadline, wrong target or hypothesis cannot reopen',async t=>{
  const s=await closed(t),v=s.inspect()
  for(const patch of [{when:'Tuesday'},{reopen:2},{reason:'Fran'}])
    await a.rejects(mock(s,{...fix,...patch}).ask(correcting))
  await a.rejects(mock(s,fix).ask({...correcting,message:'What if '+correcting.message}))
  a.deepEqual(v,s.inspect())
})
const vague={...request,rev:5,message:"I've done that thing for Fran."}
for(const index of [0,1])test('even a model guess needs selection and approval, closing only choice '+index,async t=>{
  const s=await corrected(t),v=s.inspect(),ai=mock(s,done)
  const reply=await ai.ask(vague)
  a.equal(reply.choices.length,2)
  a.ok(!reply.token)
  a.throws(()=>ai.select({rev:5,key:'fake'}))
  const key=reply.choices[index].key
  const {token}=ai.select({rev:5,key})
  a.deepEqual(v,s.inspect())
  a.throws(()=>ai.select({rev:5,key}))
  const w=ai.commit({token,rev:5,approved:true})
  a.deepEqual(w.projects,v.projects)
  a.equal(w.active,v.active)
  a.equal(ledger(w)[index].status,'completed')
  a.equal(ledger(w)[1-index].status,'open')
  a.ok(w.protectedNow)
})
test('neither and stale selections leave commitments untouched',async t=>{
  const s=await corrected(t),ai=mock(s,done)
  const first=await ai.ask(vague)
  ai.stop()
  a.throws(()=>ai.select({rev:5,key:first.choices[0].key}))
  const second=await ai.ask(vague)
  s.run('profile',{rev:5,approved:true,input:{...plan,assistant:'Em'}})
  a.throws(()=>ai.select({rev:5,key:second.choices[0].key}))
  a.equal(ledger(s.inspect()).filter(r=>r.status==='open').length,2)
})
