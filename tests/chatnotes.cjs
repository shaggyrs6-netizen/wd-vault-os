// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1')
const dir=app.getPath('home')+'/WD Recall 09/Sam example'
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
  await ready()
  assert.equal(await js('turns.length'),0)
  const before=store.inspect()
  const {invoke}=require('../app/assistant.cjs')
  const {retrieve}=require('../app/recall.cjs')
  const prompts={
    camera9:["Didn't Dad mention something about an old camera?",'Where is it now?'],
    harbour9:["Wasn't there something about Grandad and the harbour?"],
    join9:['Is there anything connecting my memoir and photography?'],
    project9:['Where did we get to with the photography project?']
  }
  let index=0
  async function checked(ctx,signal,notice){
    assert.equal(ctx.message,prompts[mode][index])
    assert(!/EXCLUDED|OMIT|purple tag|\.md|Sunday tea|Tuesday call|Tides|Workshop|Train set/i.test(JSON.stringify(ctx)))
    if(mode==='project9'){
      assert.equal(ctx.mode,'talk')
      assert.match(ctx.active.cue,/three portraits/)
    }else{
      assert.equal(ctx.mode,'noterecall')
      assert.deepEqual(Object.keys(ctx).sort(),(index?['mode','message','lines','previousQuestion']:['mode','message','lines']).sort())
      assert.equal(ctx.lines.length,mode==='harbour9'?1:2)
      if(index)assert.equal(ctx.previousQuestion,prompts[mode][0])
    }
    console.log('Approved payload',ctx.mode,ctx.lines?.length||'project cue','excluded markers absent')
    return invoke(ctx,signal,notice)
  }
  const toggle=async()=>{
    await js('document.getElementById("options").open=true')
    await click('autoRecall');await ready()
  }
  if(mode==='allow9'||mode==='revoke9'){
    assert(!fs.existsSync('/auth'))
    if(mode==='allow9'){
      assert(!before.autoRecall)
      assert(!retrieve(before,prompts.camera9[0]))
      await toggle()
    }else{
      assert(before.autoRecall)
      await toggle()
      assert(!retrieve(store.inspect(),prompts.camera9[0]))
      console.log('Verified revocation. Restoring fictional lab opt-in.')
      await toggle()
    }
    assert.equal(retrieve(store.inspect(),prompts.camera9[0]).rows.length,2)
  }else{
    assert(before.autoRecall)
    for(const question of prompts[mode]){
      await type(question);await ready();await click('send')
      await wait('!waiting&&!busy')
      const answer=await js('document.querySelector(".bubble:last-of-type p")?.textContent')
      console.log(question,answer,await js('document.querySelector("footer").innerText'))
      assert(answer&&await js('turns.length')===2*(index+1))
      if(mode!=='project9'){
        const evidence=await js('document.getElementById("evidence").textContent')
        assert(!/EXCLUDED|OMIT|purple tag/.test(evidence))
        console.log('Sources',await js('[...document.querySelectorAll("#evidence b")].map(b=>b.textContent).join(", ")'))
      }
      await screen(mode+index)
      index++
    }
    assert.deepEqual(before,store.inspect())
  }
  console.log('PASS',mode,'versions',store.inspect().versions)
  app.exit(0)
}).catch(e=>{console.error('CHECK:',e.message);app.exit(1)})
