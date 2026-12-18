'use strict'
// Only the generated links change. The store retains its stable identifiers,
// verbatim drafts, source passages and existing snapshot formats.
const {ledger}=require('./completion.cjs')
const safe=t=>Array.from(t.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ’'()-]+/gu,' ').replace(/\s+/g,' ').trim()).slice(0,45).join('').trim()||'Untitled'
function names(data){
 const links=new Map(),used=new Set()
 function add(from,folder,title){
  if(links.has(from))return
  const base=folder+safe(title)
  let name=base,i=1
  while(used.has(name.toLowerCase()))name=base+' ('+(++i)+')'
  used.add(name.toLowerCase());links.set(from,name)
 }
 for(const p of data.projects){
  add('Projects/'+p.id,'Projects/',p.title)
  add('Drafts/'+p.id+'-draft','Drafts/','Draft - '+p.title)
 }
 for(const r of data.work||[]){
  const prefix={seed:'Writing/Seed',source:'Knowledge/Source',lesson:'Everyday/Lesson',handover:'Everyday/Handover'}[r.kind]
  if(prefix)add(prefix+' '+r.day+' '+r.id.slice(0,12),prefix+' '+r.day+' - ',r.title)
 }
 // Stable order even when a new article is linked from an earlier project.
 const articles=data.projects.flatMap(p=>p.articles||[]).sort((a,b)=>a.recorded.localeCompare(b.recorded))
 for(const r of articles)add('Earlier writing '+r.hash,'Earlier writing - ',r.title)
 return links
}
const link=(path,title)=>'[['+path+'|'+title+']]'
const back='> [!tip] Back to Willow\n> Close this Obsidian window with **Ctrl + Q** to return to your conversation.\n'
function projectView(data,files,label){
 const {projects,active,profile}=data
 const p=projects.find(q=>q.id===active)
 const clean=t=>label(t).replace(/[\r\n]+/g,' ').trim()
 const proj=q=>link('Projects/'+q.id,clean(q.title)||'Project')
 const list=ledger(data)
 const open=list.filter(r=>r.status==='open'),done=list.filter(r=>r.status==='completed')
 const promise=r=>clean(r.promise).replace(/^and (?=I )/i,'')+(r.correction?' · Correction · '+clean(r.correction):'')
 const paths=names(data)
 const heading='---\ncssclasses: [wd-home]\n---\n\n> [!brand] Wired Differently   /   Vault OS\n\n'
 const banner=(title,subject,cue,action)=>'> [!coast] '+title+'\n> **'+subject+'**\n>\n> '+cue+'\n>\n> '+action+'\n\n'
 const section=(name,items)=>items.length?'\n## '+name+'\n\n'+items.map(t=>'- '+t).join('\n')+'\n':''
 const weekly=Object.keys(files).filter(f=>/^Everyday\/Week of /.test(f)).sort().at(-1)
 const activity=files['Everyday/Activity.md']
 const recent=(data.work||[]).filter(r=>!r.text.startsWith('Withdrawn · ')).slice(-3).reverse()
 const ideas=(data.thoughts||[]).filter(r=>r.kind==='Idea'&&!r.replacedBy&&!r.status).map(r=>clean(r.quote))
 const milestones=(data.journal||[]).filter(j=>!j.undone).flatMap(j=>j.changes||[]).filter(c=>c.action==='progress').map(c=>clean(c.text))
 const wins=[...done.map(r=>clean(r.evidence)),...milestones].slice(-5).reverse()
 const cards=[
  ['memoir','Projects',link('Focused List','My focus'),clean(p.title)],
  open.length?['beach','Things to remember',link('Promises',open.length+' open promise'+(open.length===1?'':'s')),promise(open[0])]:
    ['beach','My words',p.draft?link('Drafts/'+p.id+'-draft','Open draft'):files['First thought.md']?'[[First thought]]':files['My memory.md']?'[[My memory]]':'[[Where I left off]]','Pick up the thread.'],
  weekly?['plants','My week',link(weekly.slice(0,-3),'Weekly review'),weekly.slice(17,-3)]:
    activity?['plants','Recent work',link('Everyday/Activity','Activity'),recent[0]?.day||'See recent changes.']:
    ['plants','About me','[[About me|My profile]]','How we work together.']
 ]
 const grid=cards.map(([kind,tag,url,body])=>'> > [!'+kind+'] '+tag+'\n> > '+url+'\n> >\n> > '+body).join('\n>\n')
 const browse=['My memory','First thought','My assistant','People','Promises','Working preferences','Everyday/Activity','Working history','Where I left off'].filter(k=>files[k+'.md']).map(k=>link(k,k.split('/').pop()))
 const discoveries=Object.keys(files).filter(k=>/^(Writing\/Seed|Knowledge\/Source|Everyday\/(Lesson|Handover|Daily)|Earlier writing) /.test(k)).slice(-8).reverse().map(k=>{
  const file=k.slice(0,-3)
  return link(file,(paths.get(file)||file).split('/').pop())
 })
 files['About me.md']='# '+(clean(profile.person)||'About me')+'\n\n[[My assistant|How we work]] · [[Home]]\n'
 files['My assistant.md']=files['My assistant.md'].replace('\n\n'+profile.style+'\n','\n\nCurrent response setting · '+profile.style+'\n')
 files['Home.md']=heading+banner('Welcome back'+(profile.person?', '+clean(profile.person):'')+'.',clean(p.title),clean(p.cue),link('Projects/'+active,'Continue project →'))+
  '> [!paths]\n'+grid+'\n\n> [!explore]\n> '+browse.join(' ')+'\n\n'+back+
  section('Recent progress',wins.slice(0,3))+section('From your notes',discoveries)
 const other=projects.filter(q=>q.id!==active&&!q.inbox)
 files['Focused List.md']=heading+banner('My focus',clean(p.title),clean(p.cue),proj(p))+
   '> [!explore]\n> [[Home]] [[Where I left off]]'+(list.length?' [[Promises]]':'')+'\n'+
   section('Things to remember',open.map(promise))+
   section('Also active',other.filter(q=>!q.parked&&!q.paused).map(q=>proj(q)+' — '+clean(q.cue)))+
   section('On hold',other.filter(q=>q.paused&&!q.parked).map(proj))+
   section('Ideas for later',[...other.filter(q=>q.parked).map(proj),...ideas])+
   section('Recent progress',wins)+'\n'+back
 for(const q of projects){
  const key='Projects/'+q.id+'.md'
  const changes=(data.journal||[]).filter(j=>j.project===q.id&&!j.undone).flatMap(j=>j.changes||[])
  files[key]='---\ncssclasses: [wd-project]\n---\n\n%% willow '+q.id+' %%\n'+files[key]+
    section('Decisions',changes.filter(c=>c.action==='decision').map(c=>clean(c.text)))+
    section('Progress',changes.filter(c=>c.action==='progress').map(c=>clean(c.text)))+
    section('Open promises',open.filter(r=>r.project===q.title).map(promise))+
    (q.id===active&&open.some(r=>!r.project)?'\n[[Promises|Other commitments]]\n':'')+'\n'+back
 }
 const result={}
 for(const [k,v] of Object.entries(files)){
  const key=(paths.get(k.slice(0,-3))||k.slice(0,-3))+'.md'
  if(Object.hasOwn(result,key))throw Error('Duplicate note name.')
  const raw=k.startsWith('Drafts/')||k==='First thought.md'||k==='My memory.md'
  result[key]=raw?v:v.split('\n').map(line=>line.startsWith('    ')?line:
   line.replace(/\[\[([^|#\]]+)(?=[|#\]])/g,(full,target)=>paths.has(target)?'[['+paths.get(target):full)).join('\n')
 }
 return result
}
module.exports={names,projectView}
