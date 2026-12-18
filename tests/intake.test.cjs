const test=require('node:test'),a=require('node:assert/strict')
const {assistant}=require('../app/assistant.cjs'),{Store}=require('../app/memory.cjs')
const fs=require('node:fs')
const {find,match,current}=require('../app/intake.cjs')
const {ledger}=require('../app/completion.cjs')
const first='I promised Jo the photos on Friday.'
const second='I promised Jo a call on Monday.'
const source=first+'  '+second+'\nKeep the word “teal”.'
const plan={person:'',assistant:'Willow',style:'One question at a time',projects:[],thoughts:[first,second].map(quote=>({quote,kind:'Promise',person:'Jo',when:'Sunday'}))}
async function fixture(t){
 const dir=fs.mkdtempSync('/tmp/wd-mixed-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const store=new Store(dir+'/example')
 store.run('begin',{approved:true})
 const {proposal}=await assistant(store,async()=>plan).ask({mode:'plan',approved:true,rev:0,message:source})
 store.run('progress',{input:proposal,rev:0})
 return store
}
const create={rev:1,approved:true,allowPeople:true,keepSource:true}
test('no project needed, two independent promises, separate people approval and exact sources after restart',async t=>{
 const s=await fixture(t)
 a.throws(()=>s.run('build',{...create,allowPeople:false}),/people/)
 a.ok(!fs.existsSync(s.live))
 s.run('build',create)
 const v=new Store(s.root).inspect()
 a.ok(v.protectedNow)
 a.equal(v.capture,source)
 a.equal(v.thoughts.length,3)
 a.equal(v.thoughts[2].kind,'Inbox')
 a.equal(v.thoughts[0].when,'')
 a.deepEqual(ledger(v).map(p=>p.promise),[first,second])
 a.ok(!fs.readFileSync(s.live+'/Focused List.md','utf8').includes('inbox'))
 a.equal(find(v,'What did I promise Jo?').length,2)
 a.equal(find(v,'unicorns').length,0)
})
test('fabrication, clipped negation and duplicated promise cannot silently add tasks',()=>{
 const text='Never promised Jo a car. '+first+' '+first
 const rows=match(text,[{quote:'promised Jo a car.',person:'Jo',kind:'Promise'},{quote:'made up',kind:'Project'},...plan.thoughts,...plan.thoughts])
 a.equal(rows.filter(r=>r.kind==='Promise').length,1)
 a.equal(rows[0].kind,'Inbox')
 a.ok(rows.every(r=>text.slice(r.start,r.end)===r.quote))
})
test('fresh recall excludes unrelated excerpts and chat, empty search sends nothing',async t=>{
 const s=await fixture(t)
 s.run('build',create)
 const calls=[],ai=assistant(s,async c=>{calls.push(c);return {reply:'OK',update:null}})
 for(const message of ['everything','What did I promise Jo?','unicorns'])await ai.ask({rev:2,mode:'chat',message,approved:true,recall:true})
 a.equal(calls.length,2)
 a.equal(calls[0].evidence.length,3)
 a.doesNotMatch(JSON.stringify(calls[1]),/teal/)
 a.equal(calls[1].active,undefined)
})
test('ambiguous completion stays open until selected and approved, standalone correction preserves cue',async t=>{
 const s=await fixture(t)
 s.run('build',create)
 const ai=assistant(s,async()=>({reply:'OK',update:null}))
 const result=await ai.ask({mode:'chat',approved:true,rev:2,message:'I did that thing for Jo'})
 a.equal(result.choices.length,2)
 const pick=ai.select({rev:2,key:result.choices[0].key})
 a.equal(ledger(s.inspect()).filter(p=>p.status==='open').length,2)
 ai.commit({rev:2,token:pick.token,approved:true})
 a.deepEqual(current(s.inspect()).slice(0,2).map(r=>r.status),['completed','open'])
 const reason='I sent Jo the wrong photos'
 const repair=assistant(s,async()=>({reply:'review',update:{reopen:1,reason,promise:'',when:''}}))
 const change=await repair.ask({mode:'chat',approved:true,rev:3,message:reason})
 const v=repair.commit({token:change.token,approved:true,rev:3})
 a.equal(ledger(v).filter(p=>p.status==='open').length,2)
 a.ok(v.protectedNow)
})
test('a detached qualifier remains part of the uncertain appointment',()=>{
 const s='Dentist next Thursday, I think, must check. Pick up flour.'
 const rows=match(s,[{kind:'Uncertain',quote:'Dentist next Thursday, I think,'},{kind:'Task',quote:'must check.'},{kind:'Task',quote:'Pick up flour.'}])
 a.equal(rows.length,2)
 a.equal(rows[0].quote,'Dentist next Thursday, I think, must check.')
 a.equal(rows[0].kind,'Uncertain')
 a.equal(rows[1].quote,'Pick up flour.')
})
test('ambiguous report handled before requesting a hosted reply',async t=>{
 const s=await fixture(t)
 s.run('build',create)
 const result=await assistant(s,async()=>{throw Error('unexpected transmission')}).ask({mode:'chat',message:'I did that thing for Jo',rev:2,approved:true})
 a.equal(result.choices.length,2)
})
test('a correction without its subject travels with the superseded wording',()=>{
 const data={thoughts:[{kind:'History',quote:'optician was Tuesday'},{kind:'Task',quote:'no hang on it got moved to Friday'},{kind:'People',quote:'ask Mia about boots'}]}
 a.equal(find(data,'When is my optician appointment?').length,2)
 a.equal(find(data,'What moved to Friday?').length,2)
 a.equal(find(data,'boots').length,1)
})
test('first review corrects a single promise offline and preserves history through restart',async t=>{
 const store=await fixture(t)
 const {handle}=require('../app/service.cjs').desktop(store.root,()=>a.fail('unexpected disclosure'))
 const amend=words=>handle('amendPromise',{rev:1,id:2,words}).value
 for(const bad of ['Maybe Tuesday','Tuesday not Saturday','I promised Sam a call.','I never promised Jo a call.'])a.throws(()=>amend(bad))
 const review=amend('Actually, Tuesday, not Monday.')
 a.equal(review.input.thoughts[1].kind,'History')
 a.equal(review.input.thoughts.at(-1).when,'Tuesday')
 a.throws(()=>amend('Friday'))
 a.throws(()=>store.run('build',{rev:2,approved:true}))
 a.ok(!fs.existsSync(store.live))
 store.run('build',{...create,rev:2})
 const v=new Store(store.root).inspect()
 a.deepEqual(ledger(v).map(r=>r.promise),[first,second.replace('Monday','Tuesday')])
 a.ok(v.protectedNow&&v.versions===1)
})
test('explicit promise labelled Task still requires a local people review',t=>{
 const quote="I promised my sister I'd ring her on Friday."
 const item={kind:'Task',quote}
 const [r]=match(quote,[item])
 a.equal(r.kind,'Promise');a.equal(r.person,'my sister')
 const root=fs.mkdtempSync('/tmp/wd-s2-check-')
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const store=new Store(root+'/Memory')
 store.run('begin',{approved:true})
 store.run('progress',{rev:0,input:{step:2,title:'Photos',style:'One question at a time',person:'Jo',assistant:'Willow',cue:'Pick photos',draft:'',source:quote,thoughts:[item]}})
 a.throws(()=>store.run('build',{approved:true,rev:1}),/people/)
 const saved=store.run('build',{approved:true,rev:1,allowPeople:true})
 a.equal(ledger(saved)[0].promise,quote)
 for(const s of ['Maybe '+quote,quote.slice(0,-1)+' if I can.',quote.slice(0,-1)+' but I already did.',quote.slice(0,-1)+'?']){
   a.ok(!match(s,[{kind:'Task',quote:s}]).some(r=>r.kind==='Promise'))
 }
})
