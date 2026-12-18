"""Interactive sign-in. Derived from the isolated Stage 1.1 browser. No model turns."""
from urllib.parse import urlsplit,parse_qs
GOOGLE={'accounts.google.com','accounts.gstatic.com','www.gstatic.com','ssl.gstatic.com','fonts.gstatic.com','fonts.googleapis.com'}
import http.server
AUTH={'auth.openai.com','auth0.openai.com','chatgpt.com','auth.chatgpt.com'}
ALLOWED=AUTH|{'cdn.oaistatic.com','persistent.oaistatic.com','auth-cdn.oaistatic.com','challenges.cloudflare.com','cdn.openai.com','auth.openai.com','tcr9i.chat.openai.com'}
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
            request=data.split(b'\r\n')[0].split()
            dest=request[1].decode('ascii','ignore') if len(request)==3 else ''
            host=dest.split(':')[0]
            if request[:1]!=[b'CONNECT'] or dest!=host+':443' or host not in self.server.allowed:
                if host.endswith(('.google.com','.gstatic.com','.googleapis.com','.openai.com','.oaistatic.com','.chatgpt.com')) and host.isascii() and host.replace('.','').replace('-','').isalnum():
                    if not hits[host]: print("Restricted host:",host,flush=True)
                    hits[host]+=1
                hits['blocked']+=1
                a.sendall(b'HTTP/1.1 403 Forbidden\r\n\r\n')
                return
            with socket.create_connection((host,443),timeout=12) as b:
                hits['allowed']+=1
                a.sendall(b'HTTP/1.1 200 OK\r\n\r\n')
                bridge(a,b)
        except OSError:pass

class Forward(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            with socket.socket(socket.AF_UNIX) as s:
                s.connect(getattr(self,'target','/gate'))
                bridge(self.request,s)
        except OSError:pass

def serve(server):
    server.daemon_threads=True
    threading.Thread(target=server.serve_forever,daemon=True).start()

def outer():
    os.umask(0o077)
    profile=Path.home()/'.wd-willow-login'
    profile.mkdir(mode=0o700,exist_ok=True)
    check(profile.resolve()==profile and profile.stat().st_mode&0o077==0,'Private lab directory required')
    check(not (profile/'auth.json').exists(),'Sign-in already exists')
    wl=os.environ['XDG_RUNTIME_DIR']+'/'+os.environ['WAYLAND_DISPLAY']
    with tempfile.TemporaryDirectory() as d:
        sock=d+'/gate'
        with socketserver.ThreadingUnixStreamServer(sock,Gate) as gate, socketserver.ThreadingUnixStreamServer(d+'/browser',Gate) as web:
            gate.allowed=ALLOWED
            web.allowed=ALLOWED|GOOGLE
            serve(web)
            serve(gate)
            args=['bwrap','--die-with-parent','--unshare-all','--new-session','--clearenv',
                  '--ro-bind','/usr','/usr','--symlink','usr/bin','/bin','--symlink','usr/lib','/lib',
                  '--symlink','usr/lib','/lib64','--proc','/proc','--dev','/dev','--tmpfs','/tmp',
                  '--dir','/work','--bind',str(profile),'/home/test/.codex','--ro-bind',wl,'/wl/socket',
                  '--ro-bind',sock,'/gate','--ro-bind',d+'/browser','/wl/web','--ro-bind',str(Path(__file__).resolve()),'/trial.py',
                  '--chdir','/work','--setenv','HOME','/home/test','--setenv','PATH','/usr/bin',
                  '--setenv','LANG','C.UTF-8']
            for f in ['fonts','ssl','ca-certificates','pki','passwd','group','hosts','localtime']:
                if Path('/etc',f).exists():args+=['--ro-bind','/etc/'+f,'/etc/'+f]
            runtime=Path(__file__).resolve().parent.parent/'runtime/usr'
            check((runtime/'WD-runtime-id').is_file(),'Missing runtime')
            args[0]=str(runtime/'bin/bwrap')
            start=args.index('--ro-bind')
            args[start:start+3]=['--overlay-src','/usr','--overlay-src',str(runtime),'--ro-overlay','/usr']
            status=sp.run(args+['/usr/bin/python','-I','-u','/trial.py','inner'],timeout=1800)
            check((profile/'auth.json').is_file(),'Incomplete sign-in')

            print('Gate | approved HTTPS',hits['allowed'],'| other allowed 0 | denied',hits['blocked'])
            check(status.returncode==0 and hits['allowed'] and hits['blocked'],'Trial incomplete')

def inner():
    check(socket.if_nameindex()==[(1,'lo')],'Unexpected interface')
    srv=socketserver.ThreadingTCPServer(('127.0.0.1',0),Forward)
    serve(srv)
    with socket.create_connection(srv.server_address) as s:
        s.sendall(b'CONNECT example.invalid:443 HTTP/1.1\r\n\r\n')
        check(b'403' in s.recv(64),'Gate failure')
    deny(srv.server_address,['accounts.google.com','mail.google.com','drive.google.com'])
    print('Google blocked for Codex')
    print('Loopback only | denied control passed | normal profile excluded')
    proxy='http://127.0.0.1:'+str(srv.server_address[1])
    os.environ.update(HTTPS_PROXY=proxy,HTTP_PROXY=proxy,ALL_PROXY=proxy,NO_PROXY='localhost,127.0.0.1')
    cmd=['bwrap','--die-with-parent','--bind','/','/','--tmpfs','/wl','--','codex','-c','cli_auth_credentials_store="file"','-s','read-only','-a','never']
    for c in ['web_search="disabled"','project_doc_max_bytes=0','analytics.enabled=false','feedback.enabled=false','model_reasoning_effort="low"']:
        cmd+=['-c',c]
    off='apps plugins shell_tool shell_snapshot multi_agent memories hooks multi_agent_v2 image_generation view_image'.split()
    for f in off:cmd+=['--disable',f]
    def query(*a):
        return sp.check_output(cmd+list(a),stderr=sp.DEVNULL,text=True,timeout=12)
    flags={line.split()[0]:line.split()[-1] for line in query('features','list').splitlines() if line.strip()}
    check(all(flags.get(f)=='false' for f in off),'Feature mismatch')
    check(json.loads(query('mcp','list','--json'))==[],'MCP configured')
    print(query('--version').strip(),'| 0 MCP | tools disabled | isolated home')
    for i in (1,):
        with sp.Popen(cmd+['app-server','--listen','stdio://'],text=True,stdin=sp.PIPE,stdout=sp.PIPE,stderr=sp.DEVNULL) as p:
            try: session(p,i)
            finally:
                p.terminate()
                try:p.wait(4)
                except sp.TimeoutExpired:p.kill()
        print('Server',i,'closed')
    print('Sign-in checked')

def session(p,i):
    seq=0
    def send(payload):
        p.stdin.write(json.dumps(payload)+'\n');p.stdin.flush()
    def read():
        line=p.stdout.readline()
        check(line,'Server exited')
        msg=json.loads(line)
        check(not ('id' in msg and 'method' in msg),'Server request refused')
        if msg.get('method') in ('item/started','item/completed'):
            check(msg['params']['item']['type'] in ('userMessage','agentMessage','reasoning','plan'),'Unexpected tool event')
        return msg
    def rpc(method,**params):
        nonlocal seq
        seq+=1
        send(dict(id=seq,method=method,params=params))
        while True:
            m=read()
            if m.get('id')==seq:
                check('result' in m,method+' rejected '+str(m.get('error',{}).get('code')))
                return m['result']
    rpc('initialize',clientInfo=dict(name='wd_lab',title='WD Lab',version='0.1'))
    send(dict(method='initialized'))
    acct=rpc('account/read',refreshToken=False).get('account') or {}
    if i==1 and not acct:
        connect(rpc,read,p)
        acct=rpc('account/read',refreshToken=False).get('account') or {}
    check(acct.get('type')=='chatgpt','No managed ChatGPT session')
    check((Path.home()/".codex/auth.json").is_file(),"Session missing")

def deny(address,hosts):
    for host in hosts:
        with socket.create_connection(address,timeout=5) as s:
            s.sendall(('CONNECT '+host+':443 HTTP/1.1\r\n\r\n').encode())
            check(b'403' in s.recv(64),'Unrelated host allowed')

class Return(socketserver.BaseRequestHandler):
    def handle(self):
        try:
            with socket.create_connection(('127.0.0.1',self.server.port),timeout=10) as s:
                bridge(self.request,s)
        except OSError:pass

def browser_net():
    check(socket.if_nameindex()==[(1,'lo')],'Browser isolation failed')
    for port in (int(sys.argv[2]),1455,1457):
        class Local(Forward):
            target='/wl/'+str(port)
        serve(socketserver.ThreadingTCPServer(('127.0.0.1',port),Local))
    class Browser(Forward):
        target='/wl/web'
    proxy=socketserver.ThreadingTCPServer(('127.0.0.1',0),Browser)
    serve(proxy)
    deny(proxy.server_address,['mail.google.com','drive.google.com','www.googleapis.com'])
    return sp.call(sys.argv[3:]+['--proxy-server=http://127.0.0.1:'+str(proxy.server_address[1])],stderr=sp.DEVNULL)

def connect(rpc,read,p):
    start=threading.Event()
    ready=threading.Event()
    class Page(http.server.BaseHTTPRequestHandler):
        def log_message(self,*a):pass
        def do_GET(self):
            if self.headers.get('Host')!=addr or self.path!='/':
                self.send_error(404);return
            self.send_response(200)
            self.send_header('Content-Type','text/html; charset=utf-8')
            self.send_header('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'")
            self.end_headers()
            self.wfile.write(b"""<!doctype html><title>WD Vault OS | Sign in</title>
            <style>body{font:17px/1.5 sans-serif;background:#151329;color:#f7f4ff;max-width:580px;margin:2vh auto;padding:16px}
            b{font-size:15px;letter-spacing:2px;color:#cabaff}button{cursor:pointer;font:bold 18px sans-serif;padding:16px 23px;border-radius:12px;border:none;background:#c1f2df}</style>
            <b>WD VAULT OS &nbsp; / &nbsp; SIGN IN</b>
            <h1>Connect Willow to ChatGPT</h1>
            <p>Use your usual ChatGPT sign-in. Willow keeps this connection separate.</p>
            <p>You can sign in with Google. No notes or messages are sent during sign-in.</p>
            <form action="/connect" method="post"><button autofocus>Connect with ChatGPT</button></form>
            <p><small>If you get stuck, close this window to return to Willow. Your place is saved.</small></p>""")
        def do_POST(self):
            if self.path!='/connect' or self.headers.get('Origin')!='http://'+addr or start.is_set():
                self.send_error(403);return
            start.set()
            if not ready.wait(30):self.send_error(503);return
            self.send_response(303)
            self.send_header('Location',url)
            self.send_header('Cache-Control','no-store')
            self.send_header('Referrer-Policy','no-referrer')
            self.end_headers()
    landing=http.server.ThreadingHTTPServer(('127.0.0.1',0),Page)
    addr='127.0.0.1:'+str(landing.server_port)
    serve(landing)
    def relay(port):
        listener=socketserver.ThreadingUnixStreamServer('/wl/'+str(port),Return)
        listener.port=port
        serve(listener)
    relay(landing.server_port)
    args=['bwrap','--die-with-parent','--unshare-pid','--unshare-net','--ro-bind','/wl','/wl','--ro-bind','/trial.py','/trial.py','--ro-bind','/usr','/usr','--symlink','usr/bin','/bin','--symlink','usr/lib','/lib','--symlink','usr/lib','/lib64','--ro-bind','/etc','/etc','--proc','/proc','--dev','/dev','--tmpfs','/tmp','--tmpfs','/dev/shm','--dir','/run/display','--ro-bind','/wl/socket','/run/display/wayland-1','--setenv','XDG_RUNTIME_DIR','/run/display','--setenv','WAYLAND_DISPLAY','wayland-1','--setenv','HOME','/tmp/browser','--dir','/tmp/browser','--chdir','/tmp/browser','/usr/bin/python','-I','-u','/trial.py','browser',str(landing.server_port),'/usr/bin/chromium','--disable-background-networking','--disable-sync','--disable-quic','--disable-gpu','--disable-extensions','--no-first-run','--no-default-browser-check','--ozone-platform=wayland','--incognito','--user-data-dir=/tmp/clean','http://'+addr+'/']
    print('Opening isolated browser | waiting for user')
    browser=sp.Popen(args)
    try:
        while not start.wait(1):check(browser.poll() is None,'Browser closed')
        login=rpc('account/login/start',type='chatgpt')
        url=login['authUrl']
        check(urlsplit(url).scheme=='https' and urlsplit(url).hostname in AUTH,'Unexpected destination')
        callback=urlsplit(parse_qs(urlsplit(url).query)['redirect_uri'][0])
        check(callback.hostname in ('localhost','127.0.0.1') and callback.port in (1455,1457),'Unexpected callback')
        relay(callback.port)
        ready.set()
        print('Waiting for official callback')
        def cancel_closed():
            browser.wait()
            if not complete.is_set():p.terminate()
        complete=threading.Event()
        threading.Thread(target=cancel_closed,daemon=True).start()
        while True:
            msg=read()
            if msg.get('method')=='account/login/completed' and msg['params'].get('loginId')==login['loginId']:
                check(msg['params']['success'],'Sign-in incomplete')
                complete.set()
                break
    finally:
        landing.shutdown()
        browser.terminate()
        try:browser.wait(4)
        except sp.TimeoutExpired:browser.kill()

if __name__=='__main__':
    if len(sys.argv)==1:outer()
    elif sys.argv[1]=='browser':sys.exit(browser_net())
    else:inner()


