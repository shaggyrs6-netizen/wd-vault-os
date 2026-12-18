const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs')
const {Store}=require('../app/memory.cjs'),{catalogue}=require('../app/vault.cjs')
const {assistant}=require('../app/assistant.cjs'),{names}=require('../app/layout.cjs')
const title="Mum's birthday photo book",quote="I promised my sister I'd ring her on Friday."
function fixture(t,layout=3){
 const base=fs.mkdtempSync('/tmp/wd-layout-')
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}))
 const s=new Store(base+'/Memory')
 s.run('begin',{approved:true})
 s.run('progress',{rev:0,input:{title,draft:'My own words.',person:'Jo',assistant:'Willow',cue:'Choose five pictures.',style:'Short answers first',source:quote,thoughts:[{kind:'Promise',quote,person:'my sister'}],step:2}})
 s.run('build',{rev:1,layout,approved:true,wired:true,allowPeople:true})
 return s
}
test('named files, graph destinations, recovery, owner text and live edits',async t=>{
 const s=fixture(t),view=s.inspect(),read=f=>fs.readFileSync(s.live+'/'+f+'.md','utf8')
 for(const file of ['Home','Focused List']){
  a.match(read(file),/Friday/)
  a.ok(read(file).includes('[[Projects/'+title+'|'))
  a.doesNotMatch(read(file),/[a-f0-9-]{36}/)
 }
 const p=s.live+'/Projects/'+title+'.md'
 fs.writeFileSync(p,read('Projects/'+title).replace('Choose five pictures.','Select three.')+'Owner text.')
 fs.appendFileSync(s.live+'/Drafts/Draft - '+title+'.md',' More words.')
 const changes=s.inspect().external
 a.equal(changes.changes.length,2)
 const v=s.run('reconcile',{token:changes.token,approved:true,rev:view.rev})
 a.ok(v.protectedNow&&!v.external);a.match(read('Home'),/Select three/)
 a.match(read('Projects/'+title),/Owner text\.$/)
 a.equal(catalogue(s.live).active,v.active)
 a.equal(catalogue(s.live).projects[0].draft,'My own words. More words.')
 a.ok(require('../app/portable.cjs').preview(s).hash)
 const ai=assistant(new Store(s.root),()=>a.fail('unnecessary disclosure'))
 const r=await ai.ask({approved:true,mode:'chat',natural:true,rev:v.rev,message:'What did I write about more words?'})
 a.ok(r.local&&r.reply.includes('More words.'))
 a.equal(s.inspect().rev,v.rev)
})
test('sanitised collisions use unique safe names, old formats stay readable',t=>{
 const s=fixture(t,1),before=s.inspect()
 a.equal(catalogue(s.live).active,before.active)
 const titles=['../A:B','A/B','a B','...','😀','甲'.repeat(90)]
 const links=names({projects:titles.map((title,id)=>({id,title}))})
 a.equal(new Set([...links.values()].map(v=>v.toLowerCase())).size,12)
 for(const file of links.values()){a.equal(file.split('/').length,2);a.ok(Buffer.byteLength(file)<250);a.doesNotMatch(file,/\.\.|:/)}
})
test('new projects, handovers, lessons and writing seeds stay linked',async t=>{
 const s=fixture(t),ai=assistant(s,()=>a.fail('Network call'))
 for(const message of ['Park this idea: Canal sketches.','Let’s start Canal sketches.','Save this source https://example.invalid/story Workshop light.','Add this to my draft: Drawing in the rain.','Create an article seed about workshop light.','I promised Helen to send the proofs by Friday.','I sent Helen the proofs.','Remember this lesson: check the proofs against the contact sheet.','Leave a handover.']){
  const rev=s.inspect().rev
  const r=await ai.ask({natural:true,mode:'chat',approved:true,message,rev})
  a.ok(r.token,message+JSON.stringify(r))
  a.ok(ai.commit({approved:true,people:true,rev,token:r.token}).protectedNow)
 }
 a.match(fs.readFileSync(s.live+'/Home.md','utf8'),/Writing\/Seed/)
 a.equal(catalogue(s.live).projects.length,2)
})
test('optional daily and weekly evidence uses readable targets, no duplicate copies',async t=>{
 const s=fixture(t)
 let day=7
 s.clock=()=>new Date(2026,11,day,12)
 const ai=assistant(s,()=>a.fail('no network'))
 for(const unit of ['day','week'])s.run('routine',{unit,enabled:true,approved:true,rev:s.inspect().rev})
 const rev=s.inspect().rev
 const r=await ai.ask({natural:true,mode:'chat',rev,approved:true,message:'Add this to my draft: My first picture.'})
 ai.commit({approved:true,rev,token:r.token})
 day=15
 const state=s.run('inspect')
 a.equal(s.run('inspect').versions,state.versions)
 const read=name=>fs.readFileSync(s.live+'/'+name+'.md','utf8')
 a.match(read('Home'),/Weekly review/)
 for(const name of ['Daily','Week of']){
  const ref=read('Everyday/'+name+' 2026-12-07').match(/Activity#([^|]+)/)[1]
  a.ok(read('Everyday/Activity').includes('## '+ref+'\n'))
  a.doesNotMatch(ref,/[a-f0-9-]{36}/)
 }
})
