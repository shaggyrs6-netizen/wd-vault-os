const test=require('node:test'),a=require('node:assert/strict')
const {Store}=require('../app/memory.cjs'),{assistant}=require('../app/assistant.cjs'),{undo}=require('../app/talk.cjs'),fs=require('node:fs')
function fixture(t){
 const dir=fs.mkdtempSync('/tmp/wd-talk-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const s=new Store(dir+'/vault')
 s.run('begin',{approved:true})
 const input={person:'Jules',assistant:'Lark',title:'Garden',cue:'Find seeds',draft:'Private draft',style:'Short answers first',step:2,source:'Private draft. I promised Tom the seeds. Ask Lily.',more:[],thoughts:[{kind:'Promise',person:'Tom',quote:'I promised Tom the seeds.'},{kind:'People',person:'Lily',quote:'Ask Lily.'}]}
 s.run('progress',{rev:0,input})
 s.run('build',{rev:1,approved:true,allowPeople:true})
 return s
}
const request=(s,message)=>({rev:s.inspect().rev,mode:'chat',approved:true,natural:true,message})
const prefs=require('../app/preferences.cjs'),talk=require('../app/talk.cjs')
const text="I dislike competitions but I want to enter my sister’s show because she asked."
const topic="my sister's show"
const result={intent:'exception',topic,reply:'Ask which plants she wants.'}
const query="How do I prepare for my sister’s show?"
test('occasion needs approval, survives restart, stays local to subject and project',async t=>{
 const s=fixture(t)
 const ai=assistant(s,async()=>result)
 const initial=s.inspect(),r=await ai.ask(request(s,text))
 a.equal(r.preview.exception,true)
 a.deepEqual(s.inspect(),initial)
 a.throws(()=>ai.commit({rev:initial.rev,token:r.token,approved:false}))
 const saved=ai.commit({rev:initial.rev,token:r.token,approved:true})
 const next=new Store(s.root).inspect()
 a.deepEqual(saved,next)
 a.equal(next.versions,initial.versions+1)
 a.deepEqual(next.projects,initial.projects)
 a.equal(talk.packet(next,query,[]).preferences[0].words,text)
 for(const message of ['A show?','My brother’s show','My sister’s wedding','What about my sister’s showroom?'])a.deepEqual(talk.packet(next,message,[]).preferences,[])
 a.deepEqual(prefs.forChat({...next,active:'elsewhere'},query),[])
 a.deepEqual(prefs.forChat(prefs.retire(s,saved.rev,saved.preferences[0].id),query),[])
})
test('ignore invented topics, questions, uncertainty, storage vetoes and ordinary preference key injection',t=>{
 const s=fixture(t),current=s.inspect()
 for(const phrase of [text+'?',text+' Do not remember this.',text+' Maybe.',text+' I am not sure.'])a.ok(!talk.decide(s,current,phrase,result).offer)
 for(const label of ['show','my cousin’s show','my sister’s','my sister’s sh',''])a.ok(!talk.decide(s,current,text,{...result,topic:label}).offer)
 a.ok(!talk.decide(s,current,text,{...result,intent:'preference',key:'exception',scope:'general'}).offer)
})
test('declined review cannot be replayed or recalled',async t=>{
 const s=fixture(t),before=s.inspect(),ai=assistant(s,async()=>result)
 const proposal=await ai.ask(request(s,text))
 ai.stop()
 a.throws(()=>ai.commit({rev:before.rev,approved:true,token:proposal.token}))
 a.deepEqual(s.inspect(),before)
})
