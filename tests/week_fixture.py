"""Separate guest trial. Verify the Part 3 vault before and after."""
from pathlib import Path
import os,json,hashlib,sys,shutil
os.umask(0o077)
home=Path.home()
prior=home/'WD Alpha 1'
src=prior/'Sam example/Memory'
base=home/'WD Everyday'
root=base/'Sam example/Memory'
vault=root/'Workspace'
def manifest(p):
    assert p.resolve()==p and p.is_dir() and not any(f.is_symlink() for f in p.rglob('*'))
    return {str(f.relative_to(p)):hashlib.sha256(f.read_bytes()).hexdigest() for f in p.rglob('*') if f.is_file()}
import tempfile,subprocess
mode=sys.argv[1]
if mode=='prepare':
    before=manifest(src)
    state=json.loads((src/'state.json').read_text())
    assert len(state['versions'])==11 and 'potter' in state['data']['projects'][0]['cue']
    assert not state.get('unsent') and not state.get('pending')
    base.mkdir(mode=0o700)
    shutil.copytree(src,root)
    assert manifest(root)==before
    print('Verified identical copy',len(before))
    (base/'original.json').write_text(json.dumps(before))
else:
    before=json.loads((base/'original.json').read_text())
    assert manifest(src)==before
    state=json.loads((root/'state.json').read_text())
    data=state['data']
    for key,v in state['versions'].items():assert hashlib.sha256((root/'Recovery'/key/'manifest.json').read_bytes()).hexdigest()==v['hash']
    assert not state.get('pending') and not state.get('unsent')
    assert (vault/'Projects'/(data['projects'][0]['id']+'.md')).read_bytes()==(src/'Workspace/Projects'/(data['projects'][0]['id']+'.md')).read_bytes()
    assert len(data['summaries']['day'])==5 and len(data['summaries']['week'])==1
    assert len(set(data['summaries']['week']['2026-12-07']))==len(data['work'])
    print(len(before),'original files unchanged.',len(state['versions']),'verified manifests.',len(data['work']),'activity records.')
    for name in ['Everyday','Writing','Knowledge']:
        print(name,sorted(p.name for p in (vault/name).glob('*.md')))
    if mode=='review':
        print((vault/'Everyday/Week of 2026-12-07.md').read_text().replace('[[Everyday/Activity#','').replace(']]',''))
