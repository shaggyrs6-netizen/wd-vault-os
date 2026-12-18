const {app}=require('electron'),fs=require('node:fs'),a=require('node:assert/strict')
const {open}=require('../app/main.cjs')
const base=fs.mkdtempSync('/tmp/welcome-')
const pause=n=>new Promise(r=>setTimeout(r,n))
app.setPath('userData',base)
app.on('window-all-closed',()=>{})
let win
const js=code=>win.webContents.executeJavaScript(code)
async function wait(expr){
 for(let i=0;i<120;i++){if(await js(expr))return;await pause(35)}
 throw Error(expr+' '+await js('document.body.innerText'))
}
async function start(root,id,send){
 if(win)win.destroy()
 win=await open(base+'/'+root,true,send||(()=>a.fail('Unexpected request')))
 await wait('!!el("'+id+'")&&!busy')
}
async function click(id,next){
 await js('el("'+id+'").click()')
 if(next)await wait('!!el("'+next+'")&&!busy&&!waiting')
}
const words='A small train.  \n\nMy own words.'
async function type(id){
 await js('(()=>{const e=el("'+id+'");e.value='+JSON.stringify(words)+';e.dispatchEvent(new Event("input",{bubbles:true}))})()')
}
app.whenReady().then(async()=>{
 process.env.WD_MODE='studio'
 await start('guided','begin')
 await click('begin','checkSetup')
 a.equal(await js('!!el("message")'),false)
 await click('chooseMyself','startConnection')
 await click('connectionBack','checkSetup')
 await click('writeNow','message')
 await start('guided','message')
 a.equal(await js('!!el("localReview")'),true)
 process.env.WD_SIGNIN_RESULT='cancelled'
 await start('cancelled','begin')
 await click('begin','retryConnection')
 a.ok(await js('!!el("writeNow")'))
 delete process.env.WD_SIGNIN_RESULT
 await click('writeNow','message')
 console.log('PASS declined discovery, offline restart and return from cancelled sign-in')
 await start('local','previewOnly')
 await click('previewOnly','scratch')
 await type('scratch')
 a.ok(!fs.existsSync(base+'/local'))
 await click('keepScratch','message')
 a.equal(await js('el("message").value'),words)
 a.equal(await js('el("connectNow").textContent'),'Sign in to ChatGPT')
 await start('local','localReview')
 a.equal(await js('el("message").value'),words)
 await click('localReview','build')
 a.ok(!fs.existsSync(base+'/local/Workspace'))
 await click('revise','message')
 a.equal(await js('el("message").value'),words)
 await click('localReview','build')
 await click('build','continueDraft')
 await start('local','continueDraft')
 a.equal(await js('selected.draft'),words)
 a.ok(await js('state.protectedNow && state.versions===1'))
 await click('continueDraft','edit')
 a.equal(await js('document.activeElement.value'),words)
 a.equal(await js('document.activeElement.selectionStart'),words.length)
 console.log('PASS unsaved preview, explicit protection, continuation, private resume, local review, first recovery and return')
 process.env.WD_MODE='example'
 const calls=[]
 const send=async c=>{calls.push(c);return {person:'',assistant:'Willow',style:'Short answers first',projects:[{title:'Railway',draft:words,cue:'Write more',parked:false}]}}
 await start('online','begin',send)
 await click('begin','send')
 await type('message')
 await wait('!dirty')
 await start('online','send',send)
 a.equal(calls.length,0)
 await click('send','build')
 a.deepEqual(calls,[{mode:'plan',message:words}])
 a.ok(!fs.existsSync(base+'/online/Workspace'))
 await click('build','leave')
 a.equal(await js('selected.draft'),words)
 console.log('PASS simulated connected restore, explicit send and approval before creation')
 app.exit()
}).catch(e=>{console.error(e);app.exit(1)})
