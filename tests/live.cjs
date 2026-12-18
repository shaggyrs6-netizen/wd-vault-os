// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1'&&['create','return','offline','retry'].includes(mode))
const dir=app.getPath('home')+'/WD Vault OS Talk 04/Rowan example'
const root=dir+'/Memory'
fs.mkdirSync(dir,{recursive:true,mode:0o700})
app.setPath('userData',fs.mkdtempSync('/tmp/wd-window-'))
const store=new Store(root)
const first='I am Rowan. Call yourself Willow. My active project is called Orchard Letter. The entire draft is “The copper bell rang twice.” Next I want to describe the old pear tree. A separate idea called River Maps is parked for someday.'
const fragment='How many times did the bell ring?'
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
    await pause(2600)
  }
  const has=id=>wait('!!document.getElementById('+JSON.stringify(id)+')&&!document.querySelector("main").inert')
  if(mode==='create'){
    await has('begin')
    await screen('welcome')
    await click('begin');await has('brain');await click('brain');await has('message')
    await type(first)
    await wait('!dirty')
    assert.equal(store.inspect().unsent,first)
    await click('send')
    await has('build')
    assert(!fs.existsSync(root+'/Workspace'))
    await screen('review')
    if(await js('!!document.getElementById("people")'))await click('people');await click('keep');await click('build')
    await has('leave')
    assert.equal(fs.readFileSync(root+'/Workspace/First thought.md','utf8'),first)
    assert(!fs.readFileSync(root+'/Workspace/Focused List.md','utf8').includes('River Maps'))
    await type('Where did I leave off?')
    await wait('!dirty')
    await screen('interruption')
  }else{
    await has('leave')
    const saved=store.inspect()
    assert.equal(saved.capture,first)
    assert.equal(saved.versions,1)
    assert.equal(saved.projects.length,2)
    assert.equal(saved.projects.find(p=>p.id===saved.active).draft,'The copper bell rang twice.')
    const expected=mode==='return'?'Where did I leave off?':fragment
    if(mode==='offline')await type(fragment)
    await wait('!dirty')
    assert.equal(await js('document.querySelector("#message").value'),expected)
    assert.equal(store.inspect().unsent,expected)
    assert.equal(await js('!!document.querySelector("#expanded")'),false)
    await click('send')
    if(mode==='offline'){
      await wait('document.querySelector("#send")?.textContent.includes("Retry")')
      assert.match(await js("document.querySelector('footer').textContent"),/couldn’t reach Codex/)
      assert.equal(store.inspect().unsent,fragment)
      assert.equal(await js('document.querySelector("#message").value'),fragment)
    }else{
      await wait('document.querySelectorAll(".bubble").length===2&&!document.getElementById("message").value')
      const reply=await js('document.querySelector(".bubble:last-of-type p").textContent')
      assert.match(reply,mode==='return'?/pear tree/i:/twice|two|2/i)
      assert.equal(store.inspect().unsent,'')
    }
    await screen(mode)
  }
  const s=store.inspect()
  assert.equal(s.projects.length,2)
  assert.equal(s.projects.find(p=>p.id===s.active).draft,'The copper bell rang twice.')
  assert(s.projects.some(p=>p.parked&&p.title==='River Maps'))
  assert(s.protectedNow&&s.versions===1)
  console.log('PASS window',mode,'| exact draft | parked idea | one verified snapshot')
  app.exit(0)
}).catch(e=>{console.error(e.message);app.exit(1)})
