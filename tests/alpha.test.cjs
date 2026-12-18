const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {Store}=require('../app/memory.cjs')
const input={person:'Mira',assistant:'Pip',style:'Short answers first',title:'Autumn walks',step:2,draft:'  First line\n\nCafé — 🍂  \n',cue:'Check the map'}
function fresh(t){
  const dir=fs.mkdtempSync('/tmp/wd-unit-')
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return new Store(path.join(dir,'private'))
}
function prepare(s,row=input){
  s.run('begin',{approved:true})
  s.run('progress',{rev:0,input:row})
}
function build(s,row){
  prepare(s,row)
  return s.run('build',{rev:1,approved:true})
}
function edit(v,draft='Different'){
  return {approved:true,rev:v.rev,input:{id:v.active,cue:'Do this next',draft}}
}
function restart(s){
  return JSON.parse(require('node:child_process').execFileSync(process.execPath,['-e',
    "console.log(JSON.stringify(new (require('./app/memory.cjs').Store)(process.argv[1]).inspect()))",s.root]))
}
const note=(s,id)=>path.join(s.live,'Projects',id+'.md')
const sync=s=>s.run('reconcile',{approved:true,rev:s.inspect().rev,token:s.inspect().external.token})
const {assistant}=require('../app/assistant.cjs')
test('outside step, draft and original prose round trip into both views and a fresh profile',t=>{
 const s=fresh(t),v=build(s),f=note(s,v.active),draft=path.join(s.live,'Drafts',v.active+'-draft.md')
 const text='\nMy writing — £5 and  café.  \n\n[[Free link]]\n'
 const outside=fs.readFileSync(f,'utf8').replace(input.cue,'Pick the red trail')+text
 fs.writeFileSync(f,outside)
 fs.writeFileSync(draft,text)
 const review=restart(s)
 a.equal(review.external.changes.length,2)
 const next=sync(s)
 a.equal(next.projects[0].draft,text)
 a.equal(fs.readFileSync(f,'utf8'),outside)
 for(const name of ['Home','Where I left off','Focused List'])a.match(fs.readFileSync(path.join(s.live,name+'.md'),'utf8'),/Pick the red trail/)
 const z=s.run('edit',edit(next,text))
 a.equal(fs.readFileSync(f,'utf8'),outside.replace('Pick the red trail','Do this next'))
 const copy=fresh(t)
 fs.cpSync(s.live,copy.live,{recursive:true})
 a.equal(copy.inspect().phase,'detached')
 a.throws(()=>copy.run('catalogue'))
 const rebuilt=copy.run('catalogue',{approved:true})
 a.equal(rebuilt.projects[0].cue,z.projects[0].cue)
 a.equal(rebuilt.projects[0].draft,text)
 a.equal(rebuilt.autoRecall,undefined)
 a.ok(!fs.existsSync(copy.state))
})
test('stale review cannot apply after another editor changes the file',t=>{
 const s=fresh(t),v=build(s),p=note(s,v.active)
 fs.appendFileSync(p,'Owner one')
 const token=s.inspect().external.token
 fs.appendFileSync(p,' and two')
 a.throws(()=>s.run('reconcile',{token,rev:v.rev,approved:true}),/again/)
 a.throws(()=>s.run('edit',edit(v)),/outside/)
 a.match(fs.readFileSync(p,'utf8'),/Owner one and two/)
})
test('unrelated project edit works during a structural conflict',t=>{
 const s=fresh(t),v=build(s),p=note(s,v.active)
 const second=s.run('add',{rev:v.rev,approved:true,input:{...input,title:'Two'}})
 fs.writeFileSync(p,'Owner rewrite')
 const w=s.run('edit',edit(second))
 a.equal(w.external.blocked[0].id,v.active)
 a.equal(w.projects[1].cue,'Do this next')
 a.equal(fs.readFileSync(p,'utf8'),'Owner rewrite')
})
test('intervening write at publish retains both versions and explicit resolution is resumable',t=>{
 const s=fresh(t),v=build(s),p=note(s,v.active)
 s.inject=(event,name)=>{if(event==='publish'&&name.startsWith('Projects/'))fs.writeFileSync(p,fs.readFileSync(p,'utf8').replace(input.cue,'External idea'))}
 a.throws(()=>s.run('edit',edit(v)),/outside/)
 const pending=restart(s)
 a.equal(pending.diverged.length,1)
 a.match(pending.diverged[0].proposed,/Do this next/)
 a.match(pending.diverged[0].actual,/External idea/)
 a.throws(()=>s.run('finish',{...pending,approved:false}))
 s.inject=()=>{}
 s.run('finish',{...pending,approved:true})
 const end=sync(s)
 a.equal(end.projects[0].cue,'External idea')
 a.equal(s.history(end.active,'cue')[0].to,'Do this next')
})
test('selective recovery requires preview and consent, keeps newer unrelated data',t=>{
 const s=fresh(t),v=build(s),w=s.run('edit',edit(v))
 const row=s.history(v.active,'cue')[0]
 a.throws(()=>s.run('restoreField',{...row,approved:false}))
 a.deepEqual(s.inspect(),w)
 const z=s.run('restoreField',{...row,approved:true})
 a.equal(z.projects[0].draft,'Different')
 a.equal(z.projects[0].cue,input.cue)
 a.equal(s.history(v.active,'cue')[0].to,'Do this next')
 a.throws(()=>s.run('restoreField',{...row,approved:true}),/out of date/)
})
test('full disk at snapshot and during publication, safe resume and no duplicate',t=>{
 const s=fresh(t),v=build(s),real=fs.writeFileSync
 const full=()=>{throw Object.assign(Error('full'),{code:'ENOSPC'})}
 try{fs.writeFileSync=full;a.throws(()=>s.run('edit',edit(v)),{code:'ENOSPC'})}finally{fs.writeFileSync=real}
 a.deepEqual(v,s.inspect())
 s.inject=e=>{if(e==='publish')full()}
 a.throws(()=>s.run('edit',edit(v)),{code:'ENOSPC'})
 s.inject=()=>{}
 const pending=s.inspect()
 const next=s.run('finish',{...pending,approved:true})
 a.equal(next.versions,2)
 a.throws(()=>s.run('finish',{...pending,approved:true}))
 a.equal(s.inspect().versions,2)
})
test('paraphrase retrieves only an approved passage, conflicting and absent evidence stay local',async t=>{
 const s=fresh(t),v=build(s)
 const w=s.run('recallPermission',{rev:v.rev,enabled:true,approved:true})
 fs.writeFileSync(s.live+'/Story.md','Harbour workers at the yellow winch.\nThe red lantern is in the shed.\nThe red lantern is in the loft.')
 let calls=0
 const ai=assistant(s,async c=>{calls++;a.deepEqual(c.lines,['Harbour workers at the yellow winch.']);return {reply:'At the winch'}})
 const ask=message=>ai.ask({rev:w.rev,natural:true,mode:'chat',message,approved:true})
 a.ok((await ask('What about people working by the sea?')).found)
 a.match((await ask('Where is the red lantern?')).reply,/Which/)
 a.match((await ask('Did I ever write about snowshoes?')).reply,/couldn’t find/)
 a.equal(calls,1)
})
