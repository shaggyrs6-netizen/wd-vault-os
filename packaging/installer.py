"""Private Linux installer. User scope only, immutable program slots, independent vault."""
import subprocess,os,sys,hashlib,zipfile,uuid,tempfile,json,shutil,stat
from pathlib import Path
os.umask(0o077)
title='WD Willow'
def require(value,why):
    if not value:raise ValueError(why)
def sha(b):return hashlib.sha256(b).hexdigest()
def owned(p):
    require(not p.is_symlink() and p.resolve()==p and p.stat().st_uid==os.getuid(),'Check the installation location.')
def atomic(p,body):
    with tempfile.NamedTemporaryFile(dir=p.parent,delete=False) as f:
        f.write(body);f.flush();os.fsync(f.fileno())
    os.replace(f.name,p)
class Installer:
    def __init__(self,home,archive):
        self.home=home
        self.base=home/'.local/share/wd-willow-alpha'
        self.apps=home/'.local/share/applications'
        self.desktop=self.apps/'wd-willow-alpha.desktop'
        self.state=self.base/'installed.json'
        self.archive=archive
    def status(self):
        if not self.state.exists():return []
        owned(self.base);owned(self.state)
        data=json.loads(self.state.read_bytes())
        require(data.get('product')==title,'Another application owns this location.')
        slots=data['slots']
        for slot in slots:require(uuid.UUID(slot).hex==slot,'Invalid version identifier.')
        return slots
    def requirements(self):
        return [name for name in ('python','bsdtar','sha256sum','bash','dbus-run-session') if not os.access('/usr/bin/'+name,os.X_OK)]
    def verify(self,slot):
        root=self.base/slot
        owned(root)
        manifest=(root/'CHECK').read_text()
        for line in manifest.splitlines():
            digest,name=line.split('  ',1)
            p=root/name
            require(p.resolve().is_relative_to(root) and not p.is_symlink() and sha(p.read_bytes())==digest,'Installation damaged. Select Repair.')
        return root
    def activate(self,slots):
        self.apps.mkdir(parents=True,exist_ok=True)
        owned(self.apps)
        if self.desktop.exists():
            owned(self.desktop)
            require('X-WD-Private=willow1' in self.desktop.read_text(),'Another launcher already exists.')
        if slots:
            root=self.verify(slots[0])
            require(not any(c in str(root) for c in '"%$\n\\'+'\x60'),'Unsupported path.')
            body=f'[Desktop Entry]\nType=Application\nName={title}\nX-WD-Private=willow1\nExec="{root}/run.sh" studio\nIcon={root}/app/icon.svg\nTerminal=false\nCategories=Office;\n'
            atomic(self.desktop,body.encode())
        elif self.desktop.exists():self.desktop.unlink()
        atomic(self.state,json.dumps(dict(product=title,slots=slots)).encode())
    def install(self):
        require(not self.requirements(),'Missing components. No changes made.')
        slots=self.status()
        self.base.mkdir(parents=True,exist_ok=True)
        owned(self.base)
        slot=uuid.uuid4().hex
        root=self.base/slot
        root.mkdir()
        with zipfile.ZipFile(self.archive) as z:
            for name in z.namelist():
                if not name.startswith('payload/'):continue
                p=root/name[8:]
                require(p.resolve().is_relative_to(root),'Invalid package path.')
                p.parent.mkdir(exist_ok=True,parents=True)
                with p.open('xb') as f:f.write(z.read(name))
            layer=root/'runtime'
            layer.mkdir()
            require(shutil.disk_usage(root).free>2000000000,'At least 2 GB of free space is needed.')
            with z.open('runtime.tar.zst') as archive:
                require(hashlib.file_digest(archive,'sha256').hexdigest()==z.read('runtime.tar.zst.sha256').decode(),'Damaged offline bundle.')
            with z.open('runtime.tar.zst') as archive, subprocess.Popen(['/usr/bin/bsdtar','--no-same-owner','-xf','-','-C',str(layer)],stdin=subprocess.PIPE) as unpack:
                shutil.copyfileobj(archive,unpack.stdin,1024*1024)
                unpack.stdin.close()
                require(unpack.wait()==0,'Could not unpack the offline components.')
            for name in ['bwrap','electron43','codex','chromium','orca','espeak-ng','speech-dispatcher']:
                require(os.access(layer/'usr/bin'/name,os.X_OK),'Incomplete offline components.')
            with (root/'CHECK').open('a') as checkfile:
                for file in sorted((layer/'usr').rglob('*')):
                    if not file.is_file() or file.is_symlink():continue
                    with file.open('rb') as stream:
                        checkfile.write(hashlib.file_digest(stream,'sha256').hexdigest()+'  '+str(file.relative_to(root))+'\n')
        (root/'run.sh').chmod(0o700)
        self.activate([slot]+slots)
    def rollback(self):
        slots=self.status()
        require(len(slots)>1,'No previous installation available.')
        self.activate([slots[1],slots[0]]+slots[2:])
    def uninstall(self):
        slots=self.status()
        for slot in slots:owned(self.base/slot)
        self.activate([])
        for slot in slots:shutil.rmtree(self.base/slot)
def gui():
    setup=Path(os.environ['WD_GTK_SETUP'])
    sys.path.insert(0,str(setup/'python3.14/site-packages'))
    import gi
    gi.require_version('Gtk','4.0')
    from gi.repository import Gtk,Gdk,GLib
    import subprocess as sp
    engine=Installer(Path.home(),Path(sys.argv[0]).resolve())
    app=Gtk.Application(application_id='dev.wired.willowsetup',flags=0)
    def active(app):
        w=Gtk.ApplicationWindow(application=app,title='Wired Differently  ·  Setup')
        w.set_default_size(600,680)
        css=Gtk.CssProvider()
        css.load_from_data(b'window {background:#151429;color:#f9f6ff;} label {font-size:17px;} .title {font-size:35px;font-weight:800;} .brand {color:#90ebd3;font-weight:700;letter-spacing:2px;} button {background:#312d4d;color:#f9f6ff;border-radius:12px;padding:12px;font-size:16px;} button.primary {background:#cdb8ff;color:#201633;} button:focus-visible{outline:3px solid #ffd38c;}')
        Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(),css,Gtk.STYLE_PROVIDER_PRIORITY_APPLICATION)
        def draw(note=None,confirm=False,manage=False):
            box=Gtk.Box(orientation=Gtk.Orientation.VERTICAL,spacing=14)
            for margin in ('start','top','end','bottom'):getattr(box,'set_margin_'+margin)(34)
            scroll=Gtk.ScrolledWindow()
            scroll.set_policy(Gtk.PolicyType.NEVER,Gtk.PolicyType.AUTOMATIC)
            scroll.set_child(box)
            w.set_child(scroll)
            def label(value,cls=''):
                l=Gtk.Label(label=value,xalign=0,wrap=True)
                l.set_max_width_chars(55)
                if cls:l.add_css_class(cls)
                box.append(l)
            label('WIRED DIFFERENTLY   /   PRIVATE ALPHA','brand')
            if not (manage or confirm):
                picture=Gtk.Picture.new_for_filename(str(setup/'coast.png'))
                picture.set_can_shrink(True)
                picture.set_size_request(-1,108)
                picture.set_content_fit(Gtk.ContentFit.COVER)
                box.append(picture)
            slots=engine.status()
            label('Remove the app?' if confirm else 'WD Vault OS' if slots else 'Hello, I’m Willow.','title')
            label(note or ('Program files and shortcuts will be removed. Notes and local recovery copies stay on this computer.' if confirm else 'Open Willow to write privately or connect to ChatGPT. Your notes stay separate from the app.' if slots else 'Tell me what’s on your mind. I’ll help you pick it up again tomorrow. You can start without an account or Obsidian.'))
            if not slots:
                label('You’ll need 2 GB of space. No administrator password needed.')
                details=Gtk.Expander(label='What will be installed?')
                details.set_child(Gtk.Label(label='Willow, its private ChatGPT connection (Codex), a sign-in browser and the Orca screen reader. Signing in is optional. Obsidian is separate.',wrap=True,xalign=0))
                box.append(details)
            def button(name,fn,primary=False):
                b=Gtk.Button(label=name)
                if primary:b.add_css_class('primary')
                b.connect('clicked',lambda *_:fn())
                box.append(b)
                if primary:b.grab_focus()
            def launch(root):
                # Do not inherit the installer's private GTK search paths.
                env={k:v for k,v in os.environ.items() if k not in ('WD_GTK_SETUP','LD_LIBRARY_PATH','GI_TYPELIB_PATH')}
                sp.Popen([str(root/'run.sh'),'studio'],env=env,cwd=engine.home,stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL,start_new_session=True)
                w.close()
            def run(fn,success,start=False):
                import threading
                box.set_sensitive(False)
                progress=Gtk.Label(label='Please wait while Willow checks the files…',wrap=True)
                box.prepend(progress)
                w.set_deletable(False)
                def finish(message):
                    w.set_deletable(True)
                    if start and message==success:
                        try:launch(engine.base/engine.status()[0])
                        except (OSError,ValueError):draw('Installed. Open WD Willow from Apps when ready.')
                    else:draw(message)
                    return False
                def worker():
                    try:fn()
                    except Exception as e:GLib.idle_add(finish,'Could not finish. '+str(e))
                    else:GLib.idle_add(finish,success)
                threading.Thread(target=worker).start()
            if confirm:
                button('Keep Willow',lambda:draw(),True)
                button('Remove app and keep notes',lambda:run(engine.uninstall,'App removed. Your files are still here.'))
                return
            elif manage and slots:
                button('Update or repair Willow',lambda:run(engine.install,'Willow is ready. Your notes are in the same place.'),True)
                if len(slots)>1:button('Use previous build',lambda:run(engine.rollback,'Previous installation activated.'))
                button('Uninstall…',lambda:draw(confirm=True))
                button('Back',lambda:draw())
                return
            else:
                if not slots:
                    missing=engine.requirements()
                    if missing:label('This computer needs '+', '.join(missing)+'. Nothing has been installed.')
                    else:button('Install and open Willow',lambda:run(engine.install,'Ready.',True),True)
                else:
                    def open_app():
                        try:launch(engine.verify(slots[0]))
                        except (OSError,ValueError):draw('Willow could not start. Choose Update or repair Willow.',manage=True)
                    button('Open Willow',open_app,True)
                    button('Manage installation',lambda:draw('Your notes and recovery copies stay on this computer.',manage=True))
            button('Cancel' if confirm or not slots else 'Done',w.close)
        draw();w.present()
    app.connect('activate',active)
    app.run([sys.argv[0]])
if __name__=='__main__':
    if len(sys.argv)==2 and sys.argv[1]=='--gtk':
        gui()
    else:
        with tempfile.TemporaryDirectory() as folder, zipfile.ZipFile(sys.argv[0]) as archive:
            require(sha(archive.read('setup.zip'))==archive.read('setup.zip.sha256').decode(),'Damaged setup')
            import io
            with zipfile.ZipFile(io.BytesIO(archive.read('setup.zip'))) as setup:
                setup.extractall(folder)
            archive.extract('coast.png',folder)
            env=dict(os.environ,WD_GTK_SETUP=folder,LD_LIBRARY_PATH=folder,GI_TYPELIB_PATH=folder+'/girepository-1.0')
            sys.exit(subprocess.call(['/usr/bin/python','-IB',sys.argv[0],'--gtk'],env=env))
