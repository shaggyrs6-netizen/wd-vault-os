const test=require('node:test'),a=require('node:assert/strict')
const {assistant}=require('../app/assistant.cjs'),{Store}=require('../app/memory.cjs')
const fs=require('node:fs'),{ledger}=require('../app/completion.cjs'),{current,find}=require('../app/intake.cjs')
function fixture(t){
 const dir=fs.mkdtempSync('/tmp/wd-week-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const s=new Store(dir+'/vault')
 s.run('begin',{approved:true})
 const thoughts=[['Promise','I promised Ava the cards by Friday.'],['Promise','I promised Ava a call about the venue.'],['Task','Ring my aunt.'],['Uncertain','Dentist maybe Tuesday.'],['Idea','Maybe a gardening business.']].map(([kind,quote])=>({kind,quote,person:kind==='Promise'?'Ava':''}))
 const source=thoughts.map(t=>t.quote).join(' ')+' keep this'
 const input={person:'Lee',assistant:'Willow',title:'Book',style:'Short answers first',draft:'keep this',cue:'Write more',step:2,more:[],source,thoughts}
 s.run('progress',{input,rev:0})
 s.run('build',{approved:true,rev:1,allowPeople:true,keepSource:true})
 return s
}
const ask=(s,resp,message)=>{
 const ai=assistant(s,async()=>({changes:resp}))
 const rev=s.inspect().rev
 return ai.ask({rev,mode:'chat',changes:true,approved:true,message}).then(r=>()=>ai.commit({approved:true,rev,token:r.token}))
}
const finish={line:1,action:'finish',target:1}
test('multiple changes need one review, preserve source and survive reopening',async t=>{
 const s=fixture(t),before=s.inspect()
 const commit=await ask(s,[finish,{line:2,action:'finish',target:3},{line:3,action:'replace',target:4}],'I sent Ava the cards. I rang my aunt. The dentist confirmed Friday.')
 a.deepEqual(s.inspect(),before)
 commit()
 a.throws(commit)
 const v=new Store(s.root).inspect()
 a.equal(v.versions,2)
 a.deepEqual(ledger(v).map(r=>r.status),['completed','open'])
 a.equal(current(v)[2].status,'completed')
 a.equal(find(v,'dentist')[0].status,'superseded')
 a.match(find(v,'dentist')[1].quote,/Friday/)
 const fix=await ask(s,[{action:'reopen',line:1,target:1}],'I sent Ava the wrong cards.')
 fix()
 a.deepEqual(ledger(s.inspect()).map(r=>r.status),['open','open'])
 a.equal(s.inspect().capture,before.capture)
 a.ok(s.inspect().protectedNow)
})
test('a paused project keeps its draft, activation needs explicit intent',async t=>{
 const s=fixture(t)
 const pause=await ask(s,[{line:1,action:'pause',project:'Book'},{line:2,action:'idea'}],'Pause the book. A model railway might be fun.')
 pause()
 a.ok(s.inspect().projects[0].paused)
 const action=[{line:1,action:'activate',target:5,project:'Gardening business'}]
 await a.rejects(ask(s,action,'Maybe I should start the gardening business.'))
 const go=await ask(s,action,'Start the gardening business.')
 go()
 const v=s.inspect()
 a.equal(v.projects[0].draft,'keep this')
 a.equal(v.projects[0].cue,'Write more')
 a.equal(v.projects.find(p=>p.id===v.active).title,'Gardening business')
 a.ok(!fs.readFileSync(s.live+'/Focused List.md','utf8').includes('Book'))
 a.equal(find(v,'railway')[0].kind,'Idea')
})
test('stale review, missing item, replay and fabricated completion fail safely',async t=>{
 const s=fixture(t)
 const message='I sent Ava the cards.'
 const stale=await ask(s,[finish],message)
 for(const text of ['I sent Ava the wrong cards.','I almost sent Ava the cards.','I sent Bea the cards.','I sent Ava the cards. I rang my aunt.','I called Ava about the venue.','I have not sent Ava the cards.'])await a.rejects(ask(s,[finish],text))
 const go=await ask(s,[finish],message)
 go()
 a.throws(stale)
 await a.rejects(ask(s,[finish],message))
 a.equal(s.inspect().versions,2)
})
test('review links repeated mentions without consuming an unrelated idea',async t=>{
 const s=fixture(t)
 const ideas=await ask(s,[{line:1,action:'idea'},{line:2,action:'idea'}],'A gardening business sounds interesting. Maybe camping too.')
 ideas()
 const rows=current(s.inspect()).filter(r=>r.kind==='Idea')
 const message='Start the gardening business.'
 const proposal={line:1,action:'activate',project:'the gardening business',target:rows[1].id}
 await a.rejects(ask(s,[{...proposal,also:[rows[2].id]}],message))
 const go=await ask(s,[{...proposal,also:[rows[0].id]}],message)
 const v=go()
 a.deepEqual(current(v).filter(r=>r.kind==='Idea').map(r=>r.status),['superseded','superseded',undefined])
 a.equal(v.projects.filter(p=>p.title==='gardening business').length,1)
})
test('an already parked project is activated in place, retaining its draft',t=>{
 const changes=require('../app/changes.cjs')
 const v=fixture(t).inspect()
 v.projects.push({title:'Gardening business',id:'parked',parked:true,draft:'old notes',cue:'Maybe one day'})
 const {event}=changes.prepare(v,[{action:'activate',line:1,project:'the gardening business',target:5}],'Start the gardening business.')
 changes.apply(v,event)
 a.equal(v.active,'parked')
 a.equal(v.projects.length,2)
 a.equal(v.projects[1].draft,'old notes')
 a.equal(v.projects[1].parked,false)
})
test('relative dates in old notes cannot become current claims in recap',async t=>{
 const s=fixture(t)
 const ai=assistant(s,async()=>({reply:'You sent those cards this morning.',update:null}))
 const result=await ai.ask({mode:'chat',rev:s.inspect().rev,approved:true,recall:true,message:'overview'})
 a.doesNotMatch(result.reply,/this morning/)
 a.ok(result.sources.length>0)
})
