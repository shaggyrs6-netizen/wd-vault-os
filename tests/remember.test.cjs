'use strict'
const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs')
const {Store}=require('../app/memory.cjs'),{assistant}=require('../app/assistant.cjs')
const {welcome}=require('../app/return.cjs')
const source="Call me Jo. I want to make a photo book for Mum's birthday. I've got pictures everywhere and I promised my sister I'd ring her on Friday. I have no idea where to start."
const title="Mum's birthday photo book",promise="and I promised my sister I'd ring her on Friday."
const cue='Choose five photographs.'
function setup(t,opts={}){
 const root=fs.mkdtempSync('/tmp/wd-recall-')
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
 const store=new Store(root+'/Memory')
 store.run('begin',{approved:true})
 const input={step:2,title,person:'Jo',assistant:'Willow',style:'One question at a time',cue,draft:'',source,
   thoughts:[{kind:'Project',person:'Mum',quote:"I want to make a photo book for Mum's birthday."},
   {kind:'Promise',person:'my sister',quote:promise,when:'Friday'}],...opts}
 store.run('progress',{rev:0,input})
 store.run('build',{rev:1,wired:true,approved:true,allowPeople:true})
 const fresh=new Store(store.root),calls=[]
 const client=assistant(fresh,async packet=>{calls.push(packet);return {intent:'chat',reply:'A helpful idea.'}})
 const ask=message=>client.ask({natural:true,mode:'chat',message,rev:fresh.inspect().rev,approved:true})
 return {ask,client,calls,store:fresh}
}
test('connected intake on disk, fresh session, local answers, no changes or disclosure',async t=>{
 const {ask,calls,store}=setup(t),before=store.inspect()
 const morning=welcome(before,new Date(2026,11,18,9))
 a.equal(morning.greeting,'Good morning, Jo.')
 a.equal(morning.promises[0].promise,promise)
 for(const [q,expected] of [['What did I promise my sister?',promise],['What was I making for Mum?',title],['Quote my draft about Friday.',promise],['What was that photo book?',title],['What is my name?','Jo'],['Where did we leave off?',cue]]){
   const r=await ask(q);a.ok(r.local&&r.reply.includes(expected),q+' '+r.reply)
 }
 a.equal(calls.length,0)
 a.deepEqual(before,store.inspect())
 await ask('Offer me some creative ideas.')
 a.equal(calls.length,1)
 a.doesNotMatch(JSON.stringify(calls),/sister|Friday|What was I making/)
})
test('local capture is evidence, not a confirmed outstanding promise',async t=>{
 const {ask,calls,store}=setup(t,{title:'My first thought',draft:source,person:'',thoughts:undefined})
 const r=await ask('What did I promise my sister?')
 a.match(r.reply,/can’t confirm/);a.match(r.reply,/Friday/)
 a.match((await ask('What was I making for Mum?')).reply,/photo book/)
 a.equal((await ask('What is my name?')).sources[0].quote,'Call me Jo.')
 a.equal(welcome(store.inspect()).promises.length,0)
 a.equal(calls.length,0)
})
test('ask for clarification on collisions and do not cross projects',async t=>{
 const {ask,store,calls}=setup(t)
 store.run('add',{approved:true,rev:store.inspect().rev,input:{title:"Mum's new desk",cue:'Measure it.',draft:''}})
 a.match((await ask('What was I making for Mum?')).reply,/More than one/)
 a.doesNotMatch((await ask('Quote my draft about Friday.')).reply,/ring her/)
 a.equal(calls.length,0)
})
test('keep original wording only with permission, distinguish preferences from defaults',async t=>{
 const {ask,store,calls}=setup(t,{keepSource:true})
 a.equal(fs.readFileSync(store.live+'/First thought.md','utf8'),source)
 a.match((await ask('What are my preferences?')).reply,/no confirmed/)
 a.equal((await ask('What did I originally say?')).sources[0].quote,source)
 a.equal(calls.length,0)
})
test('follow-up stays in this session, excludes provider history and respects reset',async t=>{
 const {ask,calls,client}=setup(t)
 await ask('What did I promise my sister?')
 a.match((await ask('Which day?')).reply,/Friday/)
 a.equal(calls.length,0)
 await ask('What did I promise my sister?')
 client.stop()
 const r=await ask('Which day?')
 a.doesNotMatch(r.reply,/Friday/)
 a.doesNotMatch(JSON.stringify(calls),/Friday|sister/)
})
test('do not guess a passage or recreate a verbatim message from fragments',async t=>{
 const {ask,calls}=setup(t,{source:source+' I bought paper on Friday.'})
 a.match((await ask('Quote my draft about Friday.')).reply,/several passages/)
 const r=await ask('What did I originally say?')
 a.match(r.reply,/passages/)
 a.equal(r.sources[0].quote,'Call me Jo.')
 a.equal(calls.length,0)
})
test('known project and person with the same name do not mask each other',async t=>{
 const {ask,calls}=setup(t,{title:"Iris pottery exhibition",source:"I promised Iris a stand on Sunday.",thoughts:[{quote:"I promised Iris a stand on Sunday.",kind:"Promise",person:"Iris"}]})
 a.match((await ask('What am I planning for Iris?')).reply,/pottery/)
 a.match((await ask('What did I promise Iris?')).reply,/Sunday/)
 a.equal(calls.length,0)
})
test('paraphrase, original and source do not require naming a file',async t=>{
 const {ask,calls}=setup(t)
 a.match((await ask('What was that photography thing we discussed?')).reply,/photo book/)
 a.match((await ask('What did I say about Friday?')).reply,/sister/)
 a.match((await ask('Show me the source')).reply,/Friday/)
 a.equal(calls.length,0)
})
test('confirmed style survives reopening, retired wording is not repeated',async t=>{
 const {store}=setup(t),pref=require('../app/preferences.cjs')
 const initial=store.inspect()
 const event=pref.offer(initial,'I prefer lists.',{key:'communication',scope:'general'}).event
 store.run('conversation',{approved:true,rev:initial.rev,input:event})
 const ask=()=>assistant(new Store(store.root),()=>a.fail('private')).ask({mode:'chat',natural:true,approved:true,rev:store.inspect().rev,message:'How do I like to work?'})
 a.match((await ask()).reply,/prefer lists/)
 pref.retire(store,store.inspect().rev,event.id)
 a.doesNotMatch((await ask()).reply,/prefer lists/)
})
test('unverified external edits block even a local follow-up',async t=>{
 const {store,ask,calls}=setup(t)
 await ask('What did I promise my sister?')
 fs.appendFileSync(store.live+'/Drafts/'+store.inspect().active+'-draft.md','A new first line.')
 await a.rejects(ask('Which day?'),/STALE_NOTE/)
 a.equal(calls.length,0)
})
