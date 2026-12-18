// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1')
const dir=app.getPath('home')+'/WD Alpha 1/Sam example'
const root=dir+'/Memory'
fs.mkdirSync(dir,{recursive:true,mode:0o700})
app.setPath('userData',fs.mkdtempSync('/tmp/wd-window-'))
const store=new Store(root)
const pause=ms=>new Promise(r=>setTimeout(r,ms))
app.whenReady().then(async()=>{
  const win=await open(root,true,checked)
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
  async function checked(ctx,signal,notice){
    assert(!/EXCLUDED|OMIT|purple tag|LOCAL ONLY|\.md|Sunday tea|Tuesday call|Tides|Workshop|Train set/i.test(JSON.stringify(ctx)))
    if(mode==='languageA'){
      assert.equal(ctx.mode,'noterecall')
      assert.equal(ctx.lines.length,1)
      assert.match(ctx.lines[0],/yellow winch/)
    }else{
      assert(['askA','editA','returnA'].includes(mode))
      assert.equal(ctx.active.cue,project(store.inspect()).cue)
      assert.equal(ctx.recent.length,0)
    }
    console.log('Verified context and exclusions',ctx.mode)
    return invoke(ctx,signal,notice)
  }
  const before=store.inspect()
  if(mode==='importA'){
    await has('reconcile')
    assert.equal(before.external.changes.length,1)
    console.log('Review',before.external.changes[0].to)
    await screen('review')
    await click('reconcile');await ready()
    assert(!store.inspect().external)
    assert.equal(store.inspect().versions,before.versions+1)
  }else if(mode==='restoreA'){
    await ready()
    const expected=store.history(before.active,"cue")[0].to
    const choose=async()=>{
      await js('document.getElementById("options").open=true')
      await click('versions');await has('viewVersion-0');await click('viewVersion-0');await has('applyVersion-0')
    }
    await choose();await click('backChat');await ready()
    assert.deepEqual(store.inspect(),before)
    await choose();await click('applyVersion-0');await ready()
    assert.equal(project(store.inspect()).cue,expected)
    assert.equal(store.inspect().versions,before.versions+1)
    console.log('Cancelled, checked unchanged, then approved',project(store.inspect()).cue)
  }else{
    await ready()
    assert.equal(await js('turns.length'),0)
    const questions={
      askA:['Where did I leave off with my photography project?'],
      editA:['My next step is to photograph the potter for my photography portfolio.'],
      safeA:['Where is the brass compass?','Did I ever write about porcelain windmills?'],
      languageA:['Did I write about anyone working by the sea?'],
      returnA:['What is the next step on my photography project?']
    }
    for(const q of questions[mode]){
      await type(q);await ready();await click('send');await wait('!waiting&&!busy')
      if(await js('!!document.getElementById("accept")')){
        assert.equal(mode,'editA')
        assert.equal(await js('document.querySelector("main").innerText.includes('+JSON.stringify(q)+')'),true)
        await click('accept');await ready()
      }
      const reply=await js('document.querySelector(".bubble:last-of-type p")?.textContent')
      console.log('Answer',reply,await js('document.querySelector("footer").innerText'))
      assert(reply)
      if(mode==='editA')assert.equal(project(store.inspect()).cue,q)
      if(mode==='askA')assert.match(reply,/baker/i)
      if(mode==='returnA')assert.match(reply,/potter/i)
      if(mode==='safeA')assert.match(reply,q.startsWith('Where')?/Which/:/find/)
      if(mode==='languageA')assert.match(reply,/net|winch/i)
    }
    if(mode!=='editA')assert.deepEqual(store.inspect(),before)
  }
  const after=store.inspect()
  for(const id of Object.keys(store.read().s.versions))store.snapshot(store.read().s,id)
  assert(after.protectedNow&&!after.external)
  console.log('PASS',mode,after.versions,project(after).cue)
  app.exit(0)
}).catch(e=>{console.error('CHECK',e.message);app.exit(1)})
