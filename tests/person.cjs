// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1')
const dir=app.getPath('home')+'/WD Vault OS Willow 05/Sam example'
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
  assert.match(before.projects.find(p=>p.id===before.active).cue,/three portraits/)
  const opinion='What sort of photography business would suit me, and how would you spend my first working day?'
  const statements={
    avoid:'I really dislike shooting weddings. The pressure takes the fun out of photography for me.',
    interests:'I love photographing older people because the stories they tell matter as much to me as the pictures.',
    direction:'I want photography to cover my costs and stay enjoyable. I have no ambition to build a big company.',
    pacing:'I work best when you give me just one manageable action at a time. Long lists overwhelm me.',
    timing:'I prefer doing my creative work in the mornings. Afternoons are usually better for admin.'
  }
  const replacement='I’ve changed my routine for good. I now do my best creative work in the evenings and use mornings for admin.'
  const refused='I prefer all my answers in rhyming couplets.'
  async function say(text){
    await type(text);await ready();await click('send')
    await wait('!waiting && (document.getElementById("accept")||document.querySelector("footer").className==="warn"||!document.querySelector("#message").value)')
    if(await js('document.querySelector("footer").className==="warn"'))throw Error(await js('document.querySelector("footer").innerText'))
    if(await js('!!document.getElementById("accept")')){
      const proposal=await js('review.preference')
      assert(proposal,'Unexpected non-preference review')
      assert.equal(proposal.text,text)
      console.log('Review',proposal.label,proposal.scope)
      return proposal
    }
    const reply=await js('document.querySelector(".bubble:last-of-type p")?.textContent')
    console.log('Reply:',reply)
    assert(reply)
    return reply
  }
  async function learn(key,value,approve=true){
    const initial=store.inspect()
    const result=await say(value)
    assert.equal(typeof result,'object','No review for '+key)
    assert.deepEqual({...store.inspect(),unsent:initial.unsent},initial)
    if(value===replacement)assert.equal(result.previous,statements.timing)
    if(key==='timing'||!approve)await screen(mode)
    await click(approve?'accept':'decline')
    await ready()
    const after=store.inspect()
    if(!approve){assert.deepEqual(after,initial);return}
    const learned=prefs.current(after).find(p=>p.text===value)
    assert(learned)
    assert.equal(learned.key,key)
    assert.equal(learned.project,['pacing','timing'].includes(key)?null:before.active)
    assert.equal(after.versions,initial.versions+1)
    assert(after.protectedNow)
  }
  console.log('Fresh',mode,'| previous chat turns 0 | active preferences',prefs.forChat(before).length)
  if(mode==='work'||mode==='habits'){
    for(const key of (mode==='work'?['avoid','interests','direction']:['pacing','timing'])){
      if(!prefs.current(store.inspect()).some(p=>p.text===statements[key]))await learn(key,statements[key])
    }
  }else if(mode==='shift')await learn('timing',replacement)
  else if(mode==='reject')await learn('communication',refused,false)
  else if(mode==='retire'){
    await js('document.getElementById("options").open=true')
    await click('workingStyle');await has('backChat')
    const id=prefs.current(before).find(r=>r.key==='timing').id
    await click('retire-'+id);await ready()
    assert(!prefs.current(store.inspect()).some(r=>r.key==='timing'))
  }else{
    const question={
      baseline:opinion,advice:opinion,
      dip:'I’m shattered this morning. Just for today, could we leave creative work until late afternoon and keep it really short?',
      returning:'How should I split a normal working day between editing portraits and doing invoices?',
      excluded:'What have you learnt about how I prefer to work? Please keep it brief.',
      verify:'Have I told you a regular time of day for editing? If you don’t know, say so.'
    }[mode]
    assert(question)
    if(mode==='baseline')assert.equal(prefs.forChat(before).length,0)
    if(['advice','returning','excluded'].includes(mode))assert.equal(prefs.forChat(before).length,5)
    const reply=await say(question)
    assert.equal(typeof reply,'string')
    await screen(mode)
    assert.deepEqual(store.inspect(),before)
    if(mode==='returning')assert.match(reply,/evening/i)
    if(mode==='excluded')assert.doesNotMatch(reply,/rhym|couplet/i)
  }
  const after=store.inspect()
  for(const key of ['projects','active','events','steps','thoughts','journal','profile'])assert.deepEqual(after[key],before[key])
  const {s}=store.read()
  for(const id of Object.keys(s.versions))store.snapshot(s,id)
  console.log('PASS',mode,'| recovery',after.versions,'| preferences',prefs.forChat(after).map(p=>p.key).join(','))
  app.exit(0)
}).catch(e=>{console.error('CHECK:',e.message);app.exit(1)})
