const test=require('node:test'),a=require('node:assert/strict')
const {assistant}=require('../app/assistant.cjs'),{Store}=require('../app/memory.cjs')
const fs=require('node:fs')
function start(t){
 const d=fs.mkdtempSync('/tmp/wd-foundation-')
 t.after(()=>fs.rmSync(d,{recursive:true,force:true}))
 const s=new Store(d+'/notes')
 s.run('begin',{approved:true})
 return s
}
const text='The bell rang twice. A second idea.'
const plan={source:text,step:2,person:'Jo',assistant:'Willow',style:'Short answers first',title:'Letter',cue:'Write',draft:'The bell rang twice.',more:[{title:'Other idea',cue:'Think',draft:'A second idea.',parked:true}]}
test('unfinished text survives reopening, stale edits refused, no note created',t=>{
 const s=start(t)
 const x={rev:0,text,expected:''}
 s.run('protect',x)
 a.equal(new Store(s.root).inspect().unsent,text)
 a.throws(()=>s.run('protect',{...x,text:'stale'}))
 a.ok(!fs.existsSync(s.live))
})
for(const keepSource of [false,true])test('original note approval '+keepSource,t=>{
 const s=start(t)
 s.run('progress',{rev:0,input:plan})
 const result=s.run('build',{rev:1,approved:true,keepSource})
 a.ok(result.protectedNow)
 const path=s.live+'/First thought.md'
 a.equal(fs.existsSync(path),keepSource)
 if(keepSource)a.equal(fs.readFileSync(path,'utf8'),text)
})
test('narrow context excludes other projects, expanded history and unsent text',async t=>{
 const s=start(t)
 s.run('progress',{rev:0,input:plan})
 s.run('build',{rev:1,approved:true,keepSource:true})
 s.run('protect',{rev:2,text:'unshared',expected:''})
 const calls=[],ai=assistant(s,async c=>{calls.push(c);return {reply:'test',update:null}})
 for(const expanded of [true,false])await ai.ask({rev:2,mode:'chat',approved:true,message:'Hello',expanded})
 a.equal(calls[0].other.length,1)
 a.deepEqual(calls[1].recent,[])
 a.doesNotMatch(JSON.stringify(calls[1]),/unshared|Other idea|second idea|promises|updates/)
})
