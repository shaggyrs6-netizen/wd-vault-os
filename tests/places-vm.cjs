const {app}=require('electron'),fs=require('fs'),assert=require('assert/strict')
const phase=process.argv.at(-1)
assert(process.env.WD_HISTORY_LAB==='1'&&process.env.HOME==='/home/demo')
const home=process.env.HOME,dir=home+'/Demo',root=dir+'/Memory'
fs.mkdirSync(dir,{recursive:true})
const store=new (require('../app/memory.cjs').Store)(root)
const capture=[]
const send=async x=>{capture.push(x);return x.mode==='editorial'?{advice:'Start with the silver camera.'}:{intent:'chat',reply:'Plan a short trip.'}}
const sleep=n=>new Promise(r=>setTimeout(r,n))
app.whenReady().then(async()=>{
 if(phase==='start'){
  store.run('begin',{approved:true})
  store.run('progress',{rev:0,input:{step:2,title:'Paper stars',cue:'Fold a star',draft:'Fold',person:'Chris',assistant:'Willow',style:'Short answers first'}})
  store.run('build',{rev:1,approved:true,layout:3,wired:true})
  fs.writeFileSync(dir+'/connection','approved')
 }
 assert(!fs.existsSync(home+'/Earlier'))

 const win=await require('../app/main.cjs').open(root,false,send)
 const js=s=>win.webContents.executeJavaScript(s)
 const wait=async c=>{for(let i=0;i<150;i++){if(await js(c))return;await sleep(30)}throw Error(c+' '+await js('document.body.innerText.slice(-480)'))}
 const click=async id=>{await wait('!!el("'+id+'")');await js('el("'+id+'").click()')}
 const set=(id,s)=>js('el("'+id+'").value='+JSON.stringify(s))
 const has=t=>wait('el("panelBody").innerText.includes('+JSON.stringify(t)+')')
 const search=async q=>{await wait('!!el("placeQuery")');await set('placeQuery',q);await click('lookup')}
 await wait('!!el("message")')
 const library=async()=>{await click('library');await click('oldNotes')}
 await library()
 if(phase==='start'){
  await click('addPlace');await click('choosePlace')
  await wait('!!el("allowPlaces")')
  assert.equal(await js('document.querySelectorAll("#panelBody input:checked").length'),0)
  assert.equal(await js('Array.from(document.querySelectorAll("#panelBody label")).filter(l=>/Earlier\\/(Photography|Writing) ·/.test(l.textContent)).map(l=>l.querySelector("input").click()).length'),2)
  await click('allowPlaces');await has('Photography')
  await click('closePanel');await sleep(60)
  await set('message','What did I write about a photo walk?')
  await click('send');await has('silver camera')
  assert(!(await js('el("panelBody").textContent.includes("Secret")')))
  assert.equal(capture.length,0)
  console.log('PASS relevant chat, excluded files, no disclosure')
  const id=await js('Array.from(document.querySelectorAll("#panelBody section")).findIndex(e=>e.innerText.includes("silver camera"))')
  await click('sharePlace'+id);await click('backPlace');assert.equal(capture.length,0)
  await click('sharePlace'+id);await click('confirmPlace');await has('Writing feedback')
  assert.deepEqual(capture,[{mode:'editorial',quote:'A photo walk at the lighthouse with a silver camera.'}])
  await click('closePanel');await sleep(70);await library()
  await search('orchard story');await has('July');await has('June')
  await click('managePlaces')
  await search('silver camera');await has('silver camera')
  await click('pickUp0');await wait('!!el("confirmPlace")')
  await js('document.querySelector("[name=historyTitle]").value="Photo walks";document.querySelector("[name=historyCue]").value="Choose a Saturday"')
  await click('confirmPlace');await wait('document.body.innerText.includes("Choose a Saturday")')
  assert(store.inspect().protectedNow)
  console.log('PASS one approved passage, competing drafts, new project')
 }else{
  assert.equal(store.inspect().projects.length,2)
  await search('silver camera');await has('silver camera')
  await click('pickUp0');await wait('!!el("confirmPlace")')
  await js('document.querySelector("[name=historyTitle]").value="Again";document.querySelector("[name=historyCue]").value="Duplicate"')
  await click('confirmPlace');await has('Already saved')
  await click('closePanel');await sleep(70);await library()
  await search('silver camera');await has('silver camera')

  await click('pickUp0');await has('Could not verify')

  await click('placesAgain');await click('pause0');await has('Paused')
  await click('forget0');await has('Disconnected');await click('forget0');await wait('!el("forget0")')
  assert.equal(store.inspect().projects.length,2)
  assert.equal(store.inspect().profile.style,'Short answers first')
  assert.equal(capture.length,0)
  await click('closePanel');await sleep(80);await set('message','Can you suggest something fun for the weekend?');await click('send')
  await wait('document.body.innerText.includes("Plan a short trip.")')
  assert.equal(capture.length,1)
  assert(!/silver camera|Summer.md|lighthouse|Secret photo/.test(JSON.stringify(capture)))
  console.log('PASS later connected request contains no historical quote or path')
  console.log('PASS fresh process, duplicate prevention, stale source, pause, revocation, saved project retained')
 }
 app.exit(0)
}).catch(e=>{console.error(e);app.exit(1)})
