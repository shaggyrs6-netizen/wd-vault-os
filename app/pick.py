"""Trusted file chooser. Accept no paths or commands from the chat process."""
import os,sys,json,stat
from pathlib import Path
def selected(paths):
    if len(paths)>20:raise ValueError()
    total=0
    rows=[]
    for p in paths:
        if p.suffix.lower() not in ('.md','.txt') or p.resolve()!=p or any(x.startswith('.') or x.lower() in ('node_modules','recovery','credentials','secrets') for x in p.parts):raise ValueError()
        fd=os.open(p,os.O_RDONLY|os.O_NOFOLLOW|os.O_NONBLOCK)
        try:
            info=os.fstat(fd)
            if not stat.S_ISREG(info.st_mode) or info.st_nlink!=1 or info.st_size>262144 or Path('/proc/self/fd/'+str(fd)).resolve()!=p:raise ValueError()
            with os.fdopen(fd,'rb',closefd=False) as f:b=f.read(262145)
            total+=len(b)
            if total>2097152 or len(b)!=info.st_size or b'\0' in b:raise ValueError()
            rows.append(dict(name=p.name,body=b.decode('utf8')))
        finally:os.close(fd)
    return rows
if __name__=='__main__':
    lib=Path(__file__).resolve().parent.parent/'runtime/usr/lib'
    sys.path.insert(0,str(lib/'python3.14/site-packages'))
    import gi
    gi.require_version('Gtk','4.0')
    from gi.repository import Gtk,GLib
    Gtk.init()
    loop=GLib.MainLoop()
    if sys.argv[1:]==['folder']:
        chooser=Gtk.FileChooserNative.new('Choose a folder to list locally',None,Gtk.FileChooserAction.SELECT_FOLDER,'Show folders','Cancel')
        def choose_folder(dialog,response):
            print(json.dumps(dialog.get_file().get_path() if response==Gtk.ResponseType.ACCEPT else None))
            loop.quit()
        chooser.connect('response',choose_folder)
        chooser.show()
        loop.run()
        sys.exit()
    chooser=Gtk.FileChooserNative.new('Choose writing to search locally',None,Gtk.FileChooserAction.OPEN,'Search locally','Cancel')
    chooser.set_select_multiple(True)
    fil=Gtk.FileFilter()
    for suffix in ('md','txt'):fil.add_suffix(suffix)
    chooser.add_filter(fil)
    def respond(dialog,response):
        try:
            paths=[Path(f.get_path()) for f in dialog.get_files()] if response==Gtk.ResponseType.ACCEPT else []
            print(json.dumps(selected(paths)))
        finally:loop.quit()
    chooser.connect('response',respond)
    chooser.show()
    loop.run()
