# Local stand-in for Supabase Auth and Storage, proxying /rest to PostgREST. Test use only.
import base64, hashlib, hmac, json, os, subprocess, time, uuid, urllib.request, urllib.error
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
SECRET = os.environ['JWT_SECRET'].encode(); DIST = '/tmp/e2e/dist'
b = lambda o: base64.urlsafe_b64encode(json.dumps(o).encode()).rstrip(b'=').decode()
def sql(q): return subprocess.run(['psql','-h','127.0.0.1','-U','postgres','-d','rx_test','-qtAX','-v','ON_ERROR_STOP=1','-c',q],capture_output=True,text=True,check=True).stdout.strip()
FACTORS = {}
def session(i, email, aal='aal1'):
    exp = int(time.time()) + 3600
    body = b({'alg':'HS256','typ':'JWT'}) + '.' + b({'sub':i,'role':'authenticated','aal':aal,'exp':exp,'email':email})
    t = body + '.' + base64.urlsafe_b64encode(hmac.new(SECRET, body.encode(), hashlib.sha256).digest()).rstrip(b'=').decode()
    return {'access_token':t,'refresh_token':f'{i}:{email}:{aal}','token_type':'bearer','expires_in':3600,'expires_at':exp,'user':{'id':i,'email':email,'aud':'authenticated','role':'authenticated','app_metadata':{},'user_metadata':{},'factors':FACTORS.get(i,[])}}
q = lambda s: s.replace("'", "''")
class H(BaseHTTPRequestHandler):
    def log_message(self,*a): pass
    def send(self, code, body, ctype='application/json'):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(code); self.send_header('Content-Type', ctype); self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data)
    def handle_any(self):
        raw = self.rfile.read(int(self.headers.get('Content-Length') or 0))
        p = self.path
        if p.startswith('/api/auth'):
            h = {k: v for k, v in self.headers.items() if k.lower() in ('authorization','content-type','cookie','origin','host','x-rx')}
            try: r = urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:4001' + p, raw, h, method='POST'))
            except urllib.error.HTTPError as e: r = e
            data = r.read(); self.send_response(r.status)
            for k in ('Content-Type', 'Set-Cookie'):
                if r.headers.get(k): self.send_header(k, r.headers[k])
            self.send_header('Content-Length', str(len(data))); self.end_headers(); self.wfile.write(data); return
        if p.startswith('/rest/v1'):
            h = {k: v for k, v in self.headers.items() if k.lower() in ('authorization','content-type','prefer','accept','content-profile','accept-profile')}
            if h.get('Authorization') == 'Bearer local-anon': del h['Authorization']
            try:
                with urllib.request.urlopen(urllib.request.Request('http://127.0.0.1:3999' + p[8:], raw or None, h, method=self.command)) as r: return self.send(r.status, r.read())
            except urllib.error.HTTPError as e:
                body = e.read(); print('API ERROR', self.command, p[:120], body[:300], flush=True); return self.send(e.code, body)
        if p.startswith('/auth/v1/signup'):
            d = json.loads(raw); i = str(uuid.uuid4())
            sql(f"insert into auth.users values ('{i}','{q(d['email'])}',now(),'{q(json.dumps(d.get('data') or {}))}')"); return self.send(200, session(i, d['email']))
        if p.startswith('/auth/v1/token'):
            d = json.loads(raw)
            if 'refresh_token' in d:
                parts = d['refresh_token'].split(':')
                return self.send(200, session(parts[0], parts[1], parts[2]))
            i = sql(f"select id from auth.users where email='{q(d.get('email',''))}'")
            return self.send(200, session(i, d['email'])) if i else self.send(400, {'error_description':'Invalid login'})
        if p.startswith('/auth/v1/user') or p.startswith('/auth/v1/factors'):
            c = self.headers['Authorization'].split()[1].split('.')[1]
            who = json.loads(base64.urlsafe_b64decode(c + '=' * (-len(c) % 4)))
            i, email = who['sub'], who['email']
            if p.startswith('/auth/v1/user'): return self.send(200, session(i, email)['user'])
            if p.endswith('/challenge'): return self.send(200, {'id':'c1','type':'totp','expires_at':int(time.time())+60})
            if p.endswith('/verify'):
                if json.loads(raw)['code'] != '123456': return self.send(422, {'msg':'Invalid TOTP code'})
                for f in FACTORS[i]: f['status'] = 'verified'
                return self.send(200, session(i, email, 'aal2'))
            FACTORS[i] = [{'id':str(uuid.uuid4()),'factor_type':'totp','status':'unverified'}]
            svg = '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'
            return self.send(200, {'id':FACTORS[i][0]['id'],'type':'totp','totp':{'qr_code':svg,'secret':'TESTSECRET','uri':'otpauth://x'}})
        if p.startswith('/auth/v1'): return self.send(204 if 'logout' in p else 200, {})
        if p.startswith('/storage'): return self.send(200, [])
        if p.startswith('/functions/v1/invite-technician'): return self.send(200, {'status':'sent'})  # stands in for the real email function
        if p.startswith('/functions'): return self.send(503, {'error':'The AI assistant is not switched on yet (no API key configured).'})
        f = DIST + p.split('?')[0]
        if not os.path.isfile(f): f = DIST + '/index.html'
        ctype = {'js':'text/javascript','css':'text/css','html':'text/html','png':'image/png'}.get(f.rsplit('.',1)[-1], 'application/octet-stream')
        self.send(200, open(f,'rb').read(), ctype)
    do_GET = do_POST = do_PATCH = do_DELETE = do_PUT = do_HEAD = handle_any
ThreadingHTTPServer(('127.0.0.1', 4000), H).serve_forever()
