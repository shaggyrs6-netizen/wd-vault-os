"""Read-only verification of both the original and the fictional week."""
import json,hashlib
from pathlib import Path
home=Path.home()
week=home/'WD Vault OS Talk 042'
src=home/'WD Vault OS Week 034/Sam example/Memory'
old=json.loads((week/'original.json').read_text())
assert old=={str(p.relative_to(src)):hashlib.sha256(p.read_bytes()).hexdigest() for p in src.rglob('*') if p.is_file()}
print('Original Sam unchanged:',len(old),'files')
root=week/'Sam example/Memory'
state=json.loads((root/'state.json').read_text())
assert len(state['versions'])==10 and len(state['data']['journal'])==6
for key,v in state['versions'].items():
    assert hashlib.sha256((root/'Recovery'/key/'manifest.json').read_bytes()).hexdigest()==v['hash']
workspace=root/'Workspace'
assert all(hashlib.sha256(p.read_bytes()).hexdigest()==old[str(p.relative_to(root))] for p in (workspace/'Drafts').glob('*.md') if str(p.relative_to(root)) in old)
assert (workspace/'First thought.md').read_bytes()==(src/'Workspace/First thought.md').read_bytes()
print('First thought and existing draft hashes match. Ten recovery manifests verified.')
print((workspace/'Promises.md').read_text())
print((workspace/'Focused List.md').read_text())
