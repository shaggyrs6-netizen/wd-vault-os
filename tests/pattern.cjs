// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1')
const dir=app.getPath('home')+'/WD Vault OS Willow 06/Sam example'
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
    await pause(1100)
  }
  const has=id=>wait('!!document.getElementById('+JSON.stringify(id)+')&&!document.querySelector("main").inert')
  const {ledger}=require('../app/completion.cjs')
  const {current}=require('../app/intake.cjs')
  const prefs=require('../app/preferences.cjs')
  const ready=()=>wait('!busy&&!waiting&&!dirty&&!!document.getElementById("message")')
  await ready()
  assert.equal(await js('turns.length'),0)
  const before=store.inspect()
  assert(before.protectedNow&&before.profile.person==='Sam'&&before.journal.length===6)
  const p=require('../app/patterns.cjs')
  const words={
    first:'Could you show me what a friendly invitation to a local maker might sound like?',
    second:'What would a short caption for a portrait of a retired baker look like?',
    exception:'Can you explain why portraits work better with a story? Just the reasoning today, no examples please.',
    third:'How would you open a childhood memoir about Cornwall? Give me a sample first line.',
    practical:'How can I make the opening of a memoir feel less flat?',
    override:'Could you explain why sensory detail helps a reader? No examples this time.',
    back:'How do I put a nervous portrait sitter at ease?'
  }
  console.log('Fresh',mode,'zero chat turns',JSON.stringify(before.pattern))
  if(mode==='first'&&!before.pattern.on){
    await js('document.getElementById("options").open=true')
    await click('noticeStyle');await ready()
    assert(store.inspect().pattern.on)
  }
  if(mode==='third'||mode==='back'){
    const target=before.projects.find(r=>r.title===(mode==='third'?'Growing up in Cornwall':'Photography business'))
    if(target.id!==before.active){
      await click('leave');await has('choose');await click('choose');await has(target.id)
      await click(target.id);await has('edit');await click('edit');await has('chat')
      await click('chat');await ready()
    }
    assert.equal(store.inspect().active,target.id)
  }
  const start=store.inspect()
  const context=require('../app/talk.cjs').packet(start,words[mode]||'Hello',[])
  console.log('Context',context.active.title,context.preferences.map(r=>r.key).join(','))
  if(context.active.title==='Growing up in Cornwall')assert(context.preferences.every(r=>r.scope==='general'))
  if(mode==='adopt'){
    assert(start.pattern.ready);await screen('proposal')
    await click('usePattern');await ready()
    assert.equal(store.inspect().preferences.at(-1).text,p.words)
    assert.equal(store.read().s.samples,undefined)
  }else{
    assert(!await js('!!document.getElementById("usePattern")'))
    await type(words[mode]);await ready();await click('send')
    await wait('!waiting&&(!document.getElementById("message")||!document.getElementById("message").value||document.querySelector("footer").className==="warn")')
    await ready()
    const reply=await js('document.querySelector(".bubble:last-of-type p")?.textContent')
    console.log('Reply',reply,await js('document.querySelector("footer").innerText'))
    assert(reply)
    await screen(mode)
    const after=store.inspect()
    assert.equal(after.versions,start.versions)
    assert.deepEqual(after.preferences,start.preferences)
    if(['first','second','exception','third'].includes(mode)){
      assert.equal(after.pattern.count,({first:1,second:2,exception:2,third:3})[mode])
      assert.equal(after.pattern.ready,mode==='third')
      assert.equal(store.read().s.samples.at(-1).kind,mode==='exception'?'principles':'example')
    }else{
      assert(!after.pattern.on)
      assert(context.preferences.some(r=>r.words===p.words))
    }
  }
  const after=store.inspect()
  assert(after.protectedNow&&!after.unsent)
  assert.deepEqual(after.projects.map(r=>[r.draft,r.cue]),before.projects.map(r=>[r.draft,r.cue]))
  console.log('PASS',mode,after.versions,JSON.stringify(after.pattern))
  app.exit(0)
}).catch(e=>{console.error('CHECK:',e.message);app.exit(1)})
