const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs')
const {Store}=require('../app/memory.cjs'),{session}=require('../app/places.cjs')
for(const separate of [false,true])test(separate?'Independent draft survives saving old note':'Answered question does not hide next step on return',async()=>{
 const root=fs.mkdtempSync('/tmp/willow-chris-')+'/Memory'
 const s=new Store(root),query='What did I write about the old pier?'
 s.run('begin',{approved:true})
 s.run('progress',{rev:0,input:{step:2,title:'Cards',draft:'Stars',cue:'Pick paper',person:'Chris',assistant:'Willow',style:'Short answers first'}})
 s.run('build',{rev:1,approved:true,layout:3,wired:true})
 s.run('protect',{rev:2,text:query,expected:''})
 const act=session(s,()=>assert.fail(),async ({op})=>({status:{places:[{}]},search:{rows:[{quote:'The old pier',label:'Photo',ref:'source'}]},check:{verified:true}})[op])
 await act({op:'auto',query,rev:2})
 const offer=await act({op:'preview',kind:'keep',ref:'source',rev:2})
 if(separate)s.run('protect',{rev:2,text:'New idea',expected:query})
 await act({op:'keep',rev:2,approved:true,title:'Photos',cue:'Choose three',...offer})
 const r=new Store(root).inspect()
 assert.equal(r.unsent,separate?'New idea':'')
 assert.equal(r.protectedNow,true)
})
