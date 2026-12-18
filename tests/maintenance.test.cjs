const test=require('node:test'),a=require('node:assert/strict'),fs=require('node:fs')
const {desktop}=require('../app/service.cjs')
const {Store}=require('../app/memory.cjs')
const line='I finished the station scene. I decided to keep the station scene short. Next I will edit the station ending.'
function fixture(t){
 const dir=fs.mkdtempSync('/tmp/wd-maintain-')
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const store=new Store(dir+'/Memory')
 store.run('begin',{approved:true})
 store.run('progress',{rev:0,input:{step:2,title:'Station story',cue:'Write the first sentence',draft:'Blue bag.',person:'Kit',assistant:'Willow',style:'One question at a time'}})
 store.run('build',{rev:1,approved:true})
 const {ai,handle}=desktop(store.root,()=>a.fail('unexpected network'))
 const ask=message=>ai.ask({mode:'chat',natural:true,approved:true,rev:store.inspect().rev,message})
 const toggle=enabled=>handle('maintenancePermission',{enabled,project:store.inspect().active,approved:true,rev:store.inspect().rev})
 return {store,handle,ask,toggle}
}
test('one grant, one version, all views, undo survives restart',async t=>{
 const {store,ask,toggle}=fixture(t)
 toggle(true)
 const v=(await ask(line)).value
 a.equal(v.versions,2);a.equal(v.receipt.outcome,'verified')
 for(const name of ['Projects/'+v.active,'Focused List','Where I left off','Home'])a.match(fs.readFileSync(store.live+'/'+name+'.md','utf8'),/station ending/)
 a.match(fs.readFileSync(store.live+'/Projects/'+v.active+'.md','utf8'),/finished the station/)
 a.equal(v.projects[0].draft,'Blue bag.')
 const {handle}=desktop(store.root)
 const undo=handle('undoMaintenance',{rev:v.rev,approved:true}).value
 a.equal(undo.projects[0].cue,'Write the first sentence')
 a.equal(undo.versions,3)
 a.ok(!undo.canUndoMaintenance)
 a.doesNotMatch((await ask('What did I get done?')).reply,/finished the station/)
 a.throws(()=>handle('undoMaintenance',{rev:v.rev,approved:true}))
})
test('narrow grant is independent, revocable and ends on switch',async t=>{
 const {store,ask,toggle}=fixture(t)
 store.run('stepPermission',{rev:2,approved:true,enabled:true})
 a.ok(!(await ask(line)).value)
 toggle(true);toggle(false)
 a.ok(!(await ask(line)).value)
 toggle(true)
 const v=store.run('add',{approved:true,rev:store.inspect().rev,input:{title:'New',draft:'',cue:'Plan'}})
 a.equal(v.maintenance,false)
})
test('vague and sensitive messages are excluded',t=>{
 const {store}=fixture(t),plan=require('../app/maintenance.cjs').plan
 for(const text of ['I finished the station scene?','I will email the station.','Maybe I finished the station scene.','I finished the menu.','I decided to delete the station scene.','I finished the station scene. Do not save it.'])a.equal(plan(store.inspect(),text),undefined)
})
