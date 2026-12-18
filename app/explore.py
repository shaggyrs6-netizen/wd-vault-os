"""Omarchy-only host actions. No command, URL, path or arguments from the renderer."""
import json,os,subprocess as sp,tempfile
from pathlib import Path

def present():
    return os.access('/usr/bin/obsidian',os.X_OK)

def install():
    if present():return 'ready'
    # A second, native confirmation outside the Willow sandbox. No shell.
    if not all(os.access('/usr/bin/'+n,os.X_OK) for n in ('zenity','pkexec','pacman')):return 'manual'
    answer=sp.run(['/usr/bin/zenity','--question','--default-cancel','--title=Install Obsidian?',
        '--text=Install Obsidian and required dependencies from your configured system repositories? This needs internet access and administrator approval. Your notes are not sent.',
        '--ok-label=Install Obsidian','--cancel-label=Cancel'])
    if answer.returncode:return 'cancelled'
    status=sp.run(['/usr/bin/pkexec','/usr/bin/pacman','-S','--needed','--noconfirm','obsidian'],
        cwd='/',stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
    return 'ready' if status.returncode==0 and present() else 'failed'

def explore(workspace):
    if not present():return 'missing'
    if workspace.resolve()!=workspace or not (workspace/'Home.md').is_file():return 'failed'
    if any(p.is_symlink() or (p.is_file() and p.stat().st_nlink!=1) for p in workspace.rglob('*')):return 'unsafe'
    # A disposable application profile. Only the approved vault is mounted writable.
    with tempfile.TemporaryDirectory() as d:
        profile=Path(d)/'obsidian'
        profile.mkdir(mode=0o700)
        (profile/'obsidian.json').write_text(json.dumps({'vaults':{os.urandom(8).hex():{'path':'/vault','ts':1,'open':True}}}))
        sock=Path(os.environ['XDG_RUNTIME_DIR'])/os.environ['WAYLAND_DISPLAY']
        args=['/usr/bin/bwrap','--die-with-parent','--unshare-all','--clearenv','--new-session',
              '--ro-bind','/usr','/usr','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64','--symlink','usr/bin','/bin',
              '--proc','/proc','--dev','/dev','--tmpfs','/tmp','--tmpfs','/dev/shm',
              '--dir','/run/display','--ro-bind',str(sock),'/run/display/wayland-1',
              '--setenv','XDG_RUNTIME_DIR','/run/display','--setenv','WAYLAND_DISPLAY','wayland-1',
              '--setenv','HOME','/tmp/reader','--setenv','LANG','C.UTF-8','--setenv','PATH','/usr/bin',
              '--bind',d,'/tmp/reader/.config','--bind',str(workspace),'/vault','--chdir','/tmp/reader']
        for item in ('fonts','group','passwd','localtime','os-release'):
            args+=['--ro-bind-try','/etc/'+item,'/etc/'+item]
        result=sp.run(args+['/usr/bin/obsidian','--ozone-platform=wayland','--disable-gpu','--disable-background-networking'],
                      stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
        return 'returned' if result.returncode==0 else 'failed'
