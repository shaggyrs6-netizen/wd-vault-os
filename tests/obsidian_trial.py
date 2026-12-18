"""Omarchy guest only. Bind the disposable Workspace alone into an offline Obsidian profile."""
from pathlib import Path
import os,sys,json,hashlib,shutil,subprocess,tempfile
os.umask(0o077)
home=Path.home()
base=home/'WD Discovery 08'
old=home/'WD Exception 071/Sam example/Memory'
root=base/'Sam example/Memory'
vault=root/'Workspace'
def manifest(p):
    assert p.is_dir() and p.resolve()==p and not any(f.is_symlink() for f in p.rglob('*'))
    return {str(f.relative_to(p)):hashlib.sha256(f.read_bytes()).hexdigest() for f in p.rglob('*') if f.is_file()}
mode=sys.argv[1]
if mode=='prepare':
    before=manifest(old)
    assert before['state.json'].startswith('81a7ab8c') and len(json.loads((old/'state.json').read_text())['versions'])==7
    base.mkdir(mode=0o700)
    shutil.copytree(old,root)
    assert before==manifest(root)==manifest(old)
    (base/'original.json').write_text(json.dumps(before))
    print('Verified identical copy',len(before))
    assert not (vault/'.obsidian').exists()
    (vault/'Private').mkdir()
    (vault/'Private/Excluded.md').write_text('Grandad had a camera with a false clue EXCLUDED-83.')
    (vault/'Garden.md').write_text('Unrelated gardening entry OMIT-69.')
elif mode=='editor':
    assert not (vault/'.obsidian').exists() and vault.resolve()==vault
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
    before=json.loads((base/'original.json').read_text())
    assert before==manifest(old)
    current=manifest(root)
    assert all(current.get(f)==v for f,v in before.items())
    print('Prior workspace and all copied files unchanged:',len(before))
    new={k:v for k,v in current.items() if k not in before and k.endswith('.md')}
    if mode=='seal':
        assert len(new)==3
        with (base/'after-editor.json').open('x') as f:json.dump(new,f)
    elif mode=='verify':assert new==json.loads((base/'after-editor.json').read_text())
    else:raise ValueError(mode)
    for k,v in new.items(): print(k,v)
