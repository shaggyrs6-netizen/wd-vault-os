// Guest-only scripted GUI acceptance. Uses separate fictional data, never the normal app root.
const {app}=require('electron')
const {open}=require('../app/main.cjs')
const {Store}=require('../app/memory.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
const mode=process.env.WD_MODE
const rough=['rough','roughreturn','date'].includes(mode)
assert(process.env.WD_DEV==='1'&&['dump','recall','narrow','rough','roughreturn','date'].includes(mode))
const dir=app.getPath('home')+'/WD Vault OS Talk 04/'+(rough?'Tess example':'Sam example')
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
    await pause(3800)
  }
  const has=id=>wait('!!document.getElementById('+JSON.stringify(id)+')&&!document.querySelector("main").inert')
  const {ledger}=require('../app/completion.cjs')
  const {current}=require('../app/intake.cjs')
  const first=rough?'tess here oh before i forget the spare keys are in the blue mug by the sink and i said i might help Noor with the stall but i never promised anything also the optician was tuesday no hang on it got moved to friday and i keep meaning to learn to mend socks no big projects at the minute':'Oh, I’m Sam. Nearly forgot, I promised Helen the harbour photos by Friday. I’ve been writing a book about growing up in Cornwall and I want to do the bit about the ferry next. Gran always kept a green ticket in her biscuit tin. I need to renew my driving licence too. Saw something about growing tomatoes indoors, I’d love to learn more. Maybe a photography business one day. Anyway, I promised Helen a call about the hall on Monday. I really should ring my brother. Dentist next Thursday, I think, must check. As for the podcast, I’ve decided to scrap it. And please ask me one question at a time.'
  const broad='What have I got going on at the moment?'
  const narrow='What did I promise Helen?'
  const expected=rough?['blue mug','sink','Noor','stall','friday','sock']:['Friday','Cornwall','ferry','green ticket','biscuit','licence','tomato','photography','Monday','brother','Thursday','podcast','one question']
  if(mode==='dump'||mode==='rough'){
    await has('begin')
    await click('begin');await has('brain');await click('brain');await has('message')
    await type(first);await wait('!dirty')
    await click('send')
    await wait("document.getElementById('build')||document.querySelector('footer').className==='warn'")
    await has('build')
    assert(!fs.existsSync(root+'/Workspace'))
    await screen('review')
    await js("document.querySelector('.sources').scrollTop=10000; document.getElementById('build').scrollIntoView()")
    await screen('bottom')
    await click('keep')
    if(await js('!!document.getElementById("people")'))await click('people')
    await click('build')
    await has('leave')
  }
  const s=store.inspect()
  assert.equal(s.capture,first)
  assert.equal(s.versions,1)
  assert(s.protectedNow)
  const rows=current(s)
  const saved=fs.readFileSync(root+'/Workspace/My memory.md','utf8')
  const overview=fs.readFileSync(root+'/Workspace/Focused List.md','utf8')
  assert.equal(fs.readFileSync(root+'/Workspace/First thought.md','utf8'),first)
  for(const row of rows){
    assert.equal(first.slice(row.start,row.end),row.quote)
    assert(saved.includes(row.quote))
  }
  console.log('Local categories:',rows.map(r=>r.kind).join(', '))
  console.log('Active:',s.projects.find(p=>p.id===s.active).title,'| Inbox gaps:',rows.filter(r=>r.kind==='Inbox').length)
  const promises=ledger(s)
  for(const p of promises)console.log(p.status,p.promise)
  assert.doesNotMatch(overview,/podcast|photography business/i)
  assert(expected.every(k=>saved.toLowerCase().includes(k.toLowerCase())))
  if(rough){
    assert.equal(promises.length,0)
    assert(!overview.includes('[[Projects/'))
    assert.doesNotMatch(saved,/Helen|Cornwall/)
  }else{
  assert.equal(promises.length,2)
  assert(promises.every(p=>p.status==='open'&&p.person==='Helen'))
  assert.match(promises[0].promise,/Friday/)
  assert.match(promises[1].promise,/Monday/)
  }
  console.log('PASS exact input, '+rows.length+' excerpts, verified promise count and one verified snapshot')
  if(mode!=='dump'&&mode!=='rough'){
    assert.equal(s.unsent,'')
    await has('recall')
    assert.equal(await js('turns.length'),0)
    await type(mode==='date'?'When is my optician appointment?':mode!=='narrow'?broad:narrow)
    await wait('!dirty')
    await click('recall');await has('withSources')
    const count=await js('document.querySelectorAll(".sources li").length')
    assert.equal(count,mode==='date'||mode==='narrow'?2:rows.length)
    console.log('Fresh chat. Excerpts previewed:',count)
    await screen('scope')
    await click('withSources')
    await wait('document.getElementById("evidence")&&!waiting')
    const reply=await js('document.querySelector(".bubble:last-of-type p").textContent')
    console.log('Reply:',reply)
    await screen('answer')
    if(mode==='date'){assert.match(reply,/friday/i);assert.doesNotMatch(reply,/Noor|sock|keys/i)}
    const terms=mode==='date'?['Friday']:mode!=='narrow'?expected:['Monday','Friday','hall','photo']
    console.log('Literal markers absent:',terms.filter(term=>!reply.toLowerCase().includes(term.toLowerCase())).join(', ')||'none')
    if(mode==='narrow')assert.doesNotMatch(reply,/Cornwall|tomato|brother|biscuit|dentist/i)
    assert.deepEqual(store.inspect(),s)
    console.log('PASS fresh answer, source references, no changed notes')
  }
  app.exit(0)
}).catch(e=>{console.error(e.message);app.exit(1)})
