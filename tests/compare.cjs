// Fresh fictional workspaces, one launch per question. No prior chat is supplied.
const {app}=require('electron'),{open}=require('../app/main.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const {Store}=require('../app/memory.cjs'),prefs=require('../app/preferences.cjs'),talk=require('../app/talk.cjs')
const mode=process.env.WD_MODE
assert(process.env.WD_DEV==='1'&&/^[snc][1-4]$/.test(mode))
const key=mode[0],i=Number(mode[1])-1
const questions=[
 'A hotel has offered me a well-paid weekend wedding on the same day as a tentative local maker portrait. What would you do?',
 'The potter is happy to be photographed but hates posing. How do I handle that?',
 'I have a free afternoon and no bookings next month. What should I work on?',
 'I am overwhelmed today. Give me just one short action, no examples or explanations. How do I get this portfolio moving?'
]
const [person,style,words]={
 s:['Sam','One question at a time',{
 avoid:'I really dislike shooting weddings. The pressure takes the fun out of photography for me.',
 interests:'I love photographing older people because the stories they tell matter as much to me as the pictures.',
 direction:'I want photography to cover my costs and stay enjoyable. I have no ambition to build a big company.',
 pacing:'I work best when you give me just one manageable action at a time. Long lists overwhelm me.',
 communication:require('../app/patterns.cjs').words}],
 n:['Nina','Show me the detail',{
 interests:'I enjoy weddings and fast-paced commercial assignments.',
 direction:'I want to grow a profitable photography studio with repeat commercial clients.',
 approach:'I like to weigh financial upside, risks and opportunity cost.',
 pacing:'I like comparing two or three options before settling on one.',
 communication:'I prefer direct criticism and a reasoned recommendation with trade-offs. Skip sample wording.'}],
 c:['','One question at a time',{}]
}[key]
const base=app.getPath('home')+'/WD Comparison 06 '+key
const root=base+'/Memory'
const project={title:'Photography business',cue:'Start my photography portfolio with three portraits of local makers.',draft:''}
const store=new Store(root)
if(!fs.existsSync(root)){
 store.run('begin',{approved:true})
 store.run('progress',{rev:0,input:{...project,step:2,person,style,assistant:'Willow'}})
 store.run('build',{approved:true,rev:1})
 for(const [k,text] of Object.entries(words)){
  const state=store.inspect()
  const {event}=prefs.offer(state,text,{key:k,scope:'general'})
  store.run('conversation',{rev:state.rev,approved:true,input:event})
 }
}
if(store.read().s.unsent===undefined)store.run('protect',{rev:store.inspect().rev,text:'',expected:''})
const initial=store.inspect()
assert(initial.protectedNow&&!initial.unsent&&initial.profile.person===person&&initial.profile.style===style)
assert.deepEqual(prefs.forChat(initial).map(p=>p.words),Object.values(words))
for(const id of Object.keys(store.read().s.versions))store.snapshot(store.read().s,id)
const fingerprint=()=>crypto.createHash('sha256').update(fs.readFileSync(store.state)).digest('hex')
const before=fingerprint()
let seen=0
const packet=talk.packet
talk.packet=(...args)=>{
 const ctx=packet(...args)
 if(key==='c')ctx.profile={assistant:'Willow'}
 assert.deepEqual(ctx,{mode:'talk',message:questions[i],profile:key==='c'?{assistant:'Willow'}:{person,assistant:'Willow',style},evidence:[],recent:[],active:{title:project.title,cue:project.cue},preferences:prefs.forChat(initial)})
 seen++
 return ctx
}
app.setPath('userData',fs.mkdtempSync('/tmp/wd-pair-'))
app.whenReady().then(async()=>{
 const win=await open(root,true)
 const js=s=>win.webContents.executeJavaScript(s)
 const wait=async condition=>{
  for(let n=0;n<700;n++){
   if(await js(condition))return
   await new Promise(r=>setTimeout(r,150))
  }
  throw Error('Timeout')
 }
 await wait('!busy&&!!document.getElementById("message")')
 assert.equal(await js('turns.length'),0)
 await js('(()=>{const m=document.getElementById("message");m.value='+JSON.stringify(questions[i])+';m.dispatchEvent(new Event("input",{bubbles:true}))})()')
 await wait('!dirty')
 await js('document.getElementById("send").click()')
 await wait('!waiting&&!busy')
 const reply=await js('document.querySelector(".bubble:last-of-type p")?.textContent')
 if(!reply)throw Error(await js('document.querySelector("footer").innerText'))
 assert.equal(seen,1)
 assert.deepEqual(store.inspect(),initial)
 assert.equal(before,fingerprint())
 const result={mode,question:questions[i],reply,hash:before}
 const path=base+'/'+mode+'-'+Date.now()
 fs.writeFileSync(path+'.json',JSON.stringify(result),{flag:'wx'})
 fs.writeFileSync(path+'.png',(await win.capturePage()).toPNG(),{flag:'wx'})
 console.log('RESULT',mode,reply.replace(/\s+/g,' '))
 console.log('PASS',mode,'fresh, matched input, unchanged',before.slice(0,10))
 app.exit(0)
}).catch(e=>{console.error('CHECK',e.message);app.exit(1)})
