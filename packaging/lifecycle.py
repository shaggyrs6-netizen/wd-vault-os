from pathlib import Path
import tempfile,hashlib,sys,zipfile,importlib.util,os
path=Path(sys.argv[1]).resolve()
spec=importlib.util.spec_from_file_location('wdsetup',Path(__file__).with_name('installer.py'))
mod=importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)
with tempfile.TemporaryDirectory() as tmp:
    home=Path(tmp).resolve()
    engine=mod.Installer(home,path)
    notes=home/'WD Willow Alpha/Memory/Workspace'
    notes.mkdir(parents=True)
    proof=notes/'Owner.md'
    proof.write_bytes(b'Exact words.  \n')
    engine.install()
    a=engine.status()[0]
    assert engine.desktop.exists()
    engine.install()
    b=engine.status()[0]
    assert b!=a
    engine.rollback()
    assert engine.status()[0]==a
    assert str(engine.verify(a)) in engine.desktop.read_text()
    print('PASS install and return to previous verified slot (same candidate)')
    (engine.base/a/'app/style.css').write_bytes(b'broken')
    try:engine.verify(a)
    except ValueError:pass
    else:raise AssertionError('damage missed')
    engine.install()
    engine.verify(engine.status()[0])
    print('PASS repair after damage')
    engine.uninstall()
    assert not engine.desktop.exists() and not engine.status() and proof.read_bytes()==b'Exact words.  \n'
    engine.install()
    engine.verify(engine.status()[0])
    assert proof.read_bytes()==b'Exact words.  \n'
    print('PASS uninstall and reinstall, owner bytes unchanged')
