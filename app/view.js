'use strict'
const main=document.querySelector('main'),statusLine=document.querySelector('footer')
const esc=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const button=(id,label,primary=false)=>'<button id="'+id+'" class="'+(primary?'primary':'')+'">'+label+'</button>'
const field=(name,label,value='',max=64)=>'<label>'+label+'<input name="'+name+'" maxlength="'+max+'" value="'+esc(value)+'"></label>'
const styles=['One question at a time','Short answers first','Show me the detail']
const blank={person:'',assistant:'Willow',style:styles[0],title:'',draft:'',cue:'',step:0}
function profile(p){
  return field('person','What should we call you? (optional)',p.person)+field('assistant','Assistant name (optional)',p.assistant)+
    '<label>How do you like to work?<select name="style">'+styles.map(s=>'<option '+(p.style===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'
}
function writing(p,existing=false){
  return (existing?'':field('title','Project name',p.title,100))+
    (existing?field('cue','Next step',p.cue,360):'')+
    '<label>Your writing (optional)<textarea name="draft" rows="'+(existing?6:4)+'" maxlength="100000"></textarea></label>'+
    (existing?'':field('cue','Where would you like to pick up?',p.cue,360))
}
let writingReview
let editorial
let access={installed:false,online:true},state,restores=[],dirty=false,busy=false,selected,original
function tell(s,warn=false){
  statusLine.className=warn?'warn':''
  statusLine.textContent=s
}
window.onbeforeunload=e=>{if(dirty||busy||waiting){e.preventDefault();e.returnValue=false}}
let queue=Promise.resolve()
function protect(text){
  const snapshot=state
  queue=queue.then(async()=>{
    if(state!==snapshot)return false
    const res=await window.local.run('protect',{rev:snapshot.rev,text,expected:snapshot.unsent||''})
    if(res.error)throw Error()
    snapshot.unsent=text
    return true
  }).catch(()=>{tell('Could not protect this text. Keep this window open.',true);return false})
  return queue
}
window.local.onRetry(()=>{if(waiting)tell('Connection interrupted. Retrying… Your message is protected locally.',true)})
main.oninput=e=>{
  if(['expanded','people','keep'].includes(e.target.id))return
  dirty=true
  if(e.target.id==='message'){
    const field=e.target,text=field.value
    tell('Saving on this device…')
    protect(text).then(ok=>{
      if(ok&&field.isConnected&&field.value===text&&!waiting){
        dirty=false
        tell('Protected locally. Not sent.')
      }
    })
    return
  }
  tell('Unsaved changes')
}
function show(tag,title,body,actions='',item){
  document.getElementById('destinations').hidden=state?.phase!=='open'||!item&&!!review
  document.getElementById('connectionLabel').textContent=access.online?'ChatGPT connected':'Local only'
  main.innerHTML='<section><b>'+esc(tag)+'</b><h1 tabindex="-1">'+esc(title)+'</h1></section><article>'+body+
    '<nav>'+actions+'</nav></article>'
  const area=main.querySelector('textarea')
  original=item?.draft||''
  if(area)area.value=original
  dirty=false
  main.querySelector('h1').focus({preventScroll:true})
  window.scrollTo(0,0)
  tell('')
}
function sources(rows=[]){
  return '<ol class="sources">'+rows.map(r=>'<li><b>'+esc(r.kind)+(r.status?' · '+esc(r.status):'')+'</b><span>'+esc(r.quote)+'</span></li>').join('')+'</ol>'
}
function intake(p){
  if(!p.thoughts?.length)return ''
  const promises=p.thoughts.filter(r=>r.kind==='Promise')
  const uncertain=p.thoughts.filter(r=>r.kind==='Uncertain')
  const permission=p.thoughts.some(r=>r.person||r.kind==='People'||r.kind==='Promise')
  const list=promises.map(r=>'<li>'+esc(r.quote)+' '+button('amend-'+r.id,'Change this promise')+'</li>').join('')
  return (list?'<h2>What you promised</h2><ul class="promises">'+list+'</ul>':'')+
    (uncertain.length?'<h2>Still to check</h2><ul>'+uncertain.map(r=>'<li>'+esc(r.quote)+'</li>').join('')+'</ul>':'')+
    '<details><summary>Check everything I heard</summary>'+sources(p.thoughts)+'</details>'+
    (permission?'<label class="check"><input id="people" type="checkbox"> Keep these people and commitments locally. Nothing will be sent or scheduled.</label>':'')
}
function firstReview(p,locations){
  const projects=[p,...p.more]
  const later=projects.filter(q=>q.parked)
  const focus=projects.filter(q=>!q.parked).map(q=>'<div class="cue"><strong>'+esc(q.title)+'</strong>'+
    (q.draft?'<pre>'+esc(q.draft)+'</pre>':'')+'<p>'+esc(q.cue)+'</p></div>').join('')
  show('Willow · Your first notes','Have I got this right?',
    (p.inbox?'<p>We can choose a project later.</p>':'<p>I’d start here.</p>')+focus+
    (later.length?'<h2>Ideas for later</h2><ul>'+later.map(q=>'<li>'+esc(q.title)+(q.draft?'<pre>'+esc(q.draft)+'</pre>':'')+'</li>').join('')+'</ul>':'')+
    intake(p)+'<details><summary>Original words and revisions</summary><pre>'+esc(p.source)+'</pre></details>'+
    '<label class="check"><input id="keep" type="checkbox"> Also keep my original message together in one local note</label>'+
    '<p class="policy">I’ll create linked notes and a recovery copy on this computer. No reminders or messages.</p>'+locations,
    button('build','Create my notes',true)+button('revise','Change my words'))
}
function render(notes=false){
  const {phase,paths={}}=state
  const locations='<details><summary>Where are my files?</summary>'+[paths.progress,paths.workspace,paths.backup].map(p=>'<p>'+esc(p)+'</p>').join('')+'</details>'
  if(phase==='detached')return show('Local only','I found your Markdown files','<p>Open a read-only catalogue without connecting an assistant or restoring permissions?</p>',button('catalogue','Read local files',true))
  if(phase==='portable')return show('Local only · no permissions inherited','Your recovered notes',
    state.projects.map(p=>'<details><summary>'+esc(p.title)+(p.id===state.active?' · last project':'')+'</summary><pre>'+esc(p.body)+'</pre><pre>'+esc(p.draft)+'</pre></details>').join('')+
    Object.entries(state.records).map(([title,value])=>'<details><summary>'+esc(title)+'</summary><pre>'+esc(value)+'</pre></details>').join(''),button('inspect','Close catalogue'))
  if(phase==='start')return show('Hello, I’m Willow','A little less to remember.',
    '<p class="intro">Before we get started, I’d like to help you keep your train of thought.</p><p>If you get interrupted, I can keep your place so we can pick up where we left off.</p><p>May I save your setup progress and unfinished messages on this computer?</p><details><summary>Where will my progress go?</summary><p class="location">'+esc(paths.progress)+'</p></details><p class="policy">Your notes need separate approval. Nothing is sent during this step.</p>',
    button('begin','Yes, keep my place',true)+button('previewOnly','Try without saving'))
  if(phase==='pending'&&state.diverged?.length)return show('Save interrupted','A file changed during saving',
    state.diverged.map(d=>'<p>In your file</p><pre>'+esc(d.actual)+'</pre><p>WD proposal</p><pre>'+esc(d.proposed)+'</pre>').join('')+
    '<p>Keep your file in place and finish the other changes. The proposal stays in recovery. Review the file next to refresh the lists.</p>',
    button('keepExternal','Keep my file and continue',true)+button('inspect','Check again'))
  if(phase==='pending')return show('Interrupted save','Finish your last save?',
    '<p>WD found an unfinished '+(state.initial?'workspace creation':'update')+'. It will check for other changes before completing it. Close this window to leave it paused.</p>'+locations,button('finish','Finish save',true))
  if(phase==='setup'){
    const p=state.input||blank
    if(state.unsent||p.step===0&&p.source!==undefined)return conversation(true,state.unsent||p.source)
    if(p.step===0&&!state.input){
      if(!access.installed)return conversation(true)
      if(access.signin==='cancelled')return recoverConnection()
      if(access.online)return askName()
      if(access.signin==='signed')return offerConnection()
      return chooseConnection()
    }
    if(p.step===2&&p.source!==undefined&&!p.more)return show('On this computer','Keep this thought?',
      '<p>I’ll keep your exact words in My first thought. You can come back to them tomorrow.</p><pre>'+esc(p.draft)+'</pre>'+
      '<p class="policy">Your notes and a recovery copy will be saved on this drive. Nothing is sent.</p>'+locations,
      button('build','Keep my thought',true)+button('revise','Change my words'))
    if(p.step===2&&p.more)return firstReview(p,locations)
    if(p.step<2)return show('Step '+(p.step+1)+' of 3',p.step?'Your first project':'Make it yours',p.step?writing(p):profile(p),
      button('next',p.step?'Review':'Continue',true)+button('pause','Save here')+(p.step?button('back','Back'):''),p)
    return show('Step 3 of 3','Does this look right?',
      '<p>'+esc([p.person,p.assistant.trim()||'Willow',p.style].filter(Boolean).join(' · '))+'</p><strong>'+esc(p.title)+'</strong><pre>'+esc(p.draft)+'</pre><p>Next · '+esc(p.cue)+'</p><p>Create linked notes and local recovery copies in '+esc(paths.root)+'?</p>'+locations,
      button('build','Create my workspace',true)+button('back','Back'))
  }
  selected=state.projects.find(p=>p.id===state.active)
  if(state.external&&!notes){
    const {changes,blocked}=state.external
    return show('Local review','Your files changed',
      changes.map(r=>'<div class="bubble"><b>'+esc(r.title)+' · '+(r.field==='cue'?'Next step':'Draft')+'</b><p>Previous</p><pre>'+esc(r.from)+'</pre><p>In your file</p><pre>'+esc(r.to)+'</pre>'+(r.prose?'<p>Additional writing stays in your local note.</p>':'')+'</div>').join('')+
      blocked.map(r=>'<p>'+esc(r.title)+' needs review in your editor. Its changed file will stay untouched.</p>').join('')+
      '<p>Using the changes refreshes your local project views and recovery copy. Current steps can be used in chat.</p>',
      (changes.length?button('reconcile','Use file changes',true):'')+button('choose','Other projects')+button('inspect','Check again')+button('catalogue','Read local files'))
  }
  if(!notes&&state.protectedNow)return conversation(false,state.unsent)
  show('Pick up here',selected.title,writing(selected,true),
    button('chat','Talk to '+esc(state.profile.assistant||'Willow'),true)+button('edit','Save changes')+button('choose','Projects')+button('profile','How we work')+locations,selected)
  tell(state.protectedNow?'Latest local recovery copy verified.':'Recovery copy failed verification. Saving is blocked.',!state.protectedNow)
}
async function run(op,payload={},msg=''){
  if(busy)return
  busy=true
  main.inert=true
  try{
    const result=await window.local.run(op,{rev:state?.rev,...payload})
    if(result.error){
      main.inert=false
      if(!state)show('Local files','Unable to open safely','',button('inspect','Check again'))
      tell(result.error,true)
      statusLine.scrollIntoView({block:'nearest'})
      return
    }
    main.inert=false
    state=result.value
    welcome=result.welcome
    if(op==='build'&&state.phase==='open'&&access.online&&access.installed&&state.thoughts?.length){
      const name=state.profile.person
      turns=[[state.profile.assistant||'Willow',(name?'Thanks, '+name+'. ':'')+'We can take this one step at a time. What would you like help with first?']]
    }
    render(['edit','add','profile'].includes(op))
    if(op==='build'&&state.phase==='open'&&state.protectedNow)tell('Your notes are saved. I’ve checked the recovery copy. Open WD Willow from Apps to come back.')
    if(msg&&(state.phase!=='open'||state.protectedNow))tell(msg)
  }catch{tell('Could not verify the result. Reopen to check before retrying.',true)}
  finally{main.inert=false;busy=false}
}
function values(){
  const out=Object.fromEntries([...main.querySelectorAll('[name]')].map(el=>[el.name,el.value]))
  if(out.draft===original.replace(/\r\n?/g,'\n'))out.draft=original
  return out
}
main.onclick=e=>{
  const b=e.target.closest('button')
  if(!b||busy)return
  const id=b.id
  if(['choose','profile','cancel'].includes(id)&&dirty){
    tell('Save first or choose Discard changes to leave this screen.',true)
    if(!document.getElementById('discard'))main.querySelector('nav').insertAdjacentHTML('beforeend',button('discard','Discard changes'))
    return
  }
  if(id==='discard'||id==='cancel')return render(true)
  if(id==='inspect'){if(dirty)return tell('Finish your changes first.');turns=[];return run(id)}
  if(id==='begin'||id==='finish'||id==='build')return run(id,{approved:true,id:state.id})
  if(['next','back','pause'].includes(id)){
    const input={...(state.input||blank),...values()}
    input.step+=id==='next'?1:id==='back'?-1:0
    if(input.step===2&&(!input.title.trim()||!input.cue.trim()))return tell('Add a project name and a next step before review.',true)
    return run('progress',{input},id==='pause'?'Progress saved. You can close this window.':'')
  }
  const cancel=button('cancel','Back')
  if(id==='choose')return show('Your workspace','Projects','',state.projects.map(p=>button(p.id,esc(p.title)+(p.paused?' · Paused':p.parked?' · Parked':''))).join('')+button('new','Add project',true)+cancel)
  if(id==='profile')return show('Preferences','How we work',profile(state.profile),button('prefs','Save preferences',true)+cancel)
  if(id==='new')return show('New project','What’s on your mind?',writing(blank),button('add','Create project',true)+cancel,blank)
  if(['add','prefs','edit'].includes(id)){
    const input=values()
    if(id==='edit')input.id=selected.id
    return run(id==='prefs'?'profile':id,{input,approved:true},'Saved and verified locally.')
  }
  selected=state.projects.find(p=>p.id===id)
  if(selected)show('Save to resume here',selected.title,writing(selected,true),button('edit',selected.parked?'Make active and save':'Save and continue here',true)+cancel,selected)
}
window.local.run('access').then(async r=>{
  access=r.value
  // Only the trusted launcher's successful interactive return can opt in.
  // Normal launches, cancelled sign-ins and explicit disconnects stay unchanged.
  const returned=access.signin==='signed' && access.available && !access.online
  if(returned){
    tell('Checking your ChatGPT connection…')
    const checked=await window.local.run('connect',{enabled:true})
    if(checked.value)access=checked.value
  }
  await run('inspect')
  if(returned && access.online && el('message'))tell('ChatGPT connected. No notes sent.')
  if(access.signin==='cancelled'&&el('message'))tell('Sign-in didn’t finish. Your words are still here. Try again or keep writing locally.',true)
  if(access.signin==='signed'&&!access.online)tell('Signed in, but the connection check failed. Keep writing locally or retry in Settings. No notes sent.')
})

const normalClick=main.onclick
let waiting=false,turns=[],review,localMatch,welcome
function returnCard(w,text){
 const open=w.promises.length
 const progress=w.progress
 const short=t=>esc(t.length>180?t.slice(0,177)+'…':t)
 const promiseText=r=>esc(r.promise)+(r.correction?'<br>Correction · '+esc(r.correction):'')
 const statement=progress&&/^I (?:finished|completed|edited|recorded|wrote|drafted|revised) /i.test(progress.text)
 const recap=progress?(statement?progress.label+' you '+progress.text.slice(2):progress.label+' you reported “'+progress.text+'”'):''
 const buttons=text?button('resumeMessage','Finish my message',true):
   (selected.draft&&!w.firstThought?button('continueDraft','Carry on writing',true):button('resumeMessage','Carry on',true))
 return '<div id="welcome"><h2>'+esc(w.greeting)+'</h2>'+
   (text?'<p>You left a message unfinished. It’s below, just as you left it. Nothing has been sent.</p>':
    (recap?'<p>'+short(recap)+'</p>':'')+
    (w.context?'<div class="cue"><b>Where you left off · your words</b><p>'+short(w.context)+'</p></div>':'')+
    (w.cue?'<div class="cue"><b>'+(w.relative||w.firstThought?'Next step as originally written':'Your next step')+'</b><br>'+esc(w.cue)+'</div>':''))+
   (!text&&open?'<div class="cue" id="openPromise"><b>Still on your list · your words</b><p>'+promiseText(w.promises[0])+'</p>'+
     (open>1?'<p>And '+(open-1)+' more below.</p>':'')+'</div>':'')+
   '<div class="resumeActions">'+buttons+(!text?button('freshTopic','Something else'):'')+'</div>'+
   ((open||w.decision||selected.draft||text)?'<details id="lastWork"><summary>'+(w.firstThought?'Review my writing':'Where we left off')+(open?' · '+open+' open promise'+(open===1?'':'s'):'')+'</summary>'+
    (text?'<p>'+short(w.cue)+'</p>':'')+
    (w.decision?'<b>Your decision</b><p>'+short(w.decision.text)+'</p>':'')+
    (selected.draft?'<b>Your writing</b><p>'+(w.firstThought?esc(selected.draft):short(selected.draft))+'</p>'+(w.firstThought&&!text?button('continueDraft','Carry on writing'):''):'')+
    (open?'<b>Still open · original wording</b><ul>'+w.promises.map(r=>'<li>'+promiseText(r)+'</li>').join('')+'</ul>':'')+'</details>':'')+'</div>'
}
function chooseConnection(){
 tell('')
 show('Getting started','May I check this computer?',
   '<p class="intro">I can check whether the tools that came with Willow are ready and whether you’ve already signed in here.</p>'+
   '<p>I won’t search your documents, other apps or chats. This check stays on your computer.</p>',
   button('checkSetup','Yes, check for me',true)+button('chooseMyself','Choose myself')+
   button('writeNow','Write without AI')+'<details><summary>Other options</summary>'+button('manual','Set up a project myself')+'</details>')
}
function offerConnection(checked=false){
 tell('')
 const ready=access.available
 show('AI connection',checked?'I recommend ChatGPT':'Connect to ChatGPT',
   '<p class="intro">'+(ready?'Your Willow sign-in is here. I can check the connection without sending your notes.':'This version works with an eligible ChatGPT account. The connection software is already included.')+'</p>'+
   (!ready?'<p>After sign-in I’ll check the connection without sending notes. Close the sign-in window to stay offline.</p>':'')+
   '<p>When you send a message, OpenAI receives your words and relevant context. Your plan limits and any charges apply. Disconnect in Settings.</p>'+
   '<details><summary>I use another assistant</summary><p>Claude isn’t connected in this build. You can write privately without signing in.</p></details>',
   button('startConnection',ready?'Connect to ChatGPT':'Sign in and connect to ChatGPT',true)+button('writeNow','Write without AI')+button('connectionBack','Back'))
}
function recoverConnection(repair=false){
 tell('')
 show('Back with Willow',repair?'The connection tools need attention':'Let’s try that again',
   '<p class="intro">Your place is safe. You can keep writing here without a connection.</p>'+
   '<p>'+(repair?'Open the installer and choose Manage installation, then Update or repair Willow.':'Sign-in or the connection check didn’t finish. Check your internet connection, then try again.')+'</p>'+
   '<details><summary>Help me get connected</summary><p>Use your usual ChatGPT account in the sign-in window. If the page won’t load, close it to come back here. No notes are shared during sign-in.</p></details>',
   button('retryConnection','Try again',true)+button('writeNow','Write without AI')+button('later','Come back later'))
}
function askName(){
 tell('')
 show('Connected · ChatGPT','What would you like me to call you?',
   '<p>I’m Willow. I can help organise your thoughts and pick things up again when you return. We’ll get to know each other as we go.</p>'+
   '<label>Your name or nickname (optional)<input id="firstName" maxlength="64" autocomplete="off"></label>'+
   '<p class="policy">Continue to save this name locally. You can change it later. It can be used in future AI conversations.</p>',
   button('useName','Continue',true)+button('skipName','Skip for now'))
 el('firstName').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing)el('useName').click()})
}
async function connectFirst(){
 if(!access.available)return signInChoice()
 busy=true;main.inert=true;tell('Checking your connection…')
 try{
  const r=await window.local.run('connect',{enabled:true})
  if(r.error)return recoverConnection()
  access=r.value
  askName()
 }catch{recoverConnection()}finally{busy=false;main.inert=false;main.querySelector('h1')?.focus()}
}
function conversation(plan,text=''){
  const memory=!access.installed&&state.thoughts?.length?button('recall','My memory'):''
  const name=plan?'Willow':state.profile.assistant||'Willow'
  const last=state.steps?.at(-1)
  const canUndo=last?.automatic&&last.project===state.active&&last.text===selected?.cue
  const prefs=plan?'':'<details id="options"><summary>Memory settings · '+(state.maintenance?'Project updates on':state.allowSteps?'Next steps on':'Review before saving')+'</summary>'+
    (selected?.inbox?'':'<p>Let Willow save clear progress, decisions and next steps for this project and refresh the Focused List. For example, “I finished the station scene.” You can undo the latest update. Switching projects turns this off. Promises and writing still need review.</p>'+
    button('maintain',state.maintenance?'Stop project updates':'Allow project updates'))+
    '<p>Automatic recall · Send can look for matching lines in ordinary Markdown at the top level and under Knowledge, Writing and Projects, including new notes. Excludes Private folders. Up to four matching lines and the prior question for follow-ups may go to OpenAI. Turn off here.</p>'+
    button('autoRecall',state.autoRecall?'Turn off automatic recall':'Allow automatic recall')+
    '<p>Optional local reviews · When you reopen or save, catch up completed periods from recorded work, including earlier activity. No scheduled service or external messages.</p>'+
    button('day',state.routines?.day?'Stop daily notes':'Allow daily notes')+
    button('week',state.routines?.week?'Stop weekly reviews':'Allow weekly reviews')+
    '<p>When on, Willow can save a clear next step for this project in your words. You can undo it. Commitments still need approval. Switching focus turns this off.</p>'+
    '<p>Optional · Notice requests for examples. Keep only the format, project and random session ID locally for up to five sessions with a request. Switching off clears the tally. You choose whether to change replies.</p>'+
    button('noticeStyle',state.pattern?.on?'Stop noticing and clear tally':'Notice requests for examples')+
    button('versions','Recover a step or draft')+button('inspect','Check files for changes')+
    button('workingStyle','Working preferences')+button('permission',state.allowSteps?'Turn off automatic steps':'Allow automatic steps')+
    '<p>For multiple changes, review the related records first.</p>'+button('updateMemory','Review several changes')+'</details>'
  if(plan){
    const action=access.online?button('send','Organise my thoughts',true):
      button('connectNow',access.available?'Connect to ChatGPT':'Sign in to ChatGPT',true)
    const policy=access.online?'Organise my thoughts sends this text to OpenAI. You’ll review it before creating notes.':
      'ChatGPT can help organise this. Your plan limits apply. Sign-in opens separately and sends no notes.'
    const name=state.input?.person
    show('Willow · First steps',name?'What’s on your mind, '+name+'?':'What’s on your mind?',
      '<p>Start anywhere. Tell me about a project, a promise or something you don’t want to forget. You can stop halfway.</p>'+
      '<label>One sentence is enough.<textarea id="message" rows="4" maxlength="16000" placeholder="I want to remember…"></textarea></label>'+
      '<p class="policy">'+policy+'</p><p class="policy">Review locally keeps your words on this computer.</p>',
      action+button('localReview','Review locally')+
      '<details><summary>More options</summary>'+button('checkpoint','Save for later')+button('manual','Set up a project myself')+'</details>')
    el('message').value=text
    if(text)tell('Restored on this computer. Nothing sent.')
    return
  }
  const first=selected.title==='My first thought'&&selected.cue==='Continue writing your first thought.'
  const returning=welcome&&!turns.length
  const cue=returning?returnCard(welcome,text):first?'<div class="cue"><b>Where you left off</b><p>'+esc(selected.draft.slice(0,180))+(selected.draft.length>180?'…':'')+'</p>'+button('continueDraft','Carry on writing',true)+'</div>':
    '<p class="cue"><b>Pick up here</b><br>'+esc(selected.cue)+'</p>'
  const info=!access.online?'Local mode. Ask about promises, quote a draft or review progress. Nothing goes online.':(state.autoRecall?'Automatic recall on. Matching lines and a previous question may go to OpenAI. ':'Find in notes searches your workspace. Old folders use separate permissions. ')+'Send shares your message, preferences and relevant notes, with promises and draft quotations checked locally first. Current focus and recent exchanges may also be included.'
  show('WD chat · '+name,selected.title,
    cue+
    (!returning&&state.pattern?.ready&&!text&&!turns.length?'<div class="bubble"><p>You’ve asked for examples in '+state.pattern.count+' chats across different projects. Shall I start practical advice with a short worked example across all projects?</p>'+button('usePattern','Yes, start with an example')+button('skipPattern','No thanks · stop noticing')+'</div>':'')+
    '<div id="turns" role="log" aria-label="Conversation" aria-live="polite"></div><label>'+'Message '+esc(name)+
    '<textarea id="message" rows="3" maxlength="16000"></textarea></label><p class="policy">'+info+(access.online?' OpenAI processes the request.':'')+'</p>'+prefs,
    button('send','Send',true)+(button('discover','Find in notes')+memory+(first?'':button('leave','My notes'))+(state.canUndoMaintenance?button('undoMaintenance','Undo project update'):'')+(canUndo?button('undoStep','Undo next step'):'')))
  document.getElementById('message').value=text
  if(!plan){
    displayTurns()
    const list=document.getElementById('turns')
    list.scrollTop=list.scrollHeight
  }
  if(text)tell('Restored local text. Check it before sending.')
  else if(!plan)tell('Local notes and recovery copy verified.')
}
function displayTurns(){
  document.getElementById('turns').innerHTML=turns.map(([who,text])=>'<div class="bubble"><b>'+esc(who)+'</b><p>'+esc(text)+'</p></div>').join('')
}
main.onclick=async e=>{
  const id=e.target.closest('button')?.id
  if(waiting){
    if(id==='stop'){
      await window.local.run('stop')
      tell('Stopped. No notes changed.')
    }
    return
  }
  if(busy)return
  if(id==='checkSetup'||id==='retryConnection'){
    busy=true;main.inert=true
    try{
      const r=await window.local.run('checkSetup',{approved:true})
      if(!r.value?.ready)return recoverConnection(true)
      access.available=r.value.available
      offerConnection(true)
    }catch{recoverConnection(true)}finally{busy=false;main.inert=false;main.querySelector('h1')?.focus()}
    return
  }
  if(id==='chooseMyself')return offerConnection()
  if(id==='connectionBack')return chooseConnection()
  if(id==='startConnection')return connectFirst()
  if(id==='writeNow'){tell('');return run('progress',{input:{...blank,source:''}})}
  if(id==='useName'||id==='skipName'){
    const person=id==='skipName'?'':el('firstName').value.trim()
    return run('progress',{input:{...blank,person,source:''}})
  }
  if(id==='resumeMessage'||id==='freshTopic'){
    const area=el('message')
    if(id==='freshTopic'){
      welcome=null
      el('welcome').remove()
      area.placeholder='What would you like to work on?'
    }
    area.focus()
    area.setSelectionRange(area.value.length,area.value.length)
    return
  }
  if(id==='continueDraft'){
    welcome=null
    if(dirty)return tell('Wait for your message to be protected first.',true)
    render(true)
    const draft=main.querySelector('textarea[name=draft]')
    draft.focus()
    draft.setSelectionRange(draft.value.length,draft.value.length)
    return
  }
  if(id?.startsWith('amend-')){
    const target=state.input.thoughts.find(r=>r.id===Number(id.slice(6))&&r.kind==='Promise')
    if(!target)return
    panel('What should I change?', '<p>'+esc(target.quote)+'</p><label>Give me the new day or rewrite this promise<input id="replacement" maxlength="420"></label>'+
      '<p class="policy">I’ll keep the earlier wording as history. This change stays on your computer.</p>'+
      button('applyAmendment','Update my review',true)+'<p id="amendStatus" role="status"></p>')
    el('replacement').focus()
    el('applyAmendment').onclick=async()=>{
      if(busy)return
      busy=true
      try{
        const r=await window.local.run('amendPromise',{rev:state.rev,id:target.id,words:el('replacement').value})
        if(r.error){el('amendStatus').textContent='I couldn’t match that safely. Try a single weekday or a full promise with the same name.';return}
        el('prefsPanel').close()
        state=r.value
        render()
        tell('Review updated. Nothing sent or scheduled.')
      }finally{busy=false}
    }
    return
  }
  if(id==='previewOnly'){
    show('Private preview','What’s on your mind?',
      '<label>Try writing a thought.<textarea id="scratch" rows="5" maxlength="16000"></textarea></label><p>Nothing here will be saved or sent. Closing this window loses these words.</p>',
      button('keepScratch','Allow local progress and continue',true)+button('backWelcome','Back'))
    el('scratch').focus()
    return
  }
  if(id==='backWelcome'){
    if(el('scratch').value)return tell('Clear the preview first or choose to keep your place.',true)
    return render()
  }
  if(id==='keepScratch'){
    const text=el('scratch').value
    busy=true;main.inert=true
    try{
      const result=await window.local.run('begin',{approved:true})
      if(result.error)return tell(result.error,true)
      state=result.value
      conversation(true,text)
      dirty=!!text
      if(text){
        if(await protect(text)){dirty=false;tell('Protected locally. Nothing sent.')}
        else tell('Keep this window open. Your words could not be saved.',true)
      }
    }finally{busy=false;main.inert=false}
    return
  }
  if(id==='localReview'){
    const area=el('message'),text=area.value
    if(!text.trim()){area.focus();return tell('Write a thought first.',true)}
    area.readOnly=true
    waiting=true
    try{if(!await protect(text))return}finally{waiting=false;area.readOnly=false}
    return run('progress',{input:{...blank,person:state.input?.person||'',step:2,title:'My first thought',draft:text,source:text,cue:'Continue writing your first thought.'}})
  }
  if(id==='editorial'||id==='keepLocal'){
    const token=editorial
    editorial=null
    document.getElementById('lineChoice')?.remove()
    const area=document.getElementById('message')
    if(id==='keepLocal'||!token){area.focus();return tell('Kept on this device.')}
    waiting=true
    try{
      tell('Asking about this line only…')
      const response=await window.local.run('feedback',{approved:true,token})
      if(response.error)return tell(response.error,true)
      turns.push([state.profile.assistant||'Willow',response.reply])
      displayTurns()
      const feed=document.getElementById('turns')
      feed.scrollTop=feed.scrollHeight
      tell('Feedback received. No notes changed.')
    }finally{waiting=false;area.focus()}
    return
  }
  if(id==='day'||id==='week'){
    if(dirty||state.unsent)return tell('Finish your message first.')
    const enabled=!state.routines?.[id]
    return run('routine',{approved:true,unit:id,enabled},enabled?'Local catch-up enabled.':'Future reviews stopped. Earlier notes kept.')
  }
  if(id==='later')return window.local.run('cancelSetup')
  if(id==='connectNow'){
    if(!access.available)return signInChoice()
    busy=true;main.inert=true;tell('Checking your ChatGPT connection…')
    try{
      const r=await window.local.run('connect',{enabled:true})
      if(r.error)return tell(r.error,true)
      access=r.value
      conversation(true,el('message').value)
      tell('Connected. Review your words before sending. Nothing sent yet.')
    }finally{busy=false;main.inert=false}
    return
  }
  if(id==='keepExternal')return run('finish',{id:state.id,approved:true,diverged:state.diverged})
  if(id==='catalogue')return run('catalogue',{approved:true})
  if(id==='reconcile'){
    turns=[]
    return run('reconcile',{approved:true,token:state.external.token},'Local changes verified.')
  }
  if(id==='versions'){
    if(dirty||state.unsent)return tell('Finish your message first.')
    const r=await window.local.run('versions',{rev:state.rev})
    if(r.error)return tell(r.error,true)
    restores=r.value
    return show('Local recovery','Previous versions',restores.map((item,i)=>'<p>'+button('viewVersion-'+i,esc((item.field==='cue'?'Next step':'Draft')+' · '+new Date(item.time).toLocaleString()))+'</p>').join('')||'<p>No earlier changes yet.</p>',button('backChat','Cancel'))
  }
  if(id?.startsWith('viewVersion-')){
    const i=Number(id.split('-')[1]),item=restores[i]
    return show('Preview · local recovery','Restore only this '+(item.field==='cue'?'step':'draft')+'?',
      '<p>Current</p><pre>'+esc(item.from)+'</pre><p>Earlier</p><pre>'+esc(item.to)+'</pre><p>Your current version will stay in recovery.</p>',
      button('applyVersion-'+i,'Restore this version',true)+button('backChat','Cancel'))
  }
  if(id?.startsWith('applyVersion-')){
    turns=[]
    return run('restoreField',{...restores[Number(id.split('-')[1])],approved:true},'Restored and verified.')
  }
  if(id==='autoRecall'){
    if(dirty||document.getElementById('message').value)return tell('Finish your message first.')
    turns=[]
    return run('recallPermission',{enabled:!state.autoRecall,approved:true},state.autoRecall?'Automatic recall off.':'Automatic recall on. Ask a question as usual.')
  }
  if(['noticeStyle','usePattern','skipPattern'].includes(id)){
    if(dirty||document.getElementById('message').value)return tell('Finish your message first.')
    if(id==='usePattern')return run(id,{approved:true},'Example first saved. Tally cleared. Change this in Working preferences.')
    const enabled=id==='noticeStyle'&&!state.pattern?.on
    return run('patternPermission',{enabled,approved:true},enabled?'Noticing example requests locally.':'Noticing off. Tally cleared.')
  }
  if(id==='workingStyle'){
    if(dirty||waiting)return tell('Wait for your message to save first.')
    const r=await window.local.run('listPreferences',{rev:state.rev})
    if(r.error)return tell(r.error,true)
    show('Local settings','Working preferences',
      '<p>These are the words you agreed Willow can use in chat. Stopping a preference keeps the local history and recovery copies.</p>'+
      (r.value.map(p=>'<div class="bubble"><b>'+esc(p.label)+' · '+esc(p.scope)+'</b><p>'+esc(p.text)+'</p>'+button('retire-'+esc(p.id),'Stop using')+'</div>').join('')||'<p>No additional preferences yet.</p>'),button('backChat','Back to chat',true))
    return
  }
  if(id?.startsWith('retire-')){
    turns=[]
    return run('retire',{approved:true,id:id.slice(7)},'Preference switched off. Local history retained.')
  }
  if(id?.startsWith('pick-')){
    const result=await window.local.run('selectPromise',{key:id.slice(5),rev:state.rev})
    if(!result.preview)return tell('Please check your notes and ask again.',true)
    return previewUpdate(result,result.message)
  }
  if(id==='leaveAsIs'&&review){
    await window.local.run('declineUpdate')
    if(!await protect(''))return
    review=null
    dirty=false
    conversation(false)
    document.getElementById('message').focus()
    return tell('No changes made.')
  }
  if(id==='decline'||id==='accept'){
    if(!review)return
    busy=true
    const {token,message}=review
    try{
      if(id==='decline'){
        await window.local.run('declineUpdate')
        const pref=review.preference
        review=null
        if(pref){
          if(!await protect(''))return
          turns=[...turns,[state.profile.person||'You',message],[state.profile.assistant||'Willow',pref.reply]].slice(-12)
          conversation(false)
          return tell('No preference saved. Local notes unchanged.')
        }
        turns=[]
        conversation(false,message)
        dirty=!!message
        return tell('No notes changed. Your message is still here.')
      }
      const result=await window.local.run('approveUpdate',{approved:true,people:!!document.getElementById('people')?.checked,followup:document.getElementById('followup')?.value,token,rev:state.rev})
      if(result.error){
        tell(result.error+' Reopen to check your notes.',true)
        return
      }
      const pref=review.preference,localWork=review.everyday,action=review.action,mixed=review.mixed
      state=result.value
      if(!state?.protectedNow||state.receipt?.id!==token||state.receipt.outcome!=='verified')return tell('I couldn’t verify that save. Check the last version.',true)
      const summary=review.summary
      if(state.active!==review.project)turns=[]
      turns.push([state.profile.person||'You',message])
      if(review.reply)turns.push([state.profile.assistant||'Willow',review.reply])
      review=null
      if(pref){
        turns=[...turns,[state.profile.assistant||'Willow',pref.reply]].slice(-12)
        conversation(false)
        return tell(state.protectedNow?(pref.exception?'Occasion saved. Your usual preferences are unchanged.':'Preference saved. Review it in Memory settings.'):'Check the recovery copy.',!state.protectedNow)
      }
      selected=state.projects.find(p=>p.id===state.active)
      turns=[...turns,['WD Vault OS',summary|| (mixed?'Saved together in '+selected.title+'.':action==='park'?'Idea parked. Your current project stays the same.':localWork?'Saved in '+selected.title+'. Nothing sent or scheduled.' :'Saved locally. Nothing sent or scheduled.')]]
      if(state.remaining?.length)turns.at(-1)[1]+='\nStill open · '+state.remaining.join(' · ')
      if(state.followup)turns.push([state.profile.assistant||'Willow',state.followup])
      turns=turns.slice(-12)
      dirty=false
      conversation(false)
      document.getElementById('message')?.focus()
      tell(state.protectedNow?'Notes and recovery copy verified.':'Check the recovery copy.',!state.protectedNow)
    }finally{busy=false}
    return
  }
  if(id==='maintain'||id==='undoMaintenance'){
    if(dirty||el('message')?.value)return tell('Finish your message first.')
    if(id==='maintain')return run('maintenancePermission',{approved:true,enabled:!state.maintenance,project:state.active},state.maintenance?'Automatic project updates off.':'Automatic updates on for this project.')
    return run('undoMaintenance',{approved:true},'Project update withdrawn. History retained.')
  }
  if(id==='permission'||id==='undoStep'){
    const area=document.getElementById('message')
    if(area.value!==state.unsent&&!await protect(area.value))return
    if(id==='permission')return run('stepPermission',{enabled:!state.allowSteps,approved:true},state.allowSteps?'Automatic next steps off.':'Automatic next steps on for this project.')
    return run('undoStep',{approved:true},'Previous next step restored. History retained.')
  }
  if(id==='updateMemory'){
    const area=document.getElementById('message'),message=area.value
    if(!message.trim())return tell('Tell Willow what has changed first.',true)
    if(!await protect(message))return
    const r=await window.local.run('changeScope',{rev:state.rev,message})
    if(r.error)return tell('Check the current notes or try a shorter update.',true)
    if(!area.isConnected||area.value!==message||waiting)return
    const records=[...r.value.records,...r.value.projects.map(p=>({kind:'Project',quote:p.title,status:p.status}))]
    show('Your memory · preview','What’s changed?',
      '<p>'+esc(message)+'</p><details><summary>Check '+records.length+' related records</summary>'+sources(records)+'</details>'+
      '<p class="policy">Willow will send this message and the listed details to OpenAI. You’ll review the proposed changes before saving.</p>',
      button('propose','Review with Willow',true)+button('backChat','Back to chat'))
    return
  }
  if(id==='propose')conversation(false,state.unsent)
  if(id==='recall'){
    const message=document.getElementById('message').value
    if(!await protect(message))return
    const reply=await window.local.run('recall',{rev:state.rev,message})
    if(reply.error)return tell(reply.error,true)
    if(!document.getElementById('message')||message!==document.getElementById('message').value||waiting)return
    const rows=reply.value
    const prompt=message.trim()||'Give me an overview of everything I told you, including what is undecided.'
    show('My memory · local','Your original words',
      '<p>'+esc(prompt)+'</p>'+(rows.length?sources(rows)+'<p class="policy">Ask Willow sends this question, your preferences and the excerpts shown to OpenAI. No other drafts or chat history.</p>':'<p>No matching words. Try a name, a topic, or leave the question blank for everything.</p>'),
      (rows.length?button('withSources','Ask Willow',true):'')+button('backChat','Back to chat'))
    return
  }
  if(id==='chooseWriting'){
    const query=writingReview.query
    busy=true;main.inert=true
    tell('Choose files in the file window. Nothing will be sent.')
    let result
    try{result=await window.local.run('chooseWriting',{approved:true,rev:state.rev,query})}
    finally{busy=false;main.inert=false}
    if(result.error)return tell(result.error,true)
    if(!result.count)return tell('No files selected.')
    writingReview={query,token:result.token}
    show('Only on this device','Is this the piece?',
      (result.matches.map((r,i)=>'<div class="bubble"><strong>'+esc(r.title)+'</strong><p>'+esc(r.name)+' · line '+r.line+'</p><blockquote>'+esc(r.quote)+'</blockquote>'+
       (r.linked?'Already linked here':button('linkWriting-'+i,'Link a copy to '+esc(selected.title),true))+'</div>').join('')||'<p>No close match. Try another detail or file.</p>')+
      '<p class="policy">Linking keeps a snapshot of the whole selected article in your notes and recovery copy. Your original and your draft stay untouched.</p>',
      button('chooseWriting','Choose other files')+button('backChat','Back to chat'))
    return
  }
  if(id?.startsWith('linkWriting-')){
    busy=true;main.inert=true
    let result
    try{result=await window.local.run('linkWriting',{rev:state.rev,approved:true,token:writingReview.token,index:Number(id.split('-')[1])})}
    finally{busy=false;main.inert=false}
    if(result.error)return tell(result.error,true)
    state=result.value
    selected=state.projects.find(p=>p.id===state.active)
    turns.push([state.profile.assistant||'Willow','Linked “'+selected.articles.at(-1).title+'” to '+selected.title+'. You can find it in My memory.'])
    conversation(false,state.unsent)
    tell('Link and recovery copy verified. Nothing sent.')
    return
  }
  if(id==='discover'){
    const area=document.getElementById('message'),message=area.value
    if(!message.trim())return tell('Type a question with two details to look for.')
    if(!await protect(message)||!area.isConnected||area.value!==message||waiting)return
    busy=true;main.inert=true
    let found
    try{found=await window.local.run('ask',{mode:'discover',rev:state.rev,message,approved:true})}
    finally{busy=false;main.inert=false}
    if(!found?.matches)return tell('Could not check these files. No question sent.',true)
    writingReview={query:message}
    localMatch={message,token:found.token}
    show('On this device · nothing sent','Your notes',
      '<p>'+esc(message)+'</p>'+
      (found.matches.map((row,i)=>sources([row])+button('excerpt-'+i,'Ask Willow about this line',true)).join('')||
      '<p>No match in ordinary top-level Markdown. Try two words from the same line.</p>')+
      '<p class="policy">Ask Willow shares only this question and the chosen line with OpenAI. The filename stays here.</p>',
      button('chooseWriting','Choose older writing')+button('backChat','Back to chat'))
    return
  }
  const excerpt=id?.startsWith('excerpt-')?{token:localMatch?.token,line:Number(id.slice(8))}:null
  if(excerpt)conversation(false,localMatch.message)
  if(id==='backChat')return conversation(false,state.unsent)
  if(id==='withSources')conversation(false,state.unsent.trim()?state.unsent:'Give me an overview of everything I told you, including what is undecided.')
  if(id==='chat'&&!dirty)return conversation(false,state.unsent)
  if(id==='chat'&&dirty)return tell('Save your changes first.',true)
  if(id==='revise')return conversation(true,state.input.source)
  if(id==='leave'||id==='manual'){
    if(id==='manual'&&el('message')?.value){
      const text=el('message').value
      await queue
      return run('progress',{input:{...blank,step:1,draft:text}})
    }
    if(dirty&&document.getElementById('message').value.trim()){
      if(!document.getElementById('drop'))main.querySelector('nav').insertAdjacentHTML('beforeend',button('drop','Discard unsent text'))
      return tell('Switching routes discards this text. Keep writing here or choose Discard.',true)
    }
  }
  if(id==='leave'&&dirty===false&&state.phase==='open')return render(true)
  if(id==='drop'||id==='manual'||id==='leave'){
    if(id==='drop'&&!await protect(''))return
    if(state.phase==='setup')return run('progress',{input:blank})
    return render(true)
  }
  if(id==='checkpoint'){
    if(await protect(el('message').value))tell('Saved locally. You can close this window.')
    return
  }
  if(id==='build'&&state.input?.thoughts){
    if(el('people')&&!el('people').checked){el('people').focus();return tell('Allow these people details or change your words first.',true)}
    turns=[]
    return run('build',{approved:true,keepSource:!!document.getElementById('keep')?.checked,allowPeople:!!document.getElementById('people')?.checked})
  }
  if(!excerpt&&id!=='send'&&id!=='withSources'&&id!=='propose'){
    if(['edit','prefs','add','build'].includes(id))turns=[]
    return normalClick(e)
  }
  const area=document.getElementById('message'),message=area.value
  if(!message.trim())return tell('Type something first.',true)
  const plan=state.phase==='setup'
  const expanded=false
  const policy=main.querySelector('.policy').textContent
  if(excerpt)main.querySelector('.policy').textContent='Using only your question and chosen line.'
  if(id==='propose')main.querySelector('.policy').textContent='Reviewing your message with the listed records.'
  if(id==='withSources')main.querySelector('.policy').textContent='Using only the question, preferences and reviewed excerpts for this request.'
  waiting=true
  area.readOnly=true
  const nav=main.querySelector('nav'),actions=nav.innerHTML
  nav.innerHTML=button('stop','Stop')
  tell(access.online?'Preparing your message…':'Checking locally…')
  if(!await protect(message)){waiting=false;area.readOnly=false;nav.innerHTML=actions;return}
  tell('Checking your message… Your text is protected locally.')
  let result
  try{
    const continueToken=placesOnce;placesOnce=null
    result=await window.local.run('ask',{continueToken,...excerpt,mode:excerpt?'excerpt':plan?'plan':'chat',rev:state.rev,approved:true,message,expanded,natural:!plan&&id==='send',changes:id==='propose',recall:id==='withSources'})
  }finally{waiting=false;area.readOnly=false;nav.innerHTML=actions}
  main.querySelector('.policy').textContent=policy
  if(result?.places){tell('Local search only. Nothing sent.');return placeResults(result.places,message)}
  if(!result||result.error){
    if(excerpt)return tell((result?.error||'No reply.')+' Use Find in notes to review again.',true)
    document.getElementById('send').textContent=id==='propose'?'Send as chat':id==='withSources'?'Send without excerpts':'Try again'
    return tell((result?.error||'No reply.')+' Your text is protected locally.',true)
  }
  if(!plan&&welcome){
    welcome=null
    el('welcome')?.remove()
  }
  if(result.observed)state=result.observed
  if(result.question){
    document.getElementById('turns').textContent=result.question
    area.focus()
    return tell(result.local?'Edit your message and try again.':id==='propose'?'Clarify your message, then choose Update memory.':'Add your answer to your text and try again.')
  }
  if(plan)return run('progress',{input:state.input?.person?{...result.proposal,person:state.input.person}:result.proposal},'Review saved locally. No workspace created yet.')
  if(result.preview)return previewUpdate(result,message)
  if(result.choices){
    show('Nothing saved',result.reply,'<p>Choose one to review. Both stay open until you confirm.</p>',
      result.choices.map(c=>button('pick-'+c.key,esc(c.text))).join('')+button('decline','Neither · back to chat'))
    review={message}
    return
  }
  turns=[...turns,[state.profile.person||'You',message],[state.profile.assistant||'Willow',result.reply]].slice(-12)
  if(result.value){
    state=result.value
    selected=state.projects.find(p=>p.id===state.active)
    conversation(false)
    document.getElementById('message').focus({preventScroll:true})
    tell(state.protectedNow?(result.maintained?'Project and recovery copy verified.':'Next step saved locally. Recovery copy verified.'):'Check the recovery copy.',!state.protectedNow)
    return
  }
  displayTurns()
  if(result.sources?.length)document.getElementById('turns').insertAdjacentHTML('beforeend','<details id="evidence"><summary>'+ (excerpt||result.found&&result.sources.length===1?'Source · '+esc(result.sources[0].kind):result.sources.length===1?'Check source':'Check '+result.sources.length+' sources')+'</summary>'+sources(result.sources)+'</details>')
  const feed=document.getElementById('turns')
  feed.scrollTop=feed.scrollHeight
  if(result.writing){
    writingReview={query:message}
    feed.insertAdjacentHTML('beforeend','<p>Choose up to 20 Markdown or text files. Up to 256 KiB each, 2 MiB total. Local search only.</p>'+button('chooseWriting','Choose older writing'))
  }
  editorial=result.editorial
  if(editorial&&access.online)feed.insertAdjacentHTML('beforeend','<div id="lineChoice"><p>For opening-line feedback, send just the quoted line to OpenAI once?</p>'+button('editorial','Use just this line once')+button('keepLocal','Keep it local')+'</div>')
  if(editorial&&!access.online)feed.insertAdjacentHTML('beforeend','<p>Editorial feedback needs a connection. This line stayed local.</p>')
  area.readOnly=true
  waiting=true
  let cleared
  try{cleared=await protect('')}finally{area.readOnly=false;waiting=false}
  if(!cleared)return
  area.value=''
  document.getElementById('send').textContent='Send'
  dirty=false
  tell(result.observed?'Reply received. Local tally updated. No preference changed.':result.local?'Checked locally. No notes changed.':'Reply received. No notes changed.')
  area.focus({preventScroll:true})
  // At narrow widths the conversation grows with the page. In a wide
  // window it scrolls independently. Reveal the answer in either layout.
  feed.querySelector('.bubble:last-of-type')?.scrollIntoView({block:'nearest',behavior:'instant'})
}

function previewUpdate(result,message){

    const p=result.preview
    review={token:result.token,message,project:state.active,reply:result.reply,mixed:p.mixed,everyday:p.everyday,action:p.changes?.[0]?.action}
    if(p.preference){
      review.preference=p
      if(p.exception){
        show(p.label+' · '+p.scope,'Remember this occasion?',
          '<div class="bubble"><b>Willow</b><p>'+esc(p.reply)+'</p></div><p>Keep these words locally?</p><blockquote>'+esc(p.text)+'</blockquote>'+
          '<p class="policy">In future chats about “'+esc(p.topic)+'” in this project, these words can go to OpenAI. Your usual preferences stay the same. No booking or promise is made.</p>',
          button('accept','Remember this occasion',true)+button('decline','Just this chat'))
        return
      }
      show(p.label+' · '+p.scope,p.previous?'Change this preference?':'Use this in future chats?',
        '<div class="bubble"><b>Your words</b><p>'+esc(p.text)+'</p></div>'+
        (p.previous?'<p>Replaces</p><div class="bubble"><p>'+esc(p.previous)+'</p></div>':'')+
        '<p class="policy">Keep this locally and include it in relevant chats with OpenAI. You can stop using it in Memory settings.</p>',
        button('accept',p.previous?'Replace preference':'Remember this',true)+button('decline','Just this chat'))
      return
    }
    if(p.changes){
      if(p.integrated)review.summary='Saved locally.\n'+p.changes.map(c=>({progress:'Progress reported',finish:'Reported complete',reopen:'Reopened',decision:'Decision',step:'Next step'}[c.action])+' · '+(c.number?c.previous:c.text)).join('\n')
      const labels={decision:'Decision',progress:'Progress reported',observation:'Project note',park:'Park idea',start:'Start project',switch:'Return to project',source:'Source · no website opened',seed:'Writing seed',draft:'Append to draft',lesson:'Keep a lesson',promise:'Record a promise',handover:'Handover',step:'Next step',finish:'Mark complete',reopen:'Reopen',pause:'Pause',resume:'Resume',activate:'Start project',note:'Remember',idea:'Keep as an idea',replace:'Correct',task:'New task',uncertain:'Unconfirmed'}
      show(p.mixed?'One update · '+p.changes[0].project:'Review changes','Does this look right?',(p.integrated&&result.reply?'<div class="bubble"><b>'+esc(state.profile.assistant||'Willow')+'</b><p>'+esc(result.reply)+'</p></div>':'')+p.changes.map(c=>
        '<div class="bubble"><b>'+esc(labels[c.action])+'</b><p>'+esc(c.text)+'</p>'+
        (c.previous?'<small>Earlier · '+esc(c.previous)+'</small>':'')+(c.project&&!p.mixed?'<small>'+esc(c.project)+'</small>':'')+'</div>').join('')+
        (p.people?'<label class="check"><input type="checkbox" id="people"> Allow the person and promise shown here in local memory.</label>':'')+
        (p.integrated&&p.changes.length===1?'<details><summary>Confirm and ask for a line from my draft</summary><label>Optional local reply, for example “Yes, that one. What was the line about the sea?”<input maxlength="499" id="followup"></label></details>':'')+
        '<p class="policy">Keep these words and the change history locally. No messages or calendar updates.</p>',
        button('accept',p.mixed&&p.changes.length>1?'Save together':'Save changes',true)+button('decline',p.integrated?'Change':'Go back')+(p.integrated?button('leaveAsIs','Leave as is'):''))
      dirty=true
      return
    }
    const line=(label,v)=>v?'<p><strong>'+label+'</strong><br>'+esc(v)+'</p>':''
    show('Review changes','Does this look right?',
      line('Focus',p.focus)+line('Next step',p.cue)+line('Pause and keep the draft',p.pause)+
      (p.reopen?line('Reopen · '+esc(p.person),p.original)+line('Correction',p.reason)+
        line('Original timing only','No revised deadline recorded.')+line('Separate promise · '+esc(p.person),p.promise):
      p.completed?line('Mark complete · '+esc(p.person),p.original)+line('What happened',p.evidence)+
        line('Feedback',p.feedback)+line('Change',p.change)+line('Suggestion only',p.suggestion)+line('Priority',p.reason):
      line('Your decision',p.reason)+line(p.person?'Contact · '+esc(p.person):'Conversation',p.contact||p.person)+
      line('Your promise',p.promise)+line('Timing as written',p.when))+
      '<p class="policy">Update the local notes and history. No messages, reminders or calendar changes.</p>',
      button('accept','Save changes',true)+button('decline','Go back'))
    dirty=true
    return
  }

// Tools above the conversation never discard a draft or a pending review.
const el=id=>document.getElementById(id)
let level=Number(localStorage.getItem('zoom'))||100
function zoom(n){
 level=Math.max(90,Math.min(200,n))
 localStorage.setItem('zoom',String(level))
 el('resetSize').textContent=level+'%'
 el('resetSize').setAttribute('aria-label','Reset text size. Currently '+level+'%')
 window.local.run('zoom',{level})
}
function appearance(key,enabled){
 document.body.classList.toggle(key,enabled)
 const label=key==='contrast'?'High contrast':'Reduce motion'
 el(key).setAttribute('aria-label',label)
 el(key).textContent=label+(enabled?' · On':' · Off')
 el(key).setAttribute('aria-pressed',String(enabled))
 localStorage.setItem(key,String(enabled))
}
for(const key of ['contrast','calm']){
 appearance(key,localStorage.getItem(key)==='true')
 el(key).onclick=()=>appearance(key,!document.body.classList.contains(key))
}
zoom(level)
el('display').onclick=()=>{
 el('displayPanel').hidden=!el('displayPanel').hidden
 el('display').setAttribute('aria-expanded',String(!el('displayPanel').hidden))
 if(!el('displayPanel').hidden)el('smaller').focus()
}
el('smaller').onclick=()=>zoom(level-10)
el('larger').onclick=()=>zoom(level+10)
el('resetSize').onclick=()=>zoom(100)
window.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!el('prefsPanel').open&&!el('displayPanel').hidden){
  el('displayPanel').hidden=true
  el('display').setAttribute('aria-expanded','false')
  el('display').focus()
 }
 if((e.ctrlKey||e.metaKey)&&['+','=','-','0'].includes(e.key)){
  e.preventDefault();zoom(e.key==='0'?100:level+(e.key==='-'?-10:10))
 }
})
function panel(title,html){
 el('panelBody').innerHTML='<h2 id="panelTitle" tabindex="-1">'+esc(title)+'</h2>'+html
 if(!el('prefsPanel').open)el('prefsPanel').showModal()
 el('panelTitle').focus()
}
el('closePanel').onclick=()=>el('prefsPanel').close()
el('homeChat').onclick=()=>{
 if(busy||waiting||dirty||review||state.external)return tell('Finish this step before returning to chat.')
 if(state.phase==='open')render()
}
let exploring=false
function memoryEdit(fn){
 if(dirty||review||waiting||!el('message'))return tell('Finish your current edit first.')
 el('prefsPanel').close()
 fn()
}
el('library').onclick=()=>{
 if(busy||waiting||state?.phase!=='open'||state.external)return
 const open=openCommitments(state)
 const who=state.profile.person
 const current=state.projects.find(p=>p.id===state.active)
 const topics=state.projects.filter(p=>p!==current)
 const labels={lesson:'Lessons',seed:'Writing ideas',source:'Sources',handover:'Handovers'}
 const learning=Object.entries(labels).map(([kind,title])=>{
   const items=(state.work||[]).filter(r=>r.kind===kind)
   return items.length?'<details><summary>'+title+' · '+items.length+'</summary>'+items.slice(-10).reverse().map(r=>'<p>'+esc(r.day+' · '+r.text)+'</p>').join('')+'</details>':''
 }).join('')
 panel('My memory',
   '<section class="places"><h3>Other places I can look</h3><p>Find earlier work without moving your notes.</p>'+button('oldNotes','Explore old notes')+'</section>'+
   (state.localFindings||[]).map(r=>'<details><summary>Saved copy · '+esc(r.label)+'</summary><p>Local snapshot · original availability not checked</p><pre>'+esc(r.quote)+'</pre></details>').join('')+
   '<section class="memoryHero"><b>Where I left off</b><h3>'+esc(current.title)+'</h3><p>'+esc(current.cue)+'</p></section>'+
   (open?'<h3>Still on your list</h3>'+open+button('correctPromise','Tell Willow about a change'):'')+
   '<details><summary>About me'+(who?' · '+esc(who):'')+'</summary><p>'+esc(who||'No name chosen')+' · '+esc(state.profile.assistant||'Willow')+'</p><p>Current response style · '+esc(state.profile.style)+'</p>'+
   button('changeProfile','Edit names and style')+(el('workingStyle')?button('reviewStyle','Review learned preferences'):'')+'</details>'+
   '<details><summary>Projects and writing</summary>'+[current,...topics].map(p=>'<details><summary>'+esc(p.title)+(p.id===state.active?' · Current':p.parked?' · Parked':p.paused?' · Paused':'')+'</summary><p>'+esc(p.cue)+'</p><pre>'+esc(p.draft)+'</pre></details>').join('')+
   button('currentNotes','Edit my draft or next step')+button('otherNotes','Manage projects')+'</details>'+
   (state.capture?'<details><summary>Original message</summary><pre>'+esc(state.capture)+'</pre></details>':'')+
   (state.thoughts?.length?'<details><summary>Saved words</summary>'+sources(state.thoughts)+'</details>':'')+
   (current.articles||[]).map(a=>'<details><summary>'+esc(a.title)+' · linked writing</summary><p>'+esc(a.name)+'</p><pre>'+esc(a.body)+'</pre></details>').join('')+
   learning+
   (state.work?.length?'<details><summary>Recent work</summary>'+state.work.slice(-6).reverse().map(w=>'<p>'+esc(w.day+' · '+w.title+' · '+w.text)+'</p>').join('')+'</details>':'')+
   (el('options')?button('historyOptions','Daily and weekly notes'):'')+
   (state.wired?button('exploreNotes','Explore in Obsidian',true):'')+
   '<details><summary>Storage and recovery</summary><p>'+state.versions+' local recovery '+(state.versions===1?'version':'versions')+'</p><p class="location">'+esc(state.paths.workspace)+'</p></details>')
 el('oldNotes').onclick=()=>placesHome()
 el('changeProfile').onclick=()=>memoryEdit(()=>show('Preferences','How we work',profile(state.profile),button('prefs','Save preferences',true)+button('chat','Back to chat')))
 el('currentNotes').onclick=()=>memoryEdit(()=>render(true))
 el('otherNotes').onclick=()=>memoryEdit(()=>show('Your workspace','Projects','',state.projects.map(p=>button(p.id,esc(p.title))).join('')+button('new','Add project',true)+button('chat','Back to chat')))
 if(el('correctPromise'))el('correctPromise').onclick=()=>memoryEdit(()=>{
   el('message').placeholder='Tell me what changed, or which promise you’ve kept.'
   el('message').focus()
 })
 if(el('reviewStyle'))el('reviewStyle').onclick=()=>memoryEdit(()=>el('workingStyle').click())
 if(el('historyOptions'))el('historyOptions').onclick=()=>memoryEdit(()=>{
   el('options').open=true;el('day').focus()
 })
 if(el('exploreNotes'))el('exploreNotes').onclick=exploreNotes
}
function exploreNotes(){
 const current=state.projects.find(p=>p.id===state.active)
 panel('Explore your notes',
  '<section class="memoryHero"><b>Home · Preview</b><h3>'+esc(current.title)+'</h3><p>'+esc(current.cue)+'</p></section>'+
  '<p>Obsidian shows the same local notes. Home brings you back to your work. Focused List shows priorities. Graph shows how your notes connect.</p>'+
  '<p id="readerHint">Willow works without Obsidian. May I check whether it’s installed?</p>'+
  '<div id="exploreAction">'+button('checkReader','Check for Obsidian',true)+button('notNow','Maybe later')+'</div><p id="readerStatus" role="status"></p>')
 el('notNow').onclick=()=>el('prefsPanel').close()
 el('checkReader').onclick=()=>readerAction('check')
}
async function readerAction(action){
 if(exploring)return
 const target=el('exploreAction'),status=el('readerStatus')
 exploring=true;target.inert=true
 status.textContent=action==='open'?'Close Obsidian to return here.':'Checking…'
 try{
   if(action==='open'&&el('prepareLook')?.checked){
     const styled=await window.local.run('theme',{approved:true})
     if(styled.error){status.textContent=styled.error;return}
   }
   const r=await window.local.run('obsidian',{action,approved:true,rev:state.rev})
   if(r.value==='returned'){
     if(target.isConnected)el('prefsPanel').close()
     if(!dirty&&!waiting&&!busy&&!review&&el('message'))await run('inspect')
     return
   }
   if(!target.isConnected)return
   if(r.value==='ready'){
     status.textContent=''
     el('readerHint').textContent='Edit your draft or your project’s next step here. Willow will ask you to review changes when you return. Use Willow for changes to generated summaries.'
     target.innerHTML='<p>Obsidian is installed. I’ll open just these notes in a separate offline window. Close it to return here.</p>'+
      (r.configured?'<p>Your existing Obsidian settings will stay as they are.</p>':'<label class="check"><input type="checkbox" id="prepareLook"> Add the WD colours, Home, Focused List and Graph tabs</label>')+
      button('launchReader','Open my notes',true)
     el('launchReader').onclick=()=>readerAction('open')
   }else if(r.value==='missing'){
     status.textContent=''
     target.innerHTML='<p>Obsidian isn’t installed. Installing it from the system repositories needs internet access and administrator approval. You can decline and keep using Willow.</p>'+button('installReader','Review installation',true)
     el('installReader').onclick=()=>readerAction('install')
   }else status.textContent=r.error||(r.value==='cancelled'?'Installation cancelled. You can continue with Willow.':'I couldn’t open Obsidian. Check your installation in Omarchy and try again. Your notes are still here.')
 }finally{target.inert=false;exploring=false;target.querySelector('button')?.focus()}
}
function openCommitments(s){
 const items=[]
 for(const [i,e] of (s.events||[]).entries()){
  if(e.promise)items[i+1]=e.promise
  if(e.completed)items[e.completed]=null
  if(e.reopen)items[e.reopen]=s.events[e.reopen-1].promise+' · Correction · '+e.reason
 }
 return items.filter(Boolean).map(x=>'<p>'+esc(x)+'</p>').join('')
}
async function signInChoice(){
 const area=el('message')
 if((!area&&!el('startConnection'))||busy||waiting||review)return
 if(el('prefsPanel').open)el('prefsPanel').close()
 busy=true
 if(area)area.readOnly=true
 try{
   if(area&&!await protect(area.value))return
   dirty=false
   tell('Opening private sign-in… Close that window to return to Willow.')
   const r=await window.local.run('signin',{approved:true})
   if(r.error){if(!area)recoverConnection();else tell(r.error,true)}
 }finally{busy=false;if(area)area.readOnly=false}
}
el('settings').onclick=()=>{
 if(busy||waiting)return tell('Wait for the current operation to finish.')
 panel('Settings','<h3 id="connectionHeading">'+(access.online?'ChatGPT connected':'Local only')+'</h3>'+
  '<details><summary>AI connection and privacy</summary><p>OpenAI processes messages you send and relevant context. Plan limits apply. Disconnecting stops future requests. Your notes stay here.</p>'+
  (access.installed?(access.available?button('toggleAccess',access.online?'Disconnect ChatGPT':'Connect to ChatGPT',true):(el('message')?button('startLogin','Sign in and connect to ChatGPT',true):'<p>Open the writing screen to sign in.</p>')):'')+
  '<p id="connectStatus" role="status"></p></details>'+
  '<details><summary>Display and accessibility</summary><p>Adjust text size, contrast and motion. You can also use Aa at any time.</p>'+button('openDisplay','Adjust display')+'</details>'+
  (el('options')?button('openOptions','Memory permissions and recovery'):'')+
  (state?.phase==='open'&&!state.external?'<details><summary>About me and Willow</summary><p>Change your names and how you like to work.</p>'+button('openProfile','Edit preferences')+'</details>':'')+
  (state?.wired?'<details><summary>Explore your notes in Obsidian</summary><p>Obsidian is an optional app for browsing your notes and seeing how they connect. You can keep using Willow without it.</p><p>Before opening your notes there for the first time, you can add a Home page layout, colours and graph settings. This won’t install Obsidian or replace existing settings.</p>'+button('exploreSettings','Explore my notes')+button('theme','Prepare the WD appearance')+'<p id="styleStatus" role="status"></p><details><summary>Where are my notes?</summary><p class="location">'+esc(state.paths.workspace)+'</p></details></details>':'')+
  '<details><summary>Help and getting back</summary><p>Close a sign-in window to return to Willow. Reopen WD Willow from Apps after a break. You can keep writing without an internet connection.</p></details>'+
  (state?.paths?'<details><summary>Local files</summary><p class="location">'+esc(state.paths.root)+'</p><p>Local recovery copies share this drive. A drive failure can affect both.</p></details>':''))
 el('openDisplay').onclick=()=>{
   el('prefsPanel').close()
   if(el('displayPanel').hidden)el('display').click()
   else el('smaller').focus()
 }
 if(el('openProfile'))el('openProfile').onclick=()=>{
   if(dirty||review||!el('message'))return el('panelTitle').textContent='Return to chat after finishing this step.'
   el('prefsPanel').close()
   show('Preferences','How we work',profile(state.profile),button('prefs','Save preferences',true)+button('chat','Back to chat'))
 }
 if(el('startLogin'))el('startLogin').onclick=signInChoice
 if(el('exploreSettings'))el('exploreSettings').onclick=exploreNotes
 if(el('theme'))el('theme').onclick=async()=>{
   const reply=await window.local.run('theme',{approved:true})
   el('styleStatus').textContent=reply.error||'Home and graph are ready. You can keep using WD without opening Obsidian.'
 }
 if(el('openOptions'))el('openOptions').onclick=()=>{el('prefsPanel').close();el('options').open=true;el('options').querySelector('summary').focus()}
 if(el('toggleAccess'))el('toggleAccess').onclick=async e=>{
   const target=e.currentTarget
   target.disabled=true
   el('connectStatus').textContent='Checking…'
   const res=await window.local.run('connect',{enabled:!access.online})
   target.disabled=false
   if(el('prefsPanel').open)target.focus()
   if(res.error){el('connectStatus').textContent=res.error;return}
   access=res.value
   el('connectionHeading').textContent=access.online?'ChatGPT connected':'Local only'
   el('connectionLabel').textContent=access.online?'ChatGPT connected':'Local only'
   target.textContent=access.online?'Disconnect ChatGPT':'Connect to ChatGPT'
   el('connectStatus').textContent=access.online?'Connected. No notes sent.':'Disconnected. Your notes are still here.'
   if(el('message')&&!waiting&&!dirty)conversation(state.phase==='setup',el('message').value)
   else if(el('connectNow')&&!dirty)render()
 }
}

// Historical excerpts never enter the conversation transcript.
let placesOnce,placePage=0
const placeCall=(op,args={})=>window.local.run('places',{op,rev:state.rev,...args})
function placeScreen(title,body){
 const id=++placePage
 panel(title,'<div class="places">'+body+'<p role="status" id="placeStatus"></p></div>')
 el('closePanel').textContent='Back to Willow'
 return id
}
el('prefsPanel').addEventListener('close',()=>{
 if(el('placeStatus')){
   placePage++
   if(!placesOnce)placeCall('cancel')
   el('panelBody').replaceChildren()
 }
 el('closePanel').textContent='Done'
})
function bindPlace(id,fn){
 const e=el(id)
 if(!e)return
 e.onclick=async()=>{
   const page=placePage
   e.disabled=true
   el('placeStatus').textContent='Checking…'
   try{await fn()}catch{if(el('placeStatus'))el('placeStatus').textContent='Please check access and try again.'}
   finally{if(placePage===page)e.disabled=false}
 }
}
async function placeRequest(op,args,done){
 const page=placePage
 const r=await placeCall(op,args)
 if(page!==placePage)return
 if(r.error)return placeScreen('Let’s check that again','<p>'+esc(r.error)+'</p>'+button('placesAgain','My folders')),bindPlace('placesAgain',()=>placesHome())
 return done(r)
}
function placesHome(){
 placeScreen('Other places I can look','<p>Checking your choices…</p>')
 return placeRequest('status',{},showPlaces)
}
function showPlaces({places}){
 const live=places.some(p=>!p.paused)
 placeScreen('Other places I can look',
   (live?'<label>What do you remember?<input id="placeQuery" maxlength="500" placeholder="A walk with my camera"></label>'+button('lookup','Look locally',true)+button('browse','Show three examples'):'')+
   places.map((p,i)=>'<section><h3>'+esc(p.name.split('/').pop())+'</h3><p class="location">'+esc(p.name)+'</p><p>Read only · '+(!p.available?'Unavailable · reconnect the original drive':p.paused?'Paused':p.manual?'Only when I ask':'When relevant')+'</p>'+
    button('pause'+i,p.paused?'Resume':'Pause')+button('mode'+i,p.manual?'Look when relevant':'Only when I ask')+button('forget'+i,'Disconnect')+'</section>').join('')+
   '<p>Choose local Markdown or text notes. Search checks up to 4,000 files or 32 MB at a time. Use a smaller folder if results are incomplete. Your originals stay where they are.</p>'+button('addPlace','Add another folder',!places.length))
 for(const [i,p] of places.entries()){
   for(const [prefix,op] of [['pause','paused'],['mode','manual'],['forget','disconnect']])
    bindPlace(prefix+i,()=>placeRequest(op,{id:p.id},result=>{
     showPlaces(result)
     if(op==='disconnect')el('placeStatus').textContent='Disconnected. Any copies you chose to save remain in My memory.'
    }))
 }
 for(const id of ['lookup','browse'])bindPlace(id,()=>{
   const query=id==='browse'?'':el('placeQuery').value.trim()
   return placeRequest('search',{query},r=>placeResults(r,query))
 })
 bindPlace('addPlace',()=>{
  placeScreen('Choose a folder','<p>May I look at folder names and count the notes inside the folder you choose? I won’t read the notes yet. This stays on your computer.</p>'+button('choosePlace','Choose folder and show names',true)+button('cancelPlace','Cancel'))
  bindPlace('cancelPlace',placesHome)
  bindPlace('choosePlace',()=>placeRequest('choose',{},r=>{
   if(r.cancel)return showPlaces({places})
   placeScreen('Which notes may I read?',
    '<p>Choose each folder separately. Only files directly inside the folders you tick will be searched. This includes new notes there. Nothing goes online.</p>'+
    r.rows.map((d,i)=>'<label class="check"><input type="checkbox" id="dir'+i+'">'+esc(d.name)+' · '+d.count+' notes</label>').join('')+
    '<label class="check"><input type="checkbox" id="manualPlace"> Only when I ask. Otherwise check relevant questions as we talk.</label>'+
    button('allowPlaces','Let Willow read these notes',true)+button('cancelPlace','Cancel'))
   bindPlace('cancelPlace',placesHome)
   bindPlace('allowPlaces',()=>{
    const ids=r.rows.filter((_,i)=>el('dir'+i).checked).map(d=>d.id)
    if(!ids.length){el('placeStatus').textContent='Tick a folder first.';return}
    return placeRequest('allow',{ids,manual:el('manualPlace').checked},showPlaces)
   })
  }))
 })
}
function placeResults(r,query){
 const more=r.rows.length>1
 placeScreen(r.offer?'Do you have earlier notes?':more?'Which note did you mean?':r.rows.length?'I found an earlier note':'No clear match here',
  (r.offer?'<p>I can help you look through notes on this computer. You won’t need to move anything.</p>':'<p>Checked '+r.count+(r.count===1?' note':' notes')+' on this computer. '+(r.skips?'Some files or folders could not be checked. ':'')+'Nothing sent. Earlier writing may be out of date.</p>')+
  r.rows.map((row,i)=>'<section><b>'+esc(row.label)+'</b><pre>'+esc(row.quote)+'</pre>'+
   (row.copies.length?'<p>Also in '+esc(row.copies.join(', '))+'</p>':'')+
   button('pickUp'+i,'Pick this up',!more)+(access.online?button('sharePlace'+i,'Review sharing'):'')+button('hidePlace'+i,'Don’t suggest this note')+'</section>').join('')+
  button('managePlaces',r.offer?'Show me how':'My folders')+
  (r.continueToken?'<details><summary>Continue in chat</summary><p>Only your original question will continue with your usual chat settings. Connected chat can send this question to OpenAI.</p><pre>'+esc(query)+'</pre>'+button('continuePlace','Continue without old notes')+'</details>':''))
 bindPlace('managePlaces',placesHome)
 bindPlace('continuePlace',()=>{
  placesOnce=r.continueToken
  el('prefsPanel').close()
  el('send').click()
 })
 for(const [i,row] of r.rows.entries()){
  bindPlace('hidePlace'+i,()=>placeRequest('hide',{ref:row.ref},showPlaces))
  for(const kind of ['keep','share'])bindPlace((kind==='keep'?'pickUp':'sharePlace')+i,()=>placeRequest('preview',{ref:row.ref,kind},offer=>{
   const share=kind==='share'
   placeScreen(share?'Share just this passage?':'Start a project from this note',
    '<p>'+esc(offer.label)+'</p><pre>'+esc(offer.quote)+'</pre>'+
    (share?'<p>Send this passage once to OpenAI for writing feedback. No file name or other notes. You can’t recall it after sending.</p>':
      '<p>Save a local copy of this passage and source reference. Add a new project to your Focused List. Use a title and next step suitable for connected chat.</p>'+field('historyTitle','Project name','',100)+field('historyCue','Next step','',360))+
    button('confirmPlace',share?'Send once to OpenAI':'Save to my projects',true)+button('backPlace','Just look for now'))
   bindPlace('backPlace',()=>placeResults(r,query))
   bindPlace('confirmPlace',()=>{
    const data={ref:offer.ref,token:offer.token,approved:true}
    if(!share){
     data.title=document.querySelector('[name=historyTitle]').value.trim()
     data.cue=document.querySelector('[name=historyCue]').value.trim()
     if(!data.title||!data.cue){el('placeStatus').textContent='Add a project name and a next step.';return}
    }
    return placeRequest(kind,data,res=>{
     if(share){
      placeScreen('Writing feedback · OpenAI','<p>'+esc(res.advice)+'</p>'+button('returnToNote','Back to the note',true))
      bindPlace('returnToNote',()=>placeResults(r,query))
      return
     }
     if(res.nameTaken)return placeScreen('That project name is taken','<p>Try another name. No project was created.</p>'+button('retryName','Try again')),bindPlace('retryName',()=>placeResults(r,query))
     if(res.duplicate)return placeScreen('Already saved','<p>You already have a copy in My memory.</p>')
     state=res.value
     turns=[];welcome=null
     el('prefsPanel').close()
     render()
     tell('Project and local reference saved. Your original is unchanged.')
    })
   })
  }))
 }
}
