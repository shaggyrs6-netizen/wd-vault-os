// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1')
const dir=app.getPath('home')+'/WD Discovery 08/Sam example'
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
  const question="What did Dad say about Grandad's camera?"
  if(before.unsent){assert.equal(before.unsent,question);await type("");await ready();before.unsent=""}
  const rows=require('../app/discover.cjs').search(before,question)
  assert.equal(rows.length,1)
  const {quote,kind}=rows[0]
  assert(!/EXCLUDED|OMIT/.test(quote))
  assert(!JSON.stringify(before).includes(quote))
  assert.equal(fs.existsSync('/auth'),mode==='hostednotes')
  await type(question);await ready();await click('discover');await has('excerpt-0')
  const body=await js('document.querySelector("main").innerText')
  assert(body.includes(quote)&&body.includes(kind)&&!body.includes('EXCLUDED'))
  console.log('Local',kind,quote)
  await screen(mode+'-local')
  if(mode==='localnotes'){
    await click('backChat');await ready();await type('');await ready()
  }else{
    await click('excerpt-0');await wait('!waiting&&!busy')
    const reply=await js('document.querySelector(".bubble:last-of-type p")?.textContent')
    console.log('Reply',reply,await js('document.querySelector("footer").innerText'))
    assert(reply&&reply.includes(quote))
    assert(await js('document.getElementById("evidence").innerText.includes('+JSON.stringify(kind)+')'))
    await screen(mode)
  }
  assert.deepEqual(store.inspect(),before)
  console.log('PASS',mode,'fresh, unchanged memory, versions',before.versions)
  app.exit(0)
}).catch(e=>{console.error('CHECK:',e.message);app.exit(1)})
