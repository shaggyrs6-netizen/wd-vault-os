import json,hashlib
from pathlib import Path
home=Path.home()
src=home/'WD Comparison 06 s/Memory'
base=home/'WD Exception 071'
root=base/'Sam example/Memory'
old=json.loads((base/'original.json').read_text())
assert old=={str(p.relative_to(src)):hashlib.sha256(p.read_bytes()).hexdigest() for p in src.rglob('*') if p.is_file()}
print('Part 6 original unchanged:',len(old),'files')
state=json.loads((root/'state.json').read_text())
previous=json.loads((src/'state.json').read_text())
a,b=previous['data'],state['data']
event=b['preferences'][-1]
assert event['key']=='exception' and event['project']==a['active'] and event['prior']==None
assert a=={**b,'preferences':b['preferences'][:-1]}
assert not state.get('unsent') and not state.get('pending')
assert event['text'] in (root/'Workspace/Working preferences.md').read_text()
for key,v in state['versions'].items():
    assert hashlib.sha256((root/'Recovery'/key/'manifest.json').read_bytes()).hexdigest()==v['hash']
assert len(state['versions'])==len(previous['versions'])+1
print('All prior data intact. Verified manifests:',len(state['versions']))
print('Only addition:',event['topic'],event['text'])
