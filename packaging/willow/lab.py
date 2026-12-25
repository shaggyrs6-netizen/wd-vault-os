# WD packaging adaptation for system components, 18 December 2026.
"""WD Vault OS 0.5 development launcher. Guest only."""
import json, os, socket, socketserver, subprocess as sp, sys, tempfile, threading, select, time
from pathlib import Path
from collections import Counter
def check(test, msg):
    if not test: raise RuntimeError(msg)

def bridge(a,b):
    while True:
        ready=select.select([a,b],[],[],110)[0]
        if not ready:return
        for x in ready:
            data=x.recv(65536)
            if not data:return
            (a if x is b else b).sendall(data)

hits=Counter()
class Gate(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            a=self.request
            a.settimeout(10)
            data=b''
            while not data.endswith(b'\r\n\r\n'):
                c=a.recv(1)
                if not c or len(data)>8192:return
                data+=c
            if data.split(b'\r\n')[0].split()[:2]!=[b'CONNECT',b'chatgpt.com:443']:
                hits['blocked']+=1
                a.sendall(b'HTTP/1.1 403 Forbidden\r\n\r\n')
                return
            access=self.server.access
            if self.server.offline or access and not (access.is_file() and access.resolve()==access and access.read_bytes()==b'approved'):
                hits['offline']+=1
                return
            with socket.create_connection(('chatgpt.com',443),timeout=12) as b:
                hits['allowed']+=1
                a.sendall(b'HTTP/1.1 200 OK\r\n\r\n')
                bridge(a,b)
        except OSError:pass


class WritingPicker(socketserver.BaseRequestHandler):
    def handle(self):
        self.request.settimeout(5)
        stream=self.request.makefile('rb')
        action=stream.readline(20)
        if action==b'places\n':
            try:
                msg=json.loads(stream.readline(16384))
                with self.server.lock:
                    result=self.server.places.act(msg)
                    self.request.sendall(json.dumps(result).encode())
            except Exception:
                self.request.sendall(b'{"error":true}')
            return
        if action not in (b'pick\n',b'check\n',b'install\n',b'open\n') or not self.server.lock.acquire(False):return
        try:
            code=self.server.code
            if action!=b'pick\n':
                import runpy
                if action==b'install\n':self.request.sendall(b'cancelled');return
                module=runpy.run_path(str(code/'app/explore.py'))
                if action==b'check\n':result='ready' if module['present']() else 'missing'
                elif action==b'install\n':result=module['install']()
                else:result=module['explore'](self.server.workspace)
                self.request.sendall(result.encode())
                return
            lib=Path('/usr/lib')
            env=dict(os.environ,LD_LIBRARY_PATH=str(lib),GI_TYPELIB_PATH=str(lib/'girepository-1.0'))
            result=sp.run(['/usr/bin/python','-IB',str(code/'app/pick.py')],env=env,stdout=sp.PIPE,stderr=sp.DEVNULL,timeout=600)
            if result.returncode==0:self.request.sendall(result.stdout)
        finally:self.server.lock.release()

def launch(mode,login_result=None):
    os.umask(0o077)
    reader=mode=='speech-test'
    if reader:mode='studio'
    home=Path.home()/'.local/share/willow-integrated-profile'
    home.mkdir(mode=0o700,exist_ok=True)
    code=Path(__file__).resolve().parent
    lab=home/'.wd11-login-lab/auth.json'
    paired=mode in {p+i for p in 'snc' for i in '1234'}
    data=home/'WD Vault OS Willow 06'
    if paired:data=home/('WD Comparison 06 '+mode[0])
    if mode in ('old','oldrecall','choice','recap','prep','hotel','ambiguous7','family','skip7','check7'):data=home/'WD Exception 071'
    if mode in ('discovery','localnotes','hostednotes'):data=home/'WD Discovery 08'
    if mode in ('chatnotes','allow9','camera9','harbour9','join9','project9','revoke9'):data=home/'WD Recall 09'
    localAlpha=mode in ('importA','safeA','restoreA')
    if localAlpha or mode in ('alpha','askA','editA','languageA','returnA'):data=home/'WD Alpha 1'
    localWeek=mode in ('beginWeek','proofs','friday','resumeWeek','repeatWeek')
    if localWeek or mode in ('weekend','shoot','mondayBack'):data=home/'WD Everyday'
    localAlpha=localAlpha or localWeek
    if mode=='studio':
        data=home/'WD Willow Alpha'
        separate=Path.home()/'.wd-willow-login/auth.json' if (home/'use-willow-login').is_file() else home/'.wd-willow-login/auth.json'
        lab=separate
    data.mkdir(mode=0o700,exist_ok=True)
    check(data.resolve()==data and data.stat().st_mode&0o077==0 and data.stat().st_uid==os.getuid(),'Unsafe location')
    scripts={'date':'tests/mixed.cjs','rough':'tests/mixed.cjs','roughreturn':'tests/mixed.cjs','dump':'tests/mixed.cjs','recall':'tests/mixed.cjs','narrow':'tests/mixed.cjs','example':'app/launch.cjs','open':'app/launch.cjs','create':'tests/live.cjs','return':'tests/live.cjs','offline':'tests/live.cjs','retry':'tests/live.cjs'}
    if mode in ('mon','tue','wed','thu','fri','monday','helen','dentist','ambiguous'):
        scripts[mode]='tests/week.cjs'
    if mode in ('talk','later','undo','off','focus','check'):
        scripts[mode]='tests/talk.cjs'
    if mode in ('baseline','work','habits','dip','advice','shift','returning','reject','excluded','retire','verify'):
        scripts[mode]='tests/person.cjs'
    if mode in ('first','second','exception','third','adopt','practical','override','back'):
        scripts[mode]='tests/pattern.cjs'
    if paired:scripts[mode]='tests/compare.cjs'
    if data.name=='WD Exception 071':scripts[mode]='app/launch.cjs' if mode=='family' else 'tests/exception.cjs'
    if data.name=='WD Discovery 08':scripts[mode]='app/launch.cjs' if mode=='discovery' else 'tests/discovery.cjs'
    if data.name=='WD Recall 09':scripts[mode]='app/launch.cjs' if mode=='chatnotes' else 'tests/chatnotes.cjs'
    if data.name=='WD Alpha 1':scripts[mode]='app/launch.cjs' if mode=='alpha' else 'tests/alpha.cjs'
    if data.name=='WD Everyday':scripts[mode]='app/launch.cjs' if mode=='weekend' else 'tests/alpha2.cjs'
    if mode=='studio':scripts[mode]='app/launch.cjs'
    entry=scripts[mode]
    if mode=='example':check((data/'Sam example/Memory/state.json').is_file(),'Run the fictional creation trial first')
    sign=not reader and not localAlpha and mode not in ('localnotes','allow9','revoke9') and lab.is_file() and lab.resolve()==lab and lab.stat().st_mode&0o077==0
    before=lab.stat() if sign else None
    with tempfile.TemporaryDirectory() as d:
        with socketserver.ThreadingUnixStreamServer(d+'/gate',Gate) as gate, socketserver.ThreadingUnixStreamServer(d+'/picker',WritingPicker) as picker:
            gate.daemon_threads=True
            gate.access=(data/'connection') if mode=='studio' else None
            gate.offline=reader or localAlpha or mode in ('offline','localnotes','allow9','revoke9')
            threading.Thread(target=gate.serve_forever,daemon=True).start()
            args=['bwrap','--die-with-parent','--unshare-all','--new-session','--clearenv',
                  '--ro-bind','/usr','/usr','--symlink','usr/bin','/bin','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64',
                  '--proc','/proc','--dev','/dev','--tmpfs','/dev/shm','--tmpfs','/tmp',
                  '--ro-bind',str(code),'/wd','--chdir','/wd','--bind',str(data),str(data),
                  '--ro-bind',d+'/gate','/gate','--dir','/run/display','--ro-bind',os.environ['XDG_RUNTIME_DIR']+'/'+os.environ['WAYLAND_DISPLAY'],'/run/display/wayland-1',
                  '--setenv','XDG_RUNTIME_DIR','/run/display','--setenv','WAYLAND_DISPLAY','wayland-1',
                  '--setenv','HOME',str(home),'--setenv','PATH','/usr/bin','--setenv','LANG','C.UTF-8',
                  '--setenv','WD_MODE',mode,'--setenv','WD_DEV','1']
            runtime=code/'runtime/usr'
            if mode=='studio':
                if not reader:
                    picker.daemon_threads=True
                    picker.lock=threading.Lock()
                    picker.code=code
                    import runpy
                    picker.places=runpy.run_path(str(code/'app/places.py'))['Places'](home,code)
                    picker.workspace=data/'Memory/Workspace'
                    threading.Thread(target=picker.serve_forever,daemon=True).start()
                    args+=['--ro-bind',d+'/picker','/choose-writing']
                args[0]='/usr/bin/bwrap'
            if login_result and mode=='studio':
                args+=['--setenv','WD_SIGNIN_RESULT',login_result if sign else 'cancelled']
            if sign:args+=['--ro-bind',str(lab),'/auth']
            for f in ['fonts','ssl','ca-certificates','pki','passwd','group','hosts','localtime','os-release']:
                if Path('/etc',f).exists():args+=['--ro-bind','/etc/'+f,'/etc/'+f]
            if reader:
                import runpy
                shared=Path(d)/'reader'
                shared.mkdir(mode=0o700)
                companion=runpy.run_path(str(code/'voice.py'))['start'](code,shared)
                args+=['--ro-bind',str(shared/'at-spi/bus'),'/run/reader/at-spi/bus','--setenv','AT_SPI_BUS_ADDRESS','unix:path=/run/reader/at-spi/bus','--setenv','ACCESSIBILITY_ENABLED','1']
            elif mode=='studio':
                # Only the AT-SPI socket is shared. Never expose the session bus.
                import re
                try:
                    address=sp.check_output(['/usr/bin/gdbus','call','--session','--dest','org.a11y.Bus','--object-path','/org/a11y/bus','--method','org.a11y.Bus.GetAddress'],timeout=3,text=True)
                    match=re.search(r'unix:path=(/run/user/[0-9]+/at-spi/bus_[0-9]+)',address)
                    if match:
                        sock=Path(match[1])
                        if sock.resolve()==sock and sock.is_socket() and sock.stat().st_uid==os.getuid():
                            args+=['--ro-bind',str(sock),'/run/atspi','--setenv','AT_SPI_BUS_ADDRESS','unix:path=/run/atspi','--setenv','ACCESSIBILITY_ENABLED','1']
                except (OSError,sp.SubprocessError):pass
            status=sp.run(args+['/usr/bin/electron43','--force-renderer-accessibility','--ozone-platform=wayland','--disable-gpu','--disable-background-networking','/wd/'+entry])
            if reader:
                (shared/'stop').touch()
                companion.wait(timeout=6)
                print((shared/'result').read_text())
                check(not hits['allowed'] and not sign,'Unexpected reader access')
            if mode=='studio':
                with os.fdopen(os.open(data/'gate-counts.jsonl',os.O_WRONLY|os.O_APPEND|os.O_CREAT|os.O_NOFOLLOW,0o600),'a') as out:print(json.dumps(dict(hits)),file=out)
            print('Gate counts | ChatGPT',hits['allowed'],'| denied',hits['blocked'],'| offline',hits['offline'])
            if sign:check(before==lab.stat(),'Lab authentication metadata changed')
            # The sandbox requests a single fixed action. Only this launcher
            # can start the existing isolated login browser. No arguments,
            # tokens or note text cross this boundary.
            if status.returncode==42 and mode=='studio' and not reader and not sign:
                return True
            check(status.returncode==0,'Application exited unsuccessfully')
            if localAlpha or mode in ('ambiguous','check','retire','adopt','localnotes','allow9','revoke9'):check(not hits['allowed'],'Unexpected hosted request')
            elif mode not in ('open','example','family','discovery','chatnotes','alpha','weekend','studio'):
                check(hits['blocked']>=4,'Missing isolation checks')
                check(hits['offline']>0 and not hits['allowed'] if gate.offline else hits['allowed']>0,'Unexpected requests')
                print('PASS',mode,'| lab auth metadata unchanged')
if __name__=='__main__':
    mode=sys.argv[1] if len(sys.argv)>1 else 'open'
    result=None
    while launch(mode,result):
        result='cancelled'
        try:
            status=sp.run(['/usr/bin/python','-IB',str(Path(__file__).resolve().parent/'system-signin.py')],
                          env={**os.environ,'HOME':str(Path.home()/'.local/share/willow-integrated-profile')},stdin=sp.DEVNULL,stdout=sp.DEVNULL,stderr=sp.DEVNULL,timeout=1810)
            if status.returncode==0:result='signed'
        except (OSError,sp.TimeoutExpired):
            pass
