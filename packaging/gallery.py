"""Separate guest trial. Verify the Part 3 vault before and after."""
from pathlib import Path
import os,json,hashlib,sys,shutil
os.umask(0o077)
home=Path.home()
prior=home/'WD Everyday'
src=prior/'Sam example/Memory'
base=home/'WD Studio Gallery C'
root=base/'Sam example/Memory'
vault=root/'Workspace'
def manifest(p):
    assert p.resolve()==p and p.is_dir() and not any(f.is_symlink() for f in p.rglob('*'))
    return {str(f.relative_to(p)):hashlib.sha256(f.read_bytes()).hexdigest() for f in p.rglob('*') if f.is_file()}
import tempfile,subprocess
mode=sys.argv[1]
if mode=='prepare':
    before=manifest(src)
    base.mkdir(mode=0o700)
    shutil.copytree(src,root,ignore=shutil.ignore_patterns('.obsidian'))
    assert manifest(root)=={k:v for k,v in before.items() if '.obsidian/' not in k}
    (base/'original.json').write_text(json.dumps(before))
    print('Copied Stage 2 without existing editor settings')
    binary=home/'.local/share/wd-studio-alpha'
    slot=json.loads((binary/'installed.json').read_text())['slots'][0]
    code=binary/slot
    subprocess.run(['sha256sum','--quiet','-c','CHECK'],check=True,cwd=code)
    subprocess.run(['unshare','-Urn','node','-e',"""
    const {Store}=require('./app/memory.cjs')
    const s=new Store(process.argv[1]),v=s.inspect()
    if(!v.protectedNow||v.external)throw Error('Check fixture')
    const out=s.run('brand',{approved:true,rev:v.rev})
    require('./app/obsidian.cjs').style(s.live)
    console.log('Home for',out.profile.person,out.versions,'recovery versions')
    """,str(root)],cwd=code,check=True)
    (base/'styled.json').write_text(json.dumps(manifest(vault)))
elif mode=='editor':
    assert vault.resolve()==vault and not (vault/'.obsidian/plugins').exists()
    with tempfile.TemporaryDirectory() as d:
        conf=Path(d)/'.config/obsidian'
        conf.mkdir(parents=True)
        (conf/'obsidian.json').write_text(json.dumps({'vaults':{'fd0a147b965ed008':{'path':'/work/Sam','ts':1,'open':True}}}))
        args=['bwrap','--die-with-parent','--unshare-all','--new-session','--clearenv',
              '--ro-bind','/usr','/usr','--symlink','usr/bin','/bin','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64',
              '--proc','/proc','--dev','/dev','--tmpfs','/dev/shm','--tmpfs','/tmp',
              '--bind',d,'/home/lab','--bind',str(vault),'/work/Sam','--chdir','/home/lab',
              '--dir','/run/display','--ro-bind',os.environ['XDG_RUNTIME_DIR']+'/'+os.environ['WAYLAND_DISPLAY'],'/run/display/wayland-1',
              '--setenv','XDG_RUNTIME_DIR','/run/display','--setenv','WAYLAND_DISPLAY','wayland-1','--setenv','HOME','/home/lab',
              '--setenv','PATH','/usr/bin','--setenv','LANG','C.UTF-8']
        for f in ['fonts','ssl','ca-certificates','pki','passwd','group','localtime','os-release']:
            if Path('/etc',f).exists():args+=['--ro-bind','/etc/'+f,'/etc/'+f]
        subprocess.run(args+['/bin/sh','-ec','test ! -e /gate && test ! -e /auth && test "$(ls /sys/class/net 2>/dev/null || true)" = "" && echo "Isolated editor, no gate or login"; exec /usr/bin/obsidian --ozone-platform=wayland --disable-gpu --disable-background-networking'],check=True)
else:
    assert manifest(src)==json.loads((base/'original.json').read_text())
    md=lambda data:{k:v for k,v in data.items() if k.endswith('.md')}
    assert md(manifest(vault))==md(json.loads((base/'styled.json').read_text()))
    print('Original unchanged. Verified',len(md(manifest(vault))),'Markdown files after opening.')
