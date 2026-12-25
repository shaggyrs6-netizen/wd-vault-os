"""Reconstruct both archives in memory. Never launch, extract or modify Willow."""
from hashlib import sha256
from io import BytesIO
from pathlib import Path
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED, ZIP_STORED
import sys

here = Path(__file__).resolve().parent
root = here.parents[1]
expected = '2ab782115654188320db0ee795e6a1c073a1fa71cced22e4ddc58184a876c20b'
def pack(entries, time):
    buf = BytesIO()
    with ZipFile(buf, 'w') as archive:
        for name, data, mode in entries:
            item = ZipInfo(name, (2026, 12, 18, *time))
            item.external_attr = mode << 16
            archive.writestr(item, data, compress_type=ZIP_STORED if mode==0o120777 else ZIP_DEFLATED)
    return buf.getvalue()

manifest = (here/'payload.sha256').read_bytes()
inner = [('__main__.py', (here/'__main__.py').read_bytes(), 0o100644)]
for line in manifest.decode().splitlines():
    digest, name = line.split('  ', 1)
    source = here/name if (here/name).is_file() else root/name
    if not source.resolve().is_relative_to(root):
        raise ValueError(name)
    data = source.read_bytes()
    if sha256(data).hexdigest()!=digest:
        raise ValueError(name)
    inner.append(('files/'+name, data, 0o600))
inner.append(('CHECK', manifest, 0o600))
app = pack(inner,(7,15,20))
prefix = 'Willow/Set Up Willow/'
result = pack([(prefix+'Willow.pyz',app,0o100644),
               (prefix+'wd-willow-drag.desktop',(here/'wd-willow-drag.desktop').read_bytes(),0o100644),
               ('Willow/Applications',b'../../.local/share/applications',0o120777)],(0,0,0))
if sha256(result).hexdigest()!=expected or len(result)!=198726:
    raise ValueError('Reconstruction differs. Check source, Python and zlib versions.')
if len(sys.argv)>1 and Path(sys.argv[1]).read_bytes()!=result:
    raise ValueError('Supplied ZIP differs')
print(len(inner),'inner entries,',len(result),'bytes, SHA256',expected)
