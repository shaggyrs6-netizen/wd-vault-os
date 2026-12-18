"""Private test bundle only. Accept the exact local package set, no network."""
from pathlib import Path
import sys, subprocess as sp, hashlib, shutil, tempfile, zipfile, os
base=Path(__file__).parent
packages=Path(sys.argv[1]).resolve()
dest=Path(sys.argv[2]).resolve()
lock=base/'omarchy-4.0.4.lock'
with tempfile.TemporaryDirectory() as d:
    root=Path(d)
    licences=root/'notices'
    licences.mkdir()
    shutil.copytree('/usr/share/licenses/spdx',licences/'spdx')
    for line in lock.read_text().splitlines():
        digest,name=line.split('  ')
        f=packages/name
        with f.open('rb') as stream:assert hashlib.file_digest(stream,'sha256').hexdigest()==digest
        sp.run(['gpgv','--keyring','/etc/pacman.d/gnupg/pubring.gpg',str(f)+'.sig',str(f)],check=True)
        (licences/(name+'.txt')).write_bytes(sp.check_output(['bsdtar','-xOf',f,'.PKGINFO']))
        sp.run(['bsdtar','-xf',f,'--exclude','.*'],cwd=root,check=True)
    shutil.copy(lock,licences)
    for f in root.rglob('*'):
        if f.is_symlink():assert f.resolve().is_relative_to(root)
        elif f.is_file():assert not f.stat().st_mode & 0o6000
    (root/'usr/WD-runtime-id').write_text(hashlib.sha256(lock.read_bytes()).hexdigest())
    with (dest/'runtime.tar.zst').open('xb') as out:
        tar=sp.Popen(['bsdtar','-cf','-','usr','etc','notices'],cwd=root,stdout=sp.PIPE)
        sp.run(['zstd','-q','-T4','-3'],stdin=tar.stdout,stdout=out,check=True)
        assert tar.wait()==0
    with zipfile.ZipFile(dest/'setup.zip','x',zipfile.ZIP_DEFLATED) as z:
        for pattern in ['python3.14/site-packages/gi/**/*','libgtk-4.so.1','girepository-1.0/Gtk-4.0.typelib','girepository-1.0/Gdk*-4.0.typelib','girepository-1.0/Gsk-4.0.typelib']:
            for f in (root/'usr/lib').glob(pattern):
                if f.is_file():z.write(f,f.relative_to(root/'usr/lib'))
