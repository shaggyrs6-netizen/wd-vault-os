import zipfile,hashlib,sys
from pathlib import Path
runtime=Path(sys.argv[1]).resolve()
root=Path(__file__).resolve().parent.parent
files=sorted([*root.glob('app/*'),root/'lab.py',root/'run.sh',root/'voice.py'])
import subprocess, tempfile
build=sys.argv[2] if len(sys.argv)>2 else 'memory1'
if not build or Path(build).name!=build or build in ('.','..'):raise ValueError('Use a single build directory name.')
out=root/'evidence'/build/'Install Willow'
if out.parent.is_symlink():raise ValueError('Refusing redirected output.')
out.parent.mkdir(exist_ok=True)
if any(f.exists() for f in (out,out.with_suffix('.zip'),out.with_suffix('.AppImage'))):raise FileExistsError('Choose a new evidence directory before building.')
with tempfile.TemporaryDirectory() as tmp:
    subprocess.run(['cc','-Os','-s',str(root/'packaging/start.c'),'-o',tmp+'/setup'],check=True)
    stub=Path(tmp+'/setup').read_bytes()
with out.open('wb') as f:
    f.write(b'#!/usr/bin/python -I\n')
    with zipfile.ZipFile(f,'w',compression=zipfile.ZIP_DEFLATED) as z:
        z.write(root/'packaging/installer.py','__main__.py')
        z.writestr('coast.png',subprocess.check_output(['rsvg-convert','-w','900',str(root/'app/coast.svg')]))
        for archive in ('setup.zip','runtime.tar.zst'):
            with (runtime/archive).open('rb') as r:
                z.writestr(archive+'.sha256',hashlib.file_digest(r,'sha256').hexdigest())
            z.write(runtime/archive,archive,compress_type=zipfile.ZIP_STORED)
        manifest=''
        for p in files:
            assert p.is_file() and not p.is_symlink()
            name=p.relative_to(root).as_posix()
            manifest+=hashlib.sha256(p.read_bytes()).hexdigest()+'  '+name+'\n'
            z.write(p,'payload/'+name)
        z.writestr('payload/CHECK',manifest)
out.chmod(0o700)
print(hashlib.sha256(out.read_bytes()).hexdigest())

image=out.with_suffix('.AppImage')
with tempfile.TemporaryDirectory() as tmp:
    folder=Path(tmp)/'app'
    folder.mkdir()
    (folder/'AppRun').write_bytes(out.read_bytes())
    (folder/'AppRun').chmod(0o755)
    (folder/'willow.desktop').write_text('[Desktop Entry]\nName=Install Willow\nType=Application\nExec=AppRun\nIcon=willow\nTerminal=false\nCategories=Office;\n')
    (folder/'willow.svg').write_bytes((root/'app/icon.svg').read_bytes())
    iso=Path(tmp)/'willow.iso'
    subprocess.run(['xorriso','-as','mkisofs','-quiet','-R','-J','-V','WD_WILLOW','-o',str(iso),str(folder)],check=True)
    assert len(stub)<=32768 and stub[:4]==b'\x7fELF'
    image.write_bytes(stub[:8]+b'AI\1'+stub[11:]+iso.read_bytes()[len(stub):])
    image.chmod(0o755)
    assert subprocess.check_output(['bsdtar','-xOf',str(image),'AppRun'])==out.read_bytes()
with zipfile.ZipFile(out.with_suffix('.zip'),'w',compression=zipfile.ZIP_STORED) as z:
    z.write(image,image.name)
print(hashlib.sha256(out.with_suffix('.zip').read_bytes()).hexdigest())
