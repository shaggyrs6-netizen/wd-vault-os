// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1')
const dir=app.getPath('home')+'/WD Everyday/Sam example'
const root=dir+'/Memory'
fs.mkdirSync(dir,{recursive:true,mode:0o700})
app.setPath('userData',fs.mkdtempSync('/tmp/wd-window-'))
const store=new Store(root)
const pause=ms=>new Promise(r=>setTimeout(r,ms))
app.whenReady().then(async()=>{
  let day=({beginWeek:7,shoot:8,proofs:9,friday:11,resumeWeek:14,repeatWeek:14,mondayBack:14})[mode]
  const clock=()=>new Date(2026,11,day,12)
  const win=await open(root,true,checked,clock)
  const js=s=>win.webContents.executeJavaScript(s)
  const click=id=>js('document.getElementById('+JSON.stringify(id)+').click()')
  const type=text=>js("(()=>{let e=document.getElementById('message');e.value="+JSON.stringify(text)+";e.dispatchEvent(new Event('input',{bubbles:true}))})()")
  async function wait(condition){
    for(let i=0;i<500;i++){
      if(await js(condition))return
      await pause(140)
    }
    throw Error('Expected '+condition+' / '+await js('document.querySelector("footer").innerText'))
  }
  async function screen(tag){
    await pause(400)
    const file=dir+'/'+tag+'-'+Date.now()+'.png'
    fs.writeFileSync(file,(await win.capturePage()).toPNG(),{flag:'wx',mode:0o600})
    console.log('Screen',tag)
    await pause(1100)
  }
  const has=id=>wait('!!document.getElementById('+JSON.stringify(id)+')&&!document.querySelector("main").inert')
  const {ledger}=require('../app/completion.cjs')
  const {current}=require('../app/intake.cjs')
  const prefs=require('../app/preferences.cjs')
  const ready=()=>wait('!busy&&!waiting&&!dirty&&!!document.getElementById("message")')
  const {invoke}=require('../app/assistant.cjs')
  const project=s=>s.projects.find(p=>p.id===s.active)
  const prose='I thought the harbour was empty.\n\nThen I heard the needles tapping against the wood.'
  const draft='Add this to my draft: '+prose
  const next='My next step is to photograph the harbour netmakers at sunrise.'
  async function checked(ctx,signal,notice){
    assert(['shoot','mondayBack'].includes(mode))
    assert.equal(ctx.mode,'talk')
    assert.equal(ctx.active.title,'Harbour Stories')
    assert(!/Helen|EXCLUDED|OMIT|purple tag|LOCAL ONLY|needles tapping|example.invalid/i.test(JSON.stringify(ctx)))
    console.log('Provider request checked. Prior turns',ctx.recent.length)
    return invoke(ctx,signal,notice)
  }
  await ready()
  const state=()=>store.inspect()
  const read=name=>fs.readFileSync(store.live+'/'+name+'.md','utf8')
  const toggle=async id=>{
    await js('document.getElementById("options").open=true')
    await click(id);await ready()
  }
  async function send(text,review=false,people=false){
    const prev=state()
    if(prev.unsent!==text){await type(text);await ready()}
    await click('send');await wait('!waiting&&!busy')
    if(await js('document.querySelector("footer").className==="warn"'))throw Error(await js('document.querySelector("footer").innerText'))
    const offered=await js('!!document.getElementById("accept")')
    assert.equal(offered,review,'Unexpected review state for '+text)
    if(review){
      assert.equal(state().versions,prev.versions)
      if(people)await click('people')
      await click('accept');await ready()
      assert.equal(state().versions,prev.versions+1)
    }
    const reply=await js('document.querySelector(".bubble:last-of-type p")?.textContent')
    assert(reply)
    console.log('Day',day,text.slice(0,52),'=>',reply.replace(/\s+/g,' ').slice(0,260))
    return reply
  }
  if(mode==='beginWeek'){
    assert(!state().routines.day&&!state().routines.week)
    await send('Park this idea: Harbour Stories.',true)
    assert(!read('Focused List').includes('Harbour Stories'))
    assert(!state().summaries)
    await send('Let’s start Harbour Stories.',true)
    assert.equal(state().projects.length,2)
    assert(read('Focused List').includes('Harbour Stories'))
    await send('Save this source https://example.invalid/netmaking The makers work before the boats return.',true)
    await type(draft);await ready()
    assert.equal(state().unsent,draft)
    console.log('Interrupted with protected unsent draft, routines off.')
  }else if(mode==='shoot'){
    assert.equal(await js('document.getElementById("message").value'),draft)
    await send(draft,true)
    assert.equal(project(state()).draft,prose)
    await toggle('permission')
    await send(next)
    assert.equal(project(state()).cue,next)
    for(const f of ['Focused List','Home','Where I left off','Projects/'+state().active])assert(read(f).includes(next))
    await send('Create an article seed about seeing a working harbour before sunrise.',true)
    const seed=state().work.find(r=>r.kind==='seed')
    assert.equal(seed.refs.length,3)
    assert.equal(project(state()).draft,prose)
  }else if(mode==='proofs'){
    await send('I promised Helen to send the proofs by Friday.',true,true)
    await send('I promised Helen to call the venue on Monday.',true,true)
    await send('I sent Helen the proofs.',true)
    assert.deepEqual(ledger(state()).map(r=>r.status),['completed','open'])
    day=10
    await send('I sent Helen the wrong proofs.',true)
    assert.deepEqual(ledger(state()).map(r=>r.status),['open','open'])
    await send('Remember this lesson: check the proofs against the contact sheet before sending.',true)
    assert.match(await send('What should I check before sending the proofs?'),/contact sheet/)
  }else if(mode==='friday'){
    await send('Switch to Photography business.',true)
    assert(!state().allowSteps)
    assert.match(project(state()).cue,/potter/)
    await send('Go back to Harbour Stories.',true)
    assert.equal(project(state()).draft,prose)
    await send('Leave a handover.',true)
    assert.equal(state().work.at(-1).outstanding.length,2)
    assert(!state().summaries)
    await toggle('day');await toggle('week')
    assert(state().routines.day&&state().routines.week)
  }else if(mode==='resumeWeek'||mode==='repeatWeek'){
    const s=state()
    assert.equal(Object.keys(s.summaries.day).length,5)
    assert.equal(Object.keys(s.summaries.week).length,1)
    assert.equal(s.summaries.week['2026-12-07'].length,s.work.length)
    assert.match(await send('What did we cover last week?'),/2 promises/)
    assert.match(await send('What do I owe Helen?'),/Still open for Helen · 2/)
    assert.match(await send('What does my handover say?'),/sunrise/)
    assert.match(await send('What was my article seed?'),/working harbour/)
    assert.equal(state().versions,s.versions)
    const marker=dir+'/caught-up'
    if(mode==='resumeWeek')fs.writeFileSync(marker,String(s.versions),{flag:'wx'})
    else assert.equal(String(s.versions),fs.readFileSync(marker,'utf8'))
  }else{
    const reply=await send('Where did I leave off on this project?')
    assert.match(reply,/sunrise|netmakers/i)
    assert.equal(project(state()).draft,prose)
    assert.equal(project(state()).cue,next)
  }
  const end=state()
  assert(end.protectedNow&&!end.external)
  for(const id of Object.keys(store.read().s.versions))store.snapshot(store.read().s,id)
  console.log('PASS',mode,end.versions,'versions',end.work.length,'activities',project(end).title)
  app.exit(0)
}).catch(e=>{console.error('CHECK:',e.message);app.exit(1)})
