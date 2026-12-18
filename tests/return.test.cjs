const test=require('node:test'),a=require('node:assert/strict'),{welcome}=require('../app/return.cjs')
test('a saved first thought is quoted without inventing outstanding commitments',()=>{
 const p={id:'a',title:'My first thought',cue:'Continue writing your first thought.',draft:'I promised Bea a draft by Monday. Next I will choose five photos.'}
 const read=()=>welcome({...s,projects:[p],journal:[],events:[]},new Date(2026,11,19,8))
 a.equal(read().context,'I promised Bea a draft by Monday.')
 a.equal(read().cue,'Next I will choose five photos.')
 a.deepEqual(read().promises,[])
 const answer=require('../app/investigate.cjs').investigate({...s,projects:[p],journal:[],events:[]},"I'm a bit lost. Can you remind me what we're working on?")
 a.equal(answer.local,true)
 a.match(answer.reply,/five photos/)
 p.draft='Next I will print. I changed my mind.'
 a.equal(read().cue,'')
 a.equal(read().context,p.draft)
 p.cue='Call the printer.'
 a.equal(read().cue,p.cue)
 a.equal(read().context,'')
})
const s={phase:'open',protectedNow:true,profile:{person:'Kit'},active:'a',projects:[{id:'a',title:'Kit',cue:'Next I will edit the ending.'},{id:'b',title:'Other'}],
 journal:[{mixed:true,project:'a',recorded:new Date(2026,11,31,22).toISOString(),changes:[{action:'progress',text:'I finished the scene.'}]},{project:'a',mixed:true,undone:true,changes:[{action:'progress',text:'Withdrawn'}]}],
 events:[{focus:'a',person:'A',promise:'One'},{focus:'b',person:'B',promise:'Two'},{focus:null,person:'C',promise:'Three'},{completed:3,person:'C',evidence:'Done'}]}
test('local day rollover, active scope, no withdrawn work',()=>{
 const v=welcome(s,new Date(2027,0,1,8))
 a.equal(v.greeting,'Good morning, Kit.')
 a.equal(v.progress.label,'Yesterday')
 a.equal(v.progress.text,'I finished the scene.')
 a.equal(v.cue,'Edit the ending.')
 a.deepEqual(v.promises.map(r=>r.promise),['One'])
 a.equal(welcome(s,new Date(2027,0,4,19)).progress.label,'Previously')
})
test('no welcome on missing protection or changed files',()=>{
 for(const x of [{external:{}},{protectedNow:false},{phase:'pending'}])a.equal(welcome({...s,...x}),undefined)
})
