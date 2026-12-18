"""Copy only the isolated Stage 1.3 Sam fixture to a new, private week folder."""
from pathlib import Path
import shutil,hashlib,os,json
os.umask(0o077)
home=Path.home()
src=home/'WD Vault OS Memory 02/Sam example/Memory'
dest=home/'WD Vault OS Week 034'
def fingerprint(root):
    assert root.resolve()==root and not any(p.is_symlink() for p in root.rglob('*'))
    return {str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file()}
before=fingerprint(src)
assert before['state.json'].startswith('8a5ae1e3') and len(json.loads((src/'state.json').read_text())['data']['thoughts'])==13
dest.mkdir(mode=0o700)
shutil.copytree(src,dest/'Sam example/Memory')
assert before==fingerprint(dest/'Sam example/Memory')==fingerprint(src)
(dest/'original.json').write_text(json.dumps(before))
print('Verified identical copy:',len(before),'files.')
