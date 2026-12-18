'use strict'
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto')
function home(data,files,label){
 const current=data.projects.find(p=>p.id===data.active)
 const title=label(current.title),name=label(data.profile.person)
 const recent=Object.keys(files).filter(k=>k.startsWith('Everyday/Week of ')).sort().at(-1)
 const link=(file,alias)=>'[['+file+'|'+alias+']]'
 const cards=[
  ['memoir','Your projects',link('Focused List','Focused List'),'See what’s active and where to pick up.'],
  ['beach','Your words',link('Drafts/'+current.id+'-draft','Open your draft'),'Continue writing in your own voice.'],
  ['plants','Your week',recent?link(recent.slice(0,-3),'Weekly review'):files['Everyday/Activity.md']?link('Everyday/Activity','Recent work'):link('My assistant','Working together'),recent?'Decisions, lessons and ideas worth keeping.':'See how your memory is taking shape.']
 ]
 const paths=cards.map(([kind,tag,url,description])=>'> > [!'+kind+'] '+tag+'\n> > '+url+'\n> >\n> > '+description).join('\n>\n')
 const links=['About me','My assistant','Working preferences','Promises','People','Everyday/Activity','Next steps','My memory','Where I left off'].filter(k=>files[k+'.md']).map(k=>link(k,k.split('/').pop()))
 const projects=data.projects.filter(p=>p.id!==current.id&&!p.inbox).map(p=>'- '+link('Projects/'+p.id,label(p.title))+(p.parked?' · Parked':' · '+label(p.cue)))
 const discoveries=Object.keys(files).filter(k=>/^(Writing\/Seed|Knowledge\/Source|Everyday\/(Lesson|Handover|Daily)) /.test(k)).sort().reverse().slice(0,12).map(k=>'- '+link(k.slice(0,-3),k.split('/').pop().slice(0,-3).replace(/ [a-f0-9-]{12}$/,'')))
 return '---\ncssclasses: [wd-home]\n---\n\n> [!brand] Wired Differently   /   Vault OS\n\n> [!coast] Welcome back'+(name?', '+name:'')+'.\n> **'+title+'**\n>\n> '+label(current.cue)+'\n>\n> '+link('Projects/'+current.id,'Continue project  →')+'\n\n## Your workspace\n\n> [!paths]\n'+paths+'\n\n## Explore\n\n> [!explore]\n> '+links.join(' ')+'\n\n'+(projects.length?'## More projects\n\n'+projects.join('\n')+'\n\n':'')+(discoveries.length?'## From your notes\n\n'+discoveries.join('\n')+'\n':'')
}
function style(vault){
 if(fs.realpathSync(vault)!==vault)throw Error('Check the vault location.')
 const cfg=path.join(vault,'.obsidian')
 if(fs.existsSync(cfg))throw Error('This vault already has Obsidian settings. They have been left alone.')
 const tmp=path.join(vault,'.wd-look-'+randomUUID())
 fs.mkdirSync(tmp,{mode:0o700});fs.mkdirSync(path.join(tmp,'snippets'))
 const save=(f,obj)=>fs.writeFileSync(path.join(tmp,f+'.json'),JSON.stringify(obj,null,2),{flag:'wx',mode:0o600})
 const svg=fs.readFileSync(path.join(__dirname,'coast.svg')).toString('base64')
 fs.writeFileSync(path.join(tmp,'snippets/WD.css'),fs.readFileSync(path.join(__dirname,'obsidian.css'),'utf8').replaceAll('COAST','data:image/svg+xml;base64,'+svg),{flag:'wx'})
 save('app',{showInlineTitle:false,propertiesInDocument:'hidden',defaultViewMode:'preview',readableLineLength:true})
 save('appearance',{theme:'obsidian',accentColor:'#bea1ff',baseFontSize:17,enabledCssSnippets:['WD']})
 const groups=[['Projects/','ac8bff'],['Everyday/','66dcc9'],['Knowledge/','74c8ff'],['Writing/','fbab99'],['Drafts/','ffc776'],['Home','fff3c6']]
 save('graph',{colorGroups:groups.map(([p,c])=>({query:'path:"'+p+'"',color:{a:1,rgb:parseInt(c,16)}})),nodeSizeMultiplier:1.08,lineSizeMultiplier:1.1,textFadeMultiplier:-0.6,showOrphans:true,centerStrength:0.45,repelStrength:14,linkDistance:145,linkStrength:0.9,scale:0.84,close:true})
 const id=()=>randomUUID().replaceAll('-','').slice(0,16)
 const tabs=['Home','Focused List','Graph'].map(t=>({id:id(),type:'leaf',state:{type:t==='Graph'?'graph':'markdown',state:t==='Graph'?{}:{file:t+'.md',mode:'preview',source:false},title:t}}))
 save('workspace',{main:{id:id(),type:'split',direction:'vertical',children:[{id:id(),type:'tabs',children:tabs,currentTab:0}]},active:tabs[0].id,lastOpenFiles:[]})
 if(fs.existsSync(cfg))throw Error('Obsidian settings changed. Please check the vault.')
 fs.renameSync(tmp,cfg)
}
function request(action){
 return new Promise((resolve,reject)=>{
   const socket=require('node:net').createConnection('/choose-writing')
   let result=''
   socket.once('connect',()=>socket.write(action+'\n'))
   socket.on('data',chunk=>{result+=chunk})
   socket.once('error',reject)
   socket.once('end',()=>resolve(result||'failed'))
 })
}
module.exports={style,home,request}
