import json,hashlib
from pathlib import Path
home=Path.home()
src=home/'WD Vault OS Talk 042/Sam example/Memory'
base=home/'WD Vault OS Willow 05'
root=base/'Sam example/Memory'
old=json.loads((base/'original.json').read_text())
assert old=={str(p.relative_to(src)):hashlib.sha256(p.read_bytes()).hexdigest() for p in src.rglob('*') if p.is_file()}
print('Original unchanged:',len(old),'files')
state=json.loads((root/'state.json').read_text())
previous=json.loads((src/'state.json').read_text())
for k in previous['data']:
    assert previous['data'][k]==state['data'][k]
for key,v in state['versions'].items():
    assert hashlib.sha256((root/'Recovery'/key/'manifest.json').read_bytes()).hexdigest()==v['hash']
print('Original data preserved. Verified manifests:',len(state['versions']))
print((root/'Workspace/Working preferences.md').read_text())
