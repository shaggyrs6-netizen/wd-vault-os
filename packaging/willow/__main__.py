"""Willow integrated desktop setup. Only Pacman receives system privileges."""
import os,sys,subprocess as sp,hashlib,zipfile,tempfile,threading,json,shutil
from pathlib import Path
import gi
gi.require_version('Gtk','4.0')
from gi.repository import Gtk,GLib,Gdk
os.umask(0o077)
home=Path.home()
assert os.geteuid()!=0
share=home/'.local/share'
previous=share/'willow-integrated'
root=share/'willow-integrated-alpha2'
profile=share/'willow-integrated-profile'
dest=share/'applications/wd-willow-integrated.desktop'
cfg=Path('/run/media/tester/WDINTEGRATE/pacman.conf')
lab=cfg.exists()
digest=lambda raw:hashlib.sha256(raw).hexdigest()
speech=['orca','speech-dispatcher','espeak-ng']
core=['electron43','bubblewrap']
online=['chromium','openai-codex']
def require(ok,msg):
 if not ok:raise ValueError(msg)
def run(*args):
 return sp.run(args,stdin=sp.DEVNULL,stdout=sp.PIPE,stderr=sp.PIPE,text=True,env={**os.environ,'LC_ALL':'C','PATH':'/usr/bin'})
def installed(n):
 return run('/usr/bin/pacman','-Q',n).returncode==0
def missing(names):return [n for n in names if not installed(n)]
def settings():
 if not lab:return []
 require(cfg.resolve()==cfg and os.statvfs(cfg.parent).f_flag & os.ST_RDONLY and digest(cfg.read_bytes())=='e8216cdd3788439578b87bd9697dfa33f80041a9c42898f606f1cf5f1bc16bb2','The lab settings could not be verified.')
 require(digest(Path('/var/lib/pacman/sync/wdtrial18.db').read_bytes())=='03abd02c23e2f4e82f4494d56aee6e708baf83fcef8232a2247c89e8ebdf96fc','The package index has changed.')
 return ['--config',str(cfg)]
def plan(names):
 if not names:return []
 require(not Path('/var/lib/pacman/db.lck').exists(),'Another software update is in progress. Finish it and try again.')
 r=run('/usr/bin/pacman',*settings(),'-Sp','--needed','--print-format','%r|%n|%v|%s','--',*names)
 require(r.returncode==0,'The screen reader needs a system update. Your software has been left alone. You can go back and choose speech tools only.' if 'orca' in names else 'Omarchy could not find everything safely. Check for system updates or choose fewer options.')
 rows=[line.split('|') for line in r.stdout.splitlines() if line]
 require(rows and all(len(x)==4 and x[0] in (['wdtrial18'] if lab else ['omarchy','extra','core']) and not installed(x[1]) and x[3].isdigit() for x in rows),'This installation may change existing software. Please check for system updates first.')
 require(set(names)<={x[1] for x in rows},'I could not confirm the requested tools.')
 return rows
def shortcut(root):
 return f'[Desktop Entry]\nName=WD Willow Integrated\nType=Application\nExec="{root}/run.sh" studio\nIcon={root}/app/icon.svg\nTerminal=false\nCategories=Office;\n'

def before():
 require(all(p.resolve()==p for p in (previous,profile,dest,root)),'A setup location was redirected. Your existing installation is unchanged.')
 if not dest.exists():return None
 require(dest.is_file() and dest.stat().st_nlink==1 and dest.stat().st_size<4096,'Check the existing Willow shortcut.')
 text=dest.read_text()
 require(text in (shortcut(previous),shortcut(root)),'The Apps shortcut was customised. I left it alone.')
 return text

def verify(folder,manifest):
 msg='I can’t verify this version of Willow. Your existing setup is unchanged.'
 require(folder.is_dir() and folder.resolve()==folder and (folder/'CHECK').is_file() and not (folder/'CHECK').is_symlink(),msg)
 require((folder/'CHECK').read_bytes()==manifest,msg)
 for line in manifest.decode().splitlines():
  h,n=line.split('  ',1)
  f=folder/n
  require(f.resolve()==f and f.is_relative_to(folder) and f.is_file() and f.stat().st_nlink==1 and digest(f.read_bytes())==h,msg)
 require(os.access(folder/'run.sh',os.X_OK),msg)

def preflight():
 old=before()
 if old:
  for proc in Path('/proc').glob('[0-9]*'):
   try:
    if proc.stat().st_uid!=os.getuid() or (proc/'cwd').resolve() not in (previous,root):continue
    args=(proc/'cmdline').read_bytes().split(bytes([0]))
    require(not (b'lab.py' in args and b'studio' in args),'Close Willow and check again before updating.')
   except OSError:continue
 if old!=shortcut(root) and (previous.exists() or old==shortcut(previous)):
  msg='Only the original 18 December Alpha 1 can be updated here. I left your files alone.'
  f=previous/'CHECK'
  require(f.is_file() and not f.is_symlink() and f.stat().st_size<65536,msg)
  manifest=f.read_bytes()
  require(digest(manifest)=='a14d17d73b9cd2dd0c9e8462fa3e3d67bd3e5dea5ea13645680d03ee70379a49',msg)
  verify(previous,manifest)
 with zipfile.ZipFile(sys.argv[0]) as z:
  if root.exists():verify(root,z.read('CHECK'))
  elif old==shortcut(root):raise ValueError('Your Willow shortcut needs attention. No changes made.')
 return old

def install(selected,rows,auth,expected):
 require(preflight()==expected,'Your installation changed. Please check again.')

 names=missing(selected)
 require(plan(names)==rows,'Software changed. Please review the new plan.')
 if names:
  # Fixed package names only. Recheck the complete additive plan before authorisation.
  r=run('/usr/bin/pkexec','--disable-internal-agent','/usr/bin/pacman',*settings(),'-S','--needed','--noconfirm','--',*names)
  require(r.returncode==0 and not missing(selected),'Installation stopped. Your notes are safe. Check again to resume or skip optional tools.')
  require(all(run('/usr/bin/pacman','-Q',n).stdout.strip()==n+' '+v for _,n,v,_ in rows),'Package verification failed. Check again before opening Willow.')
 require(all(os.access('/usr/bin/'+n,os.X_OK) for n in ['electron43','bwrap']+(['chromium','codex'] if 'openai-codex' in selected else [])+[x for x in speech if x in selected]),'A program is missing. Check again to continue.')
 require(not root.is_symlink() and not profile.is_symlink() and not dest.is_symlink(),'Redirected installation path. Setup paused.')
 profile.mkdir(mode=0o700,parents=True,exist_ok=True)
 with zipfile.ZipFile(sys.argv[0]) as z:
  manifest=z.read('CHECK')
  if not root.exists():
   tmp=Path(tempfile.mkdtemp(prefix='.wd-staging-',dir=share))
   for l in manifest.decode().splitlines():
    h,n=l.split('  ')
    out=tmp/n
    data=z.read('files/'+n)
    require(out.resolve().is_relative_to(tmp) and digest(data)==h,'The download is damaged.')
    out.parent.mkdir(exist_ok=True,parents=True)
    with out.open('xb') as f:f.write(data)
   (tmp/'CHECK').write_bytes(manifest)
   (tmp/'run.sh').chmod(0o700)
   verify(tmp,manifest)
   tmp.rename(root)
  verify(root,manifest)
  require((root/'CHECK').read_bytes()==manifest,'An existing installation differs. It has been preserved.')
  for l in manifest.decode().splitlines():
   h,n=l.split('  ')
   require((root/n).resolve().is_relative_to(root) and digest((root/n).read_bytes())==h,'The installed copy changed. Existing files were preserved.')
 if auth and expected!=shortcut(previous) and not (profile/'use-willow-login').exists():
  (profile/'use-willow-login').touch(exist_ok=False)
 dest.parent.mkdir(parents=True,exist_ok=True)
 require(not any(c in str(root) for c in ('%','"','\\','\n','$',chr(96))),'Unsupported home folder name.')
 if expected!=shortcut(root):
  with tempfile.NamedTemporaryFile(dir=dest.parent,delete=False,mode='w') as f:
   f.write(shortcut(root))
   f.flush()
   os.fsync(f.fileno())
  require(before()==expected,'Your shortcut changed. Please start setup again.')
  os.replace(f.name,dest)
  fd=os.open(dest.parent,os.O_DIRECTORY)
  try:os.fsync(fd)
  finally:os.close(fd)
 require(before()==shortcut(root),'Check your Apps shortcut before continuing.')
def launch(*_):
 sp.Popen([str(root/'run.sh'),'studio'],cwd=home,stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL)
 win.close()
def screen(title,body,actions,options=(),detail=''):
 box=Gtk.Box(orientation=Gtk.Orientation.VERTICAL,spacing=12)
 for edge in ('top','bottom','start','end'):getattr(box,'set_margin_'+edge)(22)
 def label(t,c):
  l=Gtk.Label(label=t,xalign=0,wrap=True,max_width_chars=46);l.add_css_class(c);box.append(l)
 label('WIRED DIFFERENTLY   /   LINUX ALPHA','brand')
 label(title,'heading');label(body,'body')
 for widget in options:box.append(widget)
 if detail:
  more=Gtk.Expander(label='See the details')
  more.set_child(Gtk.Label(label=detail,xalign=0,wrap=True,selectable=True))
  box.append(more)
 for i,(t,fn) in enumerate(actions):
  b=Gtk.Button(label=t);b.connect('clicked',fn);box.append(b)
  if not i:b.add_css_class('primary')
 scroll=Gtk.ScrolledWindow()
 scroll.set_policy(Gtk.PolicyType.NEVER,Gtk.PolicyType.AUTOMATIC)
 scroll.set_child(box);win.set_child(scroll)
def pause(msg):
 win.set_deletable(True)
 screen('Let’s pause here',msg,[('Check again',check),('Close',lambda *_:win.close())])
def run_task(fn,finish):
 win.set_deletable(False)
 def worker():
  try:result=fn()
  except Exception as e:GLib.idle_add(pause,str(e) if isinstance(e,ValueError) else 'Setup needs attention. Check your software and try again.')
  else:GLib.idle_add(finish,result)
 threading.Thread(target=worker,daemon=True).start()
def ready(_):
 win.set_deletable(True)
 screen('Willow is ready','Open WD Willow Integrated from Apps whenever you want to come back. Choose whether to connect to ChatGPT in Willow.',[('Open Willow',launch),('Finish',lambda *_:win.close())])
def review(selected,auth,rows):
 try:expected=preflight()
 except ValueError as e:
  pause(str(e))
  return
 except Exception:
  pause('I couldn’t verify this installation or its shortcut. I left the original alone.')
  return
 upgrading=expected==shortcut(previous) or (expected is None and previous.exists())
 win.set_deletable(True)
 def apply(*_):
  screen('Setting up Willow…','Wait for the system check to finish. You can decline the password request.',[])
  run_task(lambda:install(selected,rows,auth,expected),ready)
 if upgrading:
  screen('Update Willow to Alpha 2?', 'Close Willow first. I’ll keep Alpha 1 and your notes, settings and sign-in. Your usual Apps shortcut will open Alpha 2. You choose whether to connect any old folders later.',[('Update Willow',apply),('Cancel',lambda *_:win.close())])
  return
 text='I’ll create a separate Willow shortcut and keep existing notes and settings in place.'
 if rows:
  text+=f'\n\nOmarchy will add {len(rows)} system packages ({sum(int(r[3]) for r in rows)/1000000:.1f} MB download). The password window will mention pacman, the system installer. Enter your password there only.'
 else:text+=' No extra system packages are needed.'
 screen('Ready to install?',text,[('Install and continue',apply),('Go back',check),('Cancel',lambda *_:win.close())],detail='\n'.join(n+'  '+v for _,n,v,_ in rows))
def check(*_):
 def option(t):
  w=Gtk.CheckButton(label=t)
  return w
 ai=option('Set up ChatGPT tools')
 use=option('Use my previous Willow sign-in')
 read=option('Add the Orca screen reader and speech tools')
 voice=option('Add speech tools only (no screen reader)')
 obs=option('Include Obsidian')
 found=not missing(online)
 hasobs=installed('obsidian') and os.access('/usr/bin/obsidian',os.X_OK)
 haslogin=(home/'.wd-willow-login/auth.json').is_file()
 toggles=[]
 if not found:toggles.append(ai)
 if found and haslogin and not (profile/'use-willow-login').exists():toggles.append(use)
 if missing(speech):toggles.append(read)
 if missing(speech[1:]):toggles.append(voice)
 read.connect("toggled",lambda w:voice.set_sensitive(not w.get_active()))
 if not hasobs:toggles.append(obs)
 text=('Codex and Chromium are ready. ' if found else 'You can start offline. ')+('I found Obsidian. Your usual vault stays separate.' if hasobs else 'Already use Obsidian another way? Leave it unticked.')
 text+='\n\nChoose any extras. You can rerun the installer later.'
 def next_step(*_):
  selected=core+(online if ai.get_active() or found else [])+(speech if read.get_active() else speech[1:] if voice.get_active() else [])+(['obsidian'] if obs.get_active() else [])
  auth=use.get_active()
  screen('Checking the plan…','No changes yet.',[])
  run_task(lambda:plan(missing(selected)),lambda rows:review(selected,auth,rows))
 screen('Here’s what I found',text,[('Review setup',next_step),('Cancel',lambda *_:win.close())],toggles)
def activate(app):
 global win
 win=Gtk.ApplicationWindow(application=app,title='Willow · Lab setup')
 win.set_default_size(510,430)
 css=Gtk.CssProvider()
 css.load_from_data(b'window {background:#161526;color:#f7f3ff;font:18px sans-serif} .brand {color:#8de6d9;font:bold 14px sans-serif} .heading {font:bold 30px sans-serif} button{background:#36324e;color:white;padding:12px;border-radius:12px} button.primary{background:#ccb8ff;color:#171321;font-weight:bold} button:focus-visible{outline:3px solid #83dfd2}')
 Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default(),css,600)
 if dest.exists() and previous.exists() and (not root.exists() or dest.is_file() and not dest.is_symlink() and dest.stat().st_size<4096 and dest.read_bytes()==shortcut(previous).encode()):
  def update(*_):
   try:
    require(before()==shortcut(previous),'I couldn’t verify your Willow shortcut.')
    require(not missing(core),'Required software is missing. No changes made.')
    review(core,False,[])
   except Exception:pause('Check the original installation before updating.')
  screen('I found Willow','Would you like me to check if I can update Willow without changing your notes?',[('Check my installation',update),('Cancel',lambda *_:win.close())])
 else:screen('Hello, I’m Willow.','May I check which tools are already installed? I’ll only check the tools used in this trial. You can decide what to install before anything changes.',[('Yes, check for me',check),('Cancel',lambda *_:win.close())])
 win.present()
app=Gtk.Application(application_id='dev.wireddifferently.IntegratedTrial')
app.connect('activate',activate)
app.run([sys.argv[0]])
