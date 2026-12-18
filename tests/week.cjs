// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1')
const dir=app.getPath('home')+'/WD Vault OS Talk 04/Sam example'
const root=dir+'/Memory'
fs.mkdirSync(dir,{recursive:true,mode:0o700})
app.setPath('userData',fs.mkdtempSync('/tmp/wd-window-'))
const store=new Store(root)
const pause=ms=>new Promise(r=>setTimeout(r,ms))
app.whenReady().then(async()=>{
  const win=await open(root,true)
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
    await pause(1350)
  }
  const has=id=>wait('!!document.getElementById('+JSON.stringify(id)+')&&!document.querySelector("main").inert')
  const {ledger}=require('../app/completion.cjs')
  const {current}=require('../app/intake.cjs')
  const days={
    mon:'I sent Helen the harbour photos this morning. I rang my brother yesterday.',
    tue:'I sent Helen the wrong harbour photos by mistake. The dentist confirmed Wednesday instead of Thursday.',
    wed:'Put the Cornwall book on hold for a few weeks. The photography business is beginning to appeal to me, but I’m still thinking about it.',
    thu:'I’ve decided to start the photography business and make that my focus. I might build a little model railway someday.',
    fri:'I called Helen about the hall. I renewed my driving licence online.'
  }
  const questions={monday:'What have I got going on at the moment?',helen:'What do I owe Helen?',dentist:'When is my dentist appointment?'}
  const message=days[mode]||questions[mode]||'I’ve done that thing for Helen.'
  const before=store.inspect()
  const n=before.journal?.length||0
  const business=before.projects.find(p=>/photography business/i.test(p.title))
  const book=before.projects.find(p=>p.title==='Growing up in Cornwall')
  assert(book&&before.protectedNow&&before.profile.person==='Sam')
  assert.equal(n,days[mode]?Object.keys(days).indexOf(mode):mode==='ambiguous'?0:5)
  assert.equal(before.versions,n+1)
  assert.equal(before.thoughts.slice(0,13).length,13)
  assert.match(before.capture,/Nearly forgot, I promised Helen the harbour photos by Friday/)
  assert((before.journal||[]).every((j,i)=>j.message===Object.values(days)[i]))
  await has('message')
  assert.equal(await js('turns.length'),0)
  await type(message)
  await wait('!dirty')
  if(mode==='ambiguous'){
    await click('send');await has('decline')
    assert.equal(await js('document.querySelectorAll("button[id^=pick-]").length'),2)
    await screen(mode)
    await click('decline');await has('message')
    const after=store.inspect()
    assert.deepEqual({...after,unsent:before.unsent},before)
    console.log('PASS two choices, declined locally, notes unchanged')
  }else if(days[mode]){
    await click('updateMemory');await has('propose')
    await click('propose')
    await wait("document.getElementById('accept')||(!waiting&&(document.querySelector('footer').className==='warn'||document.querySelector('#turns')?.textContent))")
    if(!await js('!!document.getElementById("accept")'))throw Error(await js('document.querySelector("footer").textContent+" "+document.querySelector("#turns")?.textContent'))
    const labels=await js('Array.from(document.querySelectorAll(".bubble b")).map(b=>b.textContent)')
    console.log(mode,labels.join(' / '))
    assert.equal(labels.length,2)
    assert.deepEqual({...store.inspect(),unsent:before.unsent},before)
    await screen(mode)
    await click('accept');await has('message')
    const v=new Store(root).inspect()
    assert.equal(v.versions,n+2)
    assert(v.protectedNow)
    assert.equal(v.journal.at(-1).message,message)
    assert.equal(v.capture,before.capture)
    assert.equal(v.projects.find(p=>p.id===book.id).draft,book.draft)
    assert.equal(v.projects.find(p=>p.id===book.id).cue,book.cue)
    const status=ledger(v).map(r=>r.status)
    const active=v.projects.find(p=>p.id===v.active)
    console.log('Active',active.title,'| photos, call:',status.join(', '),'| snapshots',v.versions)
    assert.deepEqual(status,[n===0?'completed':'open',n===4?'completed':'open'])
    const items=current(v)
    assert.equal(items.find(r=>r.quote.includes('ring my brother')).status,'completed')
    if(n>=1)assert.equal(items.find(r=>r.quote.includes('next Thursday')).status,'superseded')
    if(n>=2)assert(v.projects.find(p=>p.id===book.id).paused)
    if(n===2)assert(active.inbox)
    if(n>=3){
      assert.match(active.title,/photography/i)
      assert.equal(active.id,business.id)
      assert.equal(active.draft,business.draft)
      assert.equal(v.projects.filter(p=>/photography business/i.test(p.title)).length,1)
      assert(items.filter(r=>r.kind==='Idea'&&/photography business/i.test(r.quote)).every(r=>r.status==='superseded'))
      assert(items.some(r=>r.kind==='Idea'&&r.quote.includes('model railway')))
      assert.doesNotMatch(fs.readFileSync(root+'/Workspace/Focused List.md','utf8'),/railway|Cornwall|podcast/)
    }
    if(n===4)assert.equal(items.find(r=>r.quote.includes('renew my driving')).status,'completed')
    console.log('PASS verified update, source, drafts and states')
  }else{
    await click('recall');await has('withSources')
    console.log('Fresh chat. Sources:',await js('document.querySelectorAll(".sources li").length'))
    await click('withSources');await wait('document.getElementById("evidence")&&!waiting')
    const answer=await js('document.querySelector(".bubble:last-of-type p").textContent')
    console.log(mode,answer)
    await screen(mode)
    assert.doesNotMatch(answer,/\b(today|yesterday|tomorrow|tonight|this morning)\b/i)
    if(mode==='dentist')assert.match(answer,/Wednesday/i)
    if(mode==='helen')assert.match(answer,/photo/i)
    if(mode==='monday')assert.match(answer,/photography/i)
    assert.deepEqual(store.inspect(),before)
    console.log('PASS read only, no changes')
  }
  const {s:raw}=store.read()
  for(const id of Object.keys(raw.versions))store.snapshot(raw,id)
  console.log('All recovery versions verified:',Object.keys(raw.versions).length)
  app.exit(0)
}).catch(e=>{console.error('CHECK:',e.message);app.exit(1)})
