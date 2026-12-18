"""Meter only the installed fictional trial. Never read credentials."""
import os,sys,json,subprocess as sp
from pathlib import Path
home=Path.home()
base=home/'.local/share/wd-willow-alpha'
root=base/json.loads((base/'installed.json').read_text())['slots'][0]
assert root.resolve()==root and root.parent==base
rt=root/'runtime/usr'
print('Active offline components', (rt/'WD-runtime-id').read_text()[:12],flush=True)
if sys.argv[1]=='probe':
    sp.run(['sha256sum','--quiet','-c','CHECK'],check=True,cwd=root)
    code="""
import os,socket
from pathlib import Path
assert socket.if_nameindex()==[(1,'lo')]
for name in ['bin/electron43','lib/electron43/electron','lib/openai-codex/bin/codex','bin/orca','bin/speech-dispatcher','bin/espeak-ng','lib/chromium/chromium']:
    a,b=Path('/usr')/name,Path('/bundle')/name
    assert a.read_bytes()==b.read_bytes() and a.stat().st_ino==b.stat().st_ino,name
    print('Bundled',name)
"""
    sp.run([str(rt/'bin/bwrap'),'--unshare-all','--clearenv','--overlay-src','/usr','--overlay-src',str(rt),'--ro-overlay','/usr','--ro-bind',str(rt),'/bundle','--symlink','usr/lib','/lib64','--symlink','usr/lib','/lib','--dev','/dev','--proc','/proc','--tmpfs','/tmp','/usr/bin/python','-IB','-c',code],check=True)
    print('All installation hashes matched. No network interface beyond loopback.')
elif sys.argv[1] in ('studio','speech-test'):
    os.chdir(root)
    os.execv('./run.sh',['./run.sh',sys.argv[1]])
