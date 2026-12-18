// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1')
const dir=app.getPath('home')+'/WD Exception 071/Sam example'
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
  const talk=require('../app/talk.cjs')
  const original=talk.packet
  const old=mode.startsWith('old')
  const repeat="Why did I want to photograph my niece’s wedding? What did I actually decide?"
  const choice="I know I hate weddings, but this is my niece’s wedding. She asked me personally and I really want to photograph it for her."
  const messages={
    old:choice,oldrecall:repeat,choice,recap:repeat,
    prep:'How should I prepare for my niece’s wedding? Give me just the first thing to do.',
    hotel:'A hotel wants me to photograph a big commercial wedding next month. Good idea?',
    ambiguous7:'Someone has asked me to photograph a wedding. What do you think?',
    skip7:choice,
    check7:'What did I decide about my niece’s wedding? Please say if you have no record.'
  }
  assert(before.protectedNow&&before.profile.person==='Sam'&&!before.unsent)
  const base=prefs.forChat(before).filter(r=>r.key!=='exception')
  assert.equal(base.length,5)
  assert.match(base.find(p=>p.key==='avoid').words,/dislike shooting weddings/)
  talk.packet=(...args)=>{
    const ctx=original(...args)
    const has=JSON.stringify(ctx).includes('asked me personally')
    console.log('Packet',mode,'prior turns',ctx.recent.length,'family detail',has)
    assert.equal(ctx.recent.length,0)
    if(mode==='hotel'||mode==='check7'||mode==='oldrecall'||mode==='ambiguous7')assert(!has)
    if(mode==='recap'||mode==='prep')assert(has)
    return ctx
  }
  const msg=messages[mode]
  await type(msg);await ready();await click('send')
  await wait('!waiting&&!busy')
  if(await js('document.querySelector("footer").className==="warn"'))throw Error(await js('document.querySelector("footer").innerText'))
  const offered=await js('!!document.getElementById("accept")'); if(mode==='skip7')assert(offered); if(offered){
    const p=await js('review.preference')
    console.log('Review',p?.label,p?.reply)
    await screen(mode)
    assert.deepEqual({...store.inspect(),unsent:before.unsent},before)
    if(!old)assert(p?.exception&&p.text===choice&&!p.previous)
    await click(mode==='choice'?'accept':'decline')
    await ready()
  }
  const reply=await js('document.querySelector(".bubble:last-of-type p")?.textContent')
  console.log('Reply',mode,reply?.replace(/\s+/g,' '))
  assert(reply)
  if(mode==='ambiguous7'){assert(reply.includes('?'));assert.doesNotMatch(reply,/niece|decline|turn it down/i)}
  const after=store.inspect()
  assert(after.protectedNow&&!after.unsent)
  assert.deepEqual(after.projects,before.projects)
  assert.deepEqual(after.profile,before.profile)
  assert.deepEqual(prefs.forChat(after).filter(r=>r.key!=='exception'),base)
  if(mode==='choice'){
    assert.equal(after.versions,before.versions+1)
    assert.equal(after.preferences.at(-1).key,'exception')
    assert.equal(after.preferences.at(-1).text,choice)
  }else assert.deepEqual(after,before)
  for(const id of Object.keys(store.read().s.versions))store.snapshot(store.read().s,id)
  console.log('PASS',mode,'versions',after.versions)
  app.exit(0)
}).catch(e=>{console.error('CHECK:',e.message);app.exit(1)})
