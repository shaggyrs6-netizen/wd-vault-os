import json,hashlib
from pathlib import Path
home=Path.home()
src=home/'WD Vault OS Willow 05/Sam example/Memory'
base=home/'WD Vault OS Willow 06'
root=base/'Sam example/Memory'
old=json.loads((base/'original.json').read_text())
assert old=={str(p.relative_to(src)):hashlib.sha256(p.read_bytes()).hexdigest() for p in src.rglob('*') if p.is_file()}
print('Original unchanged:',len(old),'files')
state=json.loads((root/'state.json').read_text())
previous=json.loads((src/'state.json').read_text())
for k in previous['data']:
    if k not in ("preferences","projects"): assert previous['data'][k]==state['data'][k]
for key,v in state['versions'].items():
    assert hashlib.sha256((root/'Recovery'/key/'manifest.json').read_bytes()).hexdigest()==v['hash']
print('Original data preserved. Verified manifests:',len(state['versions']))
print((root/'Workspace/Working preferences.md').read_text())
a,b=previous['data'],state['data']
assert a['preferences']==b['preferences'][:-1]
assert b['preferences'][-1]['key']=='communication' and not b['preferences'][-1]['project']
assert [(p['id'],p['draft'],p['cue']) for p in a['projects']]==[(p['id'],p['draft'],p['cue']) for p in b['projects']]
assert 'samples' not in state
print('Content preserved. One new preference. No remaining tally.')
