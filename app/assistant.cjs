const {spawn}=require('node:child_process')
const {ensure,setup}=require('./records.cjs')
function invoke(context,signal,notice){
  return new Promise((resolve,reject)=>{
    const child=spawn('/usr/bin/python',['-IB',__dirname+'/provider.py'],{
      detached:true,stdio:['pipe','pipe','pipe'],cwd:'/tmp',
      env:Object.fromEntries(['HOME','PATH','LANG','USER','LOGNAME','SHELL','XDG_RUNTIME_DIR','TERM'].map(k=>[k,process.env[k]]))
    })
    const abort=()=>{
      if(child.pid)try{process.kill(-child.pid,'SIGKILL')}catch{}
      reject(Error('Stopped'))
    }
    signal.addEventListener('abort',abort,{once:true})
    const timer=setTimeout(abort,120000)
    let body=''
    child.stderr.on('data',chunk=>{if(String(chunk).includes('RETRY'))notice?.('retry')})
    child.stdout.setEncoding('utf8')
    child.stdout.on('data',s=>{body+=s;if(body.length>60000)abort()})
    child.stdin.on('error',()=>{})
    child.on('error',reject)
    child.on('close',code=>{
      signal.removeEventListener('abort',abort)
      clearTimeout(timer)
      if(code===21)return reject(Error('AUTH'))
      if(code===22)return reject(Error('CONNECTION'))
      try{ensure(code===0);resolve(JSON.parse(body))}catch{reject(Error('Unavailable'))}
    })
    child.stdin.end(JSON.stringify(context))
  })
}
function assistant(store,send=invoke){
  const service=require('./service.cjs').session(store,send)
  // Local conversation references are independent of provider history.
  let lastAdvice
  function remember(s,reply){
    lastAdvice={project:s.active,rev:s.rev,reply}
  }
  let lastLookup='',lookup,scope,pending,history=[],revision,offer,options
  function stop(){lastAdvice=null;service.reset();lastLookup='';lookup=null;pending?.abort();history=[];offer=null;options=null}
  async function ask({token,line,rev,approved,message,mode,expanded=false,recall=false,changes=false,natural=false},notice){
    ensure(!pending&&approved===true&&typeof message==='string'&&message.trim()&&message.length<=16000)
    service.invalidate()
    offer=null;options=null
    const s=store.inspect()
    ensure(rev===s.rev)
    if(lastAdvice?.rev!==rev||lastAdvice.project!==s.active||!natural)lastAdvice=null
    ensure(!s.external,'STALE_NOTE')
    if((!natural||mode!=='chat')&&mode!=='discover'&&require('./investigate.cjs').privateOnly.test(message)&&mode!=='plan')throw Error('LOCAL_ONLY')
    const previous=revision===rev?lastLookup:''
    lastLookup=''
    const review=lookup
    lookup=null
    if(mode==='discover'||mode==='excerpt'){
      history=[]
      const notes=require('./discover.cjs')
      if(mode==='discover'){
        lookup=notes.preview(s,message)
        return {local:true,token:lookup.token,matches:lookup.matches.map(({kind,quote})=>({kind,quote}))}
      }
      const x={rev,message,token,line,approved}
      const row=notes.check(s,review,x)
      pending=new AbortController()
      try{
        const result=await send({mode:'excerpt',message,quote:row.quote},pending.signal,notice)
        ensure(!pending.signal.aborted,'Stopped')
        notes.check(store.inspect(),review,x)
        ensure(typeof result.reply==='string'&&result.reply.trim()&&result.reply.length<2000&&!result.update&&!result.changes)
        return {reply:result.reply,sources:[row]}
      }finally{pending=null}
    }
    if(!natural)service.reset()
    const access=JSON.stringify([expanded,recall,natural])
    if(rev!==revision||scope!==access||recall)history=[]
    scope=access
    let sources=[]
    let context={mode,message}
    if(mode==='plan')ensure(s.phase==='setup')
    else{
      ensure(mode==='chat'&&s.phase==='open'&&s.protectedNow)
      if(natural&&!recall&&!changes&&!expanded){
        if(/\b(?:old|earlier|previous|past|once|linked)\b.{0,45}\b(?:wrote|article|writing|essay|piece|post|story)\b|\b(?:didn['’]t I write|did I ever write|where did I write)\b/i.test(message)){
          history=[]
          const p=s.projects.find(p=>p.id===s.active)
          const hits=require('./articles.cjs').search((p.articles||[]).map(({name,body})=>({name,body})),message)
          const sources=hits.map(h=>({kind:h.title+' · '+h.name+' · line '+h.line,quote:h.quote}))
          if(!sources.length){
            // An empty article collection does not rule out previously approved notes.
            const match=require('./recall.cjs').retrieve(s,message,previous)
            if(match?.conflict)return {local:true,reply:'I found different locations in your notes. Which one is current?',sources:match.conflict}
            if(match?.clarify)return {local:true,reply:'Several notes could fit. Which part do you mean?'}
            if(match?.rows?.length)return {local:true,found:true,reply:match.rows.map(r=>r.quote).join('\n'),sources:match.rows.map(({kind,quote})=>({kind,quote}))}
          }
          return {local:true,writing:true,reply:sources.length?sources.map(r=>r.kind+'\n“'+r.quote+'”').join('\n\n'):'I couldn’t find a match in the writing I checked. Choose a few older files to search on this computer.',sources}
        }
        const saved=require('./maintenance.cjs').maintain(store,s,message)
        if(saved){
          history=[]
          if(lastAdvice&&saved.value)lastAdvice.rev=saved.value.rev
          return saved
        }
        const local=service.local(s,message,lastAdvice?.reply)||require('./conversation.cjs').suggest(s,message)||require('./everyday.cjs').suggest(s,message)
        if(local){
          history=[]
          if(local.event){
            offer=local
            return service.review(s,local)
          }
          return local
        }
      }
      const rows=recall?[]:require('./correction.cjs').choices(s,message)
      if(rows.length>1){
        const {randomUUID}=require('node:crypto')
        options={rev,message,items:rows.map(row=>({row,key:randomUUID()}))}
        const question='Which promise to '+rows[0].person+' did you mean?'
        history=[...history,{message,reply:question}].slice(-6);revision=rev
        return {reply:question,choices:options.items.map(({row,key})=>({key,text:row.correction?row.promise+" (original deadline)":row.promise}))}
      }
      const {title,cue}=s.projects.find(p=>p.id===s.active)
      const titleOf=id=>s.projects.find(p=>p.id===id)?.title
      const updates=(s.events||[]).filter(e=>e.focus===s.active||e.pause===s.active).slice(-6)
        .map(e=>({...e,focus:titleOf(e.focus),pause:titleOf(e.pause)}))
      context={...context,profile:s.profile,active:{title,cue},recent:history.slice(-6)}
      if(recall===true){
        sources=require('./intake.cjs').find(s,message)
        context.evidence=sources
        if(!sources.length)return {reply:'No matching evidence found.',sources}
        delete context.active
        context.recent=[]
      }else if(expanded===true){
        context.updates=updates
        context.promises=require('./completion.cjs').ledger(s)
        context.other=s.projects.filter(p=>p.id!==s.active).map(({title,cue,parked,paused})=>({title,cue,parked,paused}))
      }
    }
    if(natural){
      ensure(mode==='chat'&&!expanded&&!recall&&!changes)
      const talk=require('./talk.cjs')
      const local=talk.localAnswer(s,message)
      if(local){history=[];return {...local,local:true}}
      const {retrieve}=require('./recall.cjs')
      const match=retrieve(s,message,previous)
      if(match){
        history=[]
        if(match.conflict)return {local:true,reply:'I found different locations in your notes. Which one is current?',sources:match.conflict}
        if(match.clarify)return {local:true,reply:'Several notes could fit. Which part do you mean?'}
        const payload={mode:'noterecall',message,lines:match.rows.map(r=>r.quote)}
        if(match.previous)payload.previousQuestion=match.previous
        pending=new AbortController()
        try{
          const result=await send(payload,pending.signal,notice)
          ensure(!pending.signal.aborted,'Stopped')
          const live=store.inspect()
          ensure(live.rev===rev&&!live.external&&JSON.stringify(retrieve(live,message,previous))===JSON.stringify(match),'STALE_NOTE')
          ensure(typeof result.reply==='string'&&result.reply.trim()&&result.reply.length<2400&&!result.update&&!result.changes)
          revision=rev
          lastLookup=message
          return {reply:result.reply,found:true,sources:match.rows.map(({kind,quote})=>({kind,quote}))}
        }finally{pending=null}
      }
      context=talk.packet(s,message,history)
      if(s.autoRecall&&!context.evidence.length&&/\b(?:did I ever (?:write|save|record)|is there a note about|what do my notes say about)\b/i.test(message)){
        history=[]
        return {local:true,reply:'I couldn’t find a matching passage in the notes I checked.'}
      }
      if(s.pattern?.on)context.noticeFormat=true
    }
    if(changes===true){
      ensure(mode==='chat'&&!recall&&!expanded)
      context=require('./changes.cjs').packet(s,message)
    }
    if(context.evidence)context.evidence=context.evidence.filter(r=>!r.localOnly)
    if(context.records&&s.thoughts)context.records=context.records.filter(r=>!s.thoughts.some(t=>t.localOnly&&t.id===r.id))
    pending=new AbortController()
    try{
      const result=natural?await service.reason(s,context,pending.signal,notice):await send(context,pending.signal,notice)
      ensure(!pending.signal.aborted&&store.inspect().rev===rev&&!store.inspect().external,'STALE_NOTE')
      if(natural){
        if(result?.intent==='mixed'){
          ensure(typeof result.reply==='string'&&result.reply.length<1500&&!result.update&&!result.changes,'CHECK_CHANGE')
          offer=require('./investigate.cjs').interpret(s,message,result)
          remember(s,result.reply)
          history=[...context.recent,{message:"",reply:result.reply}].slice(-3)
          revision=s.rev
          return service.review(s,offer)
        }
        const outcome=require('./talk.cjs').decide(store,s,message,result)
        if(outcome.offer){
          offer=outcome.offer
          return service.review(s,offer)
        }
        if(context.noticeFormat&&!outcome.value){
          const kind=require('./patterns.cjs').signal(message,result)
          if(kind)outcome.observed=store.run('notice',{rev,approved:true,kind})
        }
        history=[...context.recent,{message,reply:outcome.reply}].slice(-3)
        revision=outcome.value?.rev??outcome.observed?.rev??rev
        remember(outcome.value||outcome.observed||s,outcome.reply)
        return {...outcome,sources:context.evidence}
      }
      if(changes===true){
        if(result.question)return {question:/\b(?:record|id|item)s?\s*#?\d/i.test(result.question)?'Which earlier idea did you mean? Describe it in your own words.':String(result.question).slice(0,500)}
        offer=require('./changes.cjs').prepare(s,result.changes,message)
        return service.review(s,offer)
      }
      if(mode==='chat'){
        let reply=result.reply
        ensure(typeof reply==='string'&&reply.trim()&&reply.length<6000)
        if(recall){
          ensure(result.update===null)
          // Block stale deictic time in summaries. The source panel still shows exact words.
          if(/\b(today|yesterday|tomorrow|tonight|this (morning|afternoon|evening))\b/i.test(reply)){
            reply='The saved wording uses relative dates. Check the original excerpts below before relying on the timing.'
          }
        }
        if(result.update){
          offer=require('./updates.cjs').prepare(s,result.update,message)
          return {...service.review(s,offer),reply}
        }
        ensure(result.update===null)
        history=[...history,{message,reply}].slice(-6);revision=rev
        return {reply,sources}
      }
      if(typeof result?.question==='string'&&result.question.trim())return {question:result.question.slice(0,500)}
      const {person,assistant,style}=result
      let projects=result.projects
      const inbox=Array.isArray(projects)&&(!projects.length||projects.every(p=>p.parked===true))
      if(inbox)projects=[{title:'My inbox',draft:'',cue:'Choose a thought when you’re ready.',parked:false},...projects]
      ensure(Array.isArray(projects)&&projects.length>0&&projects.length<=12)
      ensure(projects[0].parked===false&&projects.every(p=>typeof p.parked==="boolean"&&typeof p.draft==='string'&&message.includes(p.draft)))
      const [{title,draft,cue},...more]=projects
      return {proposal:setup({step:2,person,assistant,style,title,draft,cue,more,source:message,inbox,thoughts:result.thoughts||[]})}
    }finally{pending=null}
  }
  function commit({token,rev,approved,people=false,followup}){
    ensure(offer&&approved===true&&offer.token===token&&offer.rev===rev,'Review this change again.')
    ensure(!offer.preview.people||people===true,'Approve the personal details first.')
    const value=service.commit({token,rev,approved,people,followup})
    if(lastAdvice?.rev===rev&&lastAdvice.project===value.active&&!offer.event.preference){
      lastAdvice.rev=value.rev
      revision=value.rev
    }else{
      lastAdvice=null
      history=[]
    }
    offer=null
    return value
  }
  function select({rev,key}){
    const s=store.inspect()
    ensure(options&&rev===s.rev&&rev===options.rev&&s.protectedNow)
    const item=options.items.find(o=>o.key===key)
    ensure(item)
    offer=require('./correction.cjs').select(s,item.row,options.message)
    const message=options.message
    options=null
    return {message,...service.review(s,offer)}
  }
  async function feedback(x){
    ensure(!pending)
    pending=new AbortController()
    try{
      const result=await service.feedback(x,pending.signal)
      remember(store.inspect(),result.reply)
      return result
    }finally{pending=null}
  }
  return {ask,stop,commit,select,feedback}
}
module.exports={assistant,invoke}
