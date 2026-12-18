"""Separate guest trial. Verify the Part 3 vault before and after."""
from pathlib import Path
import os,json,hashlib,sys,shutil
os.umask(0o077)
home=Path.home()
prior=home/'WD Discovery 08'
src=prior/'Sam example/Memory'
base=home/'WD Recall 09'
root=base/'Sam example/Memory'
vault=root/'Workspace'
def manifest(p):
    assert p.resolve()==p and p.is_dir() and not any(f.is_symlink() for f in p.rglob('*'))
    return {str(f.relative_to(p)):hashlib.sha256(f.read_bytes()).hexdigest() for f in p.rglob('*') if f.is_file()}
if sys.argv[1]=='prepare':
    before=manifest(src)
    for name,digest in json.loads((prior/'after-editor.json').read_text()).items():assert before[name]==digest
    base.mkdir(mode=0o700)
    shutil.copytree(src,root)
    assert manifest(root)==before
    print('Identical copy',len(before),'files')
    (base/'original.json').write_text(json.dumps(before))
    notes={
    'Knowledge/Family/Tuesday call.md':"Correction from Dad: Grandad's camera has moved from the loft to the oak desk in the study, in drawer Finch 83.\nThe telephone code is OMIT-401.",
    'Writing/Cornwall/Tides.md':"Grandad photographed the harbour workers mending nets at daybreak beside the yellow winch.\nMy memoir opens with a dawn walk past the netmakers at Porthleven.",
    'Projects/Portraits/Ideas.md':"My photography series could follow the netmakers at Porthleven through one working day.",
    'Projects/Train set/Workshop.md':"A miniature camera for the railway layout has serial OMIT-rail.",
    'Knowledge/Private/Diary.md':"Dad says Grandad left his camera at EXCLUDED-99 by the harbour. The memoir and photography meet at Porthleven."
    }
    for name,body in notes.items():
        p=vault/name
        p.parent.mkdir(parents=True,exist_ok=True)
        with p.open('x') as f:f.write(body+'\n')
    (base/'fixture.json').write_text(json.dumps(manifest(root)))
else:
    before=json.loads((base/'original.json').read_text())
    assert manifest(src)==before
    fixture=json.loads((base/'fixture.json').read_text())
    current=manifest(root)
    assert set(current)==set(fixture)
    assert [k for k in current if current[k]!=fixture[k]]==['state.json']
    a=json.loads((src/'state.json').read_text())
    b=json.loads((root/'state.json').read_text())
    assert b.pop('autoRecall') is True
    assert b.pop('rev')>a.pop('rev') and a==b
    print('Original unchanged',len(before),'files. Test workspace',len(current),'files.')
    print('Only automatic recall permission and revision changed. All notes and recovery files unchanged.')
