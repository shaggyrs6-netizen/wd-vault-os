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
test('separate consent and resumable setup',t=>{
  const s=fresh(t)
  a.equal(s.inspect().phase,'start')
  a.throws(()=>s.run('begin'),/Choose/)
  a.ok(!fs.existsSync(s.root))
  prepare(s)
  a.deepEqual(restart(s).input,input)
  a.throws(()=>s.run('build',{rev:1}),/Confirm/)
  a.ok(!fs.existsSync(s.live))
})
test('two identities, arbitrary titles, project and exact draft isolation across processes',t=>{
  const s=fresh(t),other=fresh(t),v=build(s)
  const second=build(other,{...input,person:'Elio',assistant:'Sky',style:'Show me the detail',title:'../../Sky',draft:'other'})
  a.equal(restart(other).profile.person,'Elio')
  a.notEqual(v.active,second.active)
  const w=s.run('add',{rev:v.rev,approved:true,input:{...input,title:'Kayak',draft:'boat'}})
  a.throws(()=>s.run('add',{rev:w.rev,approved:true,input}),/already/)
  const exact=input.draft+'\r\nFinal paragraph.  '
  const z=s.run('edit',{...edit(v,exact),rev:w.rev})
  a.equal(z.active,v.active)
  a.equal(restart(s).projects[1].draft,'boat')
  a.equal(fs.readFileSync(path.join(s.live,'Drafts',v.active+'-draft.md'),'utf8'),exact)
  a.equal(restart(s).projects[0].draft,exact)
  a.equal(z.versions,3)
  a.equal(s.run('edit',edit(z,exact)).versions,3)
  a.equal(s.run('profile',{rev:z.rev,approved:true,input:second.profile}).profile.assistant,'Sky')
  a.deepEqual(restart(other),second)
})
test('foreign folder and redirected notes blocked',t=>{
  const s=fresh(t)
  fs.mkdirSync(s.root)
  a.throws(()=>s.run('begin',{approved:true}),/already/)
  const q=fresh(t),v=build(q)
  const p=path.join(q.live,'Home.md')
  fs.renameSync(p,p+'.original');fs.symlinkSync(p+'.original',p)
  a.throws(()=>q.run('edit',edit(v)),/redirected/)
})
test('stale and overlapping writers blocked',t=>{
  const s=fresh(t),v=build(s)
  let hit=false
  s.inject=event=>{if(event==='intent'){a.throws(()=>new Store(s.root).run('edit',edit(v)),/progress/);hit=true}}
  s.run('edit',edit(v))
  a.ok(hit)
  a.throws(()=>s.run('edit',edit(v)),/out of date/)
})
test('external change survives',t=>{
  const s=fresh(t),v=build(s),p=path.join(s.live,'Home.md')
  fs.writeFileSync(p,'outside')
  a.throws(()=>s.run('edit',edit(v)),/outside/)
  a.equal(fs.readFileSync(p,'utf8'),'outside')
})
test('damaged current copy blocks writing',t=>{
  const s=fresh(t),v=build(s)
  fs.writeFileSync(path.join(s.back,fs.readdirSync(s.back)[0],'Home.md'),'broken')
  a.equal(s.inspect().protectedNow,false)
  a.throws(()=>s.run('edit',edit(v)))
})
test('failed new snapshot cannot publish',t=>{
  const s=fresh(t),v=build(s)
  s.inject=(event,p)=>{if(event==='snapshot')fs.writeFileSync(path.join(p,'manifest.json'),'bad')}
  a.throws(()=>s.run('edit',edit(v)),/verification/)
  a.deepEqual(restart(s),v)
})
for(const stage of ['intent','publish'])test('interruption at '+stage+' requires approval',t=>{
  const s=fresh(t),v=build(s)
  let i=0
  s.inject=e=>{if(e===stage&&(stage==='intent'||++i===2))throw Error('pause')}
  a.throws(()=>s.run('edit',edit(v)),/pause/)
  const p=restart(s)
  a.equal(p.phase,'pending')
  a.throws(()=>s.run('finish',p),/interrupted/)
  const end=new Store(s.root).run('finish',{...p,approved:true})
  a.equal(end.projects[0].draft,'Different')
  a.equal(end.versions,2)
  a.ok(end.protectedNow)
})
test('process killed mid-save releases writer and needs explicit completion',t=>{
  const s=fresh(t),v=build(s)
  const result=require('node:child_process').spawnSync(process.execPath,['-e',
    "new (require('./app/memory.cjs').Store)(process.argv[1],e=>{if(e==='intent')process.kill(process.pid,'SIGKILL')}).run('edit',JSON.parse(process.argv[2]))",s.root,JSON.stringify(edit(v))])
  a.equal(result.signal,'SIGKILL')
  const p=restart(s)
  a.equal(p.phase,'pending')
  a.equal(s.run('finish',{...p,approved:true}).projects[0].draft,'Different')
})
