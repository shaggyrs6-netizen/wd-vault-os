"""Separate guest trial. Verify the Part 3 vault before and after."""
from pathlib import Path
import os,json,hashlib,sys,shutil
os.umask(0o077)
home=Path.home()
prior=home/'WD Recall 09'
src=prior/'Sam example/Memory'
base=home/'WD Alpha 1'
root=base/'Sam example/Memory'
vault=root/'Workspace'
def manifest(p):
    assert p.resolve()==p and p.is_dir() and not any(f.is_symlink() for f in p.rglob('*'))
    return {str(f.relative_to(p)):hashlib.sha256(f.read_bytes()).hexdigest() for f in p.rglob('*') if f.is_file()}
import tempfile,subprocess
mode=sys.argv[1]
if mode=='prepare':
    before=manifest(src)
    assert len(before)==84 and len(json.loads((src/'state.json').read_text())['versions'])==7
    base.mkdir(mode=0o700)
    shutil.copytree(src,root)
    assert manifest(root)==before
    print('Verified identical copy',len(before))
    (base/'original.json').write_text(json.dumps(before))
    with (vault/'Knowledge/Objects.md').open('x') as f:f.write('The brass compass is in the cabin.\nThe brass compass is in the boathouse.')
    (base/'start.json').write_text(json.dumps(manifest(root)))
    state=json.loads((root/'state.json').read_text())
    print('Project',state['data']['active'])
    print((vault/'Projects'/(state['data']['active']+'.md')).read_text())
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
    state=json.loads((root/'state.json').read_text())
    project=state['data']['active']
    current=vault/'Projects'/(project+'.md')
    print(current.read_text())
    before=json.loads((base/'start.json').read_text())
    after=manifest(root)
    changed=[k for k in before if before[k]!=after.get(k) and not k.startswith('Workspace/.obsidian/')]
    print('Changed:',changed)
    if mode=='seal':
        assert changed==['Workspace/Projects/'+project+'.md']
        with (base/'owner.md').open('xb') as f:f.write(current.read_bytes())
    else:
        cue=state['data']['projects'][0]['cue']
        assert not state.get('pending') and not state.get('unsent')
        previous=(base/'owner.md').read_bytes()
        assert current.read_bytes()==previous.replace(previous.splitlines()[4],cue.encode(),1)
        for name in ['Home','Where I left off','Focused List']:
            assert cue in (vault/(name+'.md')).read_text()
        assert set(changed)<=set(['Workspace/Projects/'+project+'.md','Workspace/Home.md','Workspace/Where I left off.md','Workspace/Focused List.md','state.json'])
        for k,v in state['versions'].items():assert hashlib.sha256((root/'Recovery'/k/'manifest.json').read_bytes()).hexdigest()==v['hash']
        print('Verified views, owner bytes and',len(state['versions']),'recovery manifests. Prior 84 files unchanged.')
