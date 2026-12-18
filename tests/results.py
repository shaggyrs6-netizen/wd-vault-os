import sys,json,hashlib
from pathlib import Path
for i in sys.argv[1] or '1234':
    question=None
    for key in 'snc':
        root=Path.home()/('WD Comparison 06 '+key)
        files=list(root.glob(key+i+'-*.json'))
        assert len(files)==1,files
        row=json.loads(files[0].read_text())
        assert row['mode']==key+i and row['hash']==hashlib.sha256((root/'Memory/state.json').read_bytes()).hexdigest()
        if not question:
            question=row['question']
            print(question)
        assert question==row['question']
        print('\n'+dict(s='Sam',n='Nina',c='Control')[key], '·',' '.join(row['reply'].split()))
