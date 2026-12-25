"""Trusted chooser broker. Never accept a path from the renderer."""
import os, stat, json, hashlib, secrets, re, tempfile, subprocess
from pathlib import Path
from contextlib import contextmanager

DENY={'node_modules','backup','backups','recovery','credentials','secrets','passwords','keys','trash','templates','__pycache__'}
def valid(n):
    return (0<len(n.encode())<=240 and not n.startswith('.') and n.casefold() not in DENY
            and not re.search(r'[\x00-\x1f\x7f/\\\u202a-\u202e\u2066-\u2069]',n)
            and not re.search(r'(?i)(password|credential|secret|api[ _-]?key|private[ _-]?key)',n))
def check(ok):
    if not ok: raise ValueError('Unavailable')
def identity(st):return [st.st_dev,st.st_ino]
flags=os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK
@contextmanager
def folder(path):
    parts=Path(path).parts
    check(len(parts)>1 and parts[0]=='/' and all(map(valid,parts[1:])))
    fd=os.open('/',flags|os.O_DIRECTORY)
    try:
        for part in parts[1:]:
            child=os.open(part,flags|os.O_DIRECTORY,dir_fd=fd)
            os.close(fd)
            fd=child
        yield fd
    finally:os.close(fd)

def files(fd):
    dev=os.fstat(fd).st_dev
    with os.scandir(fd) as items:
        for i,e in enumerate(items):
            check(i<10000)
            if not valid(e.name):continue
            st=e.stat(follow_symlinks=False)
            if st.st_dev!=dev:continue
            if stat.S_ISDIR(st.st_mode):yield e.name,st,True
            elif stat.S_ISREG(st.st_mode) and st.st_nlink==1 and e.name.lower().endswith(('.md','.txt')):
                yield e.name,st,False

def words(s):
    aliases={'photography':'photo','photograph':'photo','photos':'photo','pictures':'photo','photographs':'photo','walking':'walk','stroll':'walk','earlier':'','previously':''}
    return {aliases.get(w,w.rstrip('s')) for w in re.findall(r'\w{3,}',s.casefold()) if w not in
            'earlier previously old notes about find remember tell where when what have there that from would could should with this your something previously ever wrote writing look through please'.split()}

class Places:
    def __init__(self,profile,code):
        self.file=profile/'places-v1.json'
        self.code=code
        self.pending={}
        self.hits={}
        self.grants=json.loads(self.file.read_text()) if self.file.is_file() else {}
    def commit(self,grants):
        with tempfile.NamedTemporaryFile(dir=self.file.parent,mode='w',delete=False) as f:
            json.dump(grants,f)
            f.flush()
            os.fsync(f.fileno())
        os.replace(f.name,self.file)
        self.grants=grants
        self.hits={}
    def choose(self):
        p=subprocess.run(['/usr/bin/python','-IB',str(self.code/'app/pick.py'),'folder'],
                         stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,timeout=300,check=True)
        return json.loads(p.stdout)
    def inventory(self,path):
        check(Path(path).parts[1] not in ('sys','dev','proc','etc','usr','boot','root','var'))
        self.pending={}
        rows=[]
        todo=[(Path(path),None)]
        while todo:
            p,expected=todo.pop()
            check(len(rows)<512 and len(todo)<512)
            with folder(p) as fd:
                key=identity(os.fstat(fd))
                check(expected is None or key==expected)
                count=0
                for name,st,directory in files(fd):
                    if directory:todo.append((p/name,identity(st)))
                    else:count+=1
                token=secrets.token_hex(16)
                self.pending[token]=dict(path=str(p),key=key)
                rows.append(dict(id=token,name=str(p.relative_to(Path(path).parent)),count=count))
        return dict(rows=sorted(rows,key=lambda row:row["name"].casefold()))
    def status(self):
        rows=[]
        for token,item in self.grants.items():
            try:
                with folder(item['path']) as fd:ok=identity(os.fstat(fd))==item['key']
            except (ValueError,OSError):ok=False
            rows.append(dict(id=token,name=item['path'],available=ok,paused=item['paused'],manual=item['manual']))
        return dict(places=rows)
    def read(self,token,name):
        g=self.grants[token]
        check(not g['paused'] and valid(name))
        with folder(g['path']) as fd:
            check(identity(os.fstat(fd))==g['key'])
            with os.fdopen(os.open(name,flags,dir_fd=fd),'rb') as f:
                st=os.fstat(f.fileno())
                check(stat.S_ISREG(st.st_mode) and st.st_nlink==1 and st.st_dev==g['key'][0] and st.st_size<=262144)
                raw=f.read(262145)
                check(len(raw)==st.st_size and b'\0' not in raw)
                return raw.decode('utf-8-sig'),hashlib.sha256(raw).hexdigest()
    def search(self,query,auto):
        self.hits={}
        keys=words(query)
        if not keys and query.strip():return dict(rows=[],count=0,skips=0)
        hits=[]
        count=skips=size=0
        for token,g in self.grants.items():
            if g['paused'] or (auto and g['manual']):continue
            try:
                with folder(g['path']) as fd:
                    check(identity(os.fstat(fd))==g['key'])
                    names=[n for n,st,d in files(fd) if not d]
            except (ValueError,OSError):
                skips+=1
                continue
            for name in sorted(names):
                if count>=4000 or size>=32*1024*1024:
                    skips+=1
                    break
                try:body,digest=self.read(token,name)
                except (OSError,ValueError):
                    skips+=1
                    continue
                count+=1
                size+=len(body.encode())
                lines=body.splitlines()
                front=bool(lines and lines[0].strip()=='---')
                code=False
                best=None
                for line,s in enumerate(lines,1):
                    if front:
                        if line>1 and s.strip()=='---':front=False
                        continue
                    if s.strip().startswith(('```','~~~')):code=not code;continue
                    if code or not s.strip() or len(s)>1200 or s.startswith('#'):continue
                    if re.search(r'(?i)\b(password|api[_ -]?key|access[_ -]?token|bearer|private key)\b|sk-[a-zA-Z0-9_-]{16,}',s):continue
                    score=len(words(s)&keys)*2+len(words(Path(name).stem)&keys)
                    if keys and score<(4 if auto else 1):continue
                    if not best or score>best[0]:best=(score,line,s)
                if not best:continue
                score,line,s=best
                if digest in g.get('hidden',[]):continue
                hits.append((score,token,name,line,s,digest))
        rows=[]
        seen={}
        for score,token,name,line,s,digest in sorted(hits,reverse=True):
            label=Path(self.grants[token]['path']).name+'/'+name+' · line '+str(line)
            if digest in seen:
                if len(seen[digest]['copies'])<5:seen[digest]['copies'].append(label)
                continue
            if len(rows)>=3:continue
            ref=secrets.token_hex(16)
            self.hits[ref]=(token,name,digest)
            seen[digest]=dict(ref=ref,quote=s,label=label,copies=[])
            rows.append(seen[digest])
        return dict(rows=rows,count=count,skips=skips)
    def act(self,x):
        op=x['op']
        if op=='choose':
            self.pending={}
            path=self.choose()
            return self.inventory(path) if path else dict(cancel=True)
        if op=='search':return self.search(x['query'][:2000],x.get('auto',False))
        if op=='check':
            token,n,h=self.hits[x['ref']]
            check(self.read(token,n)[1]==h)
            return {'verified':True}
        grants=dict(self.grants)
        if op=='allow':
            check(0<len(x['ids'])<=128)
            for token in x['ids']:
                g=self.pending[token]
                if not any(a['key']==g['key'] for a in grants.values()):
                    grants[token]=dict(**g,paused=False,manual=x.get('manual',True))
            self.pending={}
        elif op=='hide':
            token,n,h=self.hits[x['ref']]
            grants[token]=dict(grants[token],hidden=grants[token].get('hidden',[])+[h])
        elif op=='disconnect':grants.pop(x['id'])
        elif op in ('paused','manual'):
            g=grants[x['id']]
            grants[x['id']]=dict(g,**{op:not g[op]})
        elif op=='status':return self.status()
        else:raise ValueError()
        self.commit(grants)
        return self.status()
