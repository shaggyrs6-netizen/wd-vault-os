# WD packaging adaptation for system components, 18 December 2026.
"""Companion process for fictional data only. No access to notes, account or network."""
import subprocess as sp, os, time
from pathlib import Path
def start(code,shared):
    sock=Path(os.environ['XDG_RUNTIME_DIR'])/os.environ['WAYLAND_DISPLAY']
    layer=Path('/')
    args=[str(layer/'usr/bin/bwrap'),'--die-with-parent','--unshare-all','--new-session','--clearenv',
          '--ro-bind','/usr','/usr',
          '--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64','--symlink','usr/bin','/bin',
          '--proc','/proc','--dev','/dev','--tmpfs','/tmp','--bind',str(shared),'/run/reader',
          '--ro-bind',str(layer/'etc/speech-dispatcher'),'/etc/speech-dispatcher',
          '--ro-bind',str(code/'app/reader.py'),'/reader.py','--ro-bind',str(sock),'/run/wayland',
          '--setenv','WAYLAND_DISPLAY','/run/wayland','--setenv','XDG_RUNTIME_DIR','/run/reader',
          '--setenv','HOME','/tmp','--setenv','LANG','C.UTF-8','--setenv','PATH','/usr/bin']
    for name in ('fonts','group','passwd','machine-id'):
        args+=['--ro-bind','/etc/'+name,'/etc/'+name]
    proc=sp.Popen(args+['dbus-run-session','--','python','-IB','/reader.py'])
    for i in range(100):
        if proc.poll()!=None:raise RuntimeError('Reader unavailable')
        if (shared/'ready').exists():return proc
        time.sleep(.15)
    proc.terminate()
    raise RuntimeError('Reader startup timeout')
