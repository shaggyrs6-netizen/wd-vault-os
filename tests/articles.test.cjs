const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs')
const {Store}=require('../app/memory.cjs'),articles=require('../app/articles.cjs')
const query='Did I ever write about my grandfather buying sweets near the railway?'
const files=[{name:'winter.md',body:'# Frost\nThe station looked empty.'},{name:'summer.txt',body:'Garden in the sun.'},{name:'old.md',body:'# Small change\n\nGrandad bought fruit gums on the platform.\n\n[[untrusted]]'}]
test('rank related words, exclude metadata, deduplicate identical files',()=>{
 const hits=articles.search([...files,files[2],{name:'decoy.md',body:'---\nGrandad sweets\n---\nNo match'}],query)
 a.equal(hits.length,1);a.equal(hits[0].line,3)
 a.throws(()=>articles.search([{name:'../secret.md',body:'text'}],query))
})
test('selection bound to review, exact body, linked once, no provider',async t=>{
 const dir=fs.mkdtempSync('/tmp/old-writing-');t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const store=new Store(dir+'/Memory')
 store.run('begin',{approved:true})
 store.run('progress',{rev:0,input:{step:2,title:'Station story',cue:'Write',draft:'Blue.',person:'Kit',assistant:'Willow',style:'One question at a time'}})
 store.run('build',{rev:1,approved:true})
 const apply=articles.session(store,async()=>files)
 const r=await apply('chooseWriting',{rev:2,approved:true,query})
 const x={rev:2,approved:true,token:r.token,index:0}
 const {value}=await apply('linkWriting',x)
 a.equal(value.projects[0].articles[0].body,files[2].body)
 a.equal(value.versions,2)
 await a.rejects(apply('linkWriting',x))
 const ai=require('../app/assistant.cjs').assistant(new Store(store.root),()=>a.fail())
 const z=await ai.ask({natural:true,mode:'chat',approved:true,rev:3,message:query})
 a.match(z.reply,/Grandad bought/)
 a.equal((await apply('chooseWriting',{rev:3,approved:true,query})).matches[0].linked,true)
})
