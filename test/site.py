import subprocess,time,json
from playwright.sync_api import sync_playwright
srv=subprocess.Popen(['python3','-m','http.server','8765','-d','/home/claude/wiw'],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL); time.sleep(1)
def ok(n,c): print('ok  ' if c else 'FAIL',n)
try:
  with sync_playwright() as p:
    b=p.chromium.launch(); c=b.new_context(viewport={'width':390,'height':844},is_mobile=True,has_touch=True); g=c.new_page(); errs=[]; reqs=[]
    g.on('console',lambda m:errs.append(m.text) if m.type in('error','warning') else None); g.on('pageerror',lambda e:errs.append(str(e))); c.on('request',lambda r:reqs.append(r.url))
    g.goto('http://localhost:8765/'); g.wait_for_selector('[name=p2]'); g.wait_for_timeout(1500)
    cdp=c.new_cdp_session(g); m=cdp.send('Page.getAppManifest'); ok('manifest loads without errors '+str(m.get('errors')),m.get('url','').endswith('manifest.webmanifest') and not m.get('errors') and json.loads(m['data'])['display']=='standalone')
    try: inst=cdp.send('Page.getInstallabilityErrors'); ok('installable '+str(inst['installabilityErrors']),not inst['installabilityErrors'])
    except Exception as e: print('     installability check unavailable:',str(e)[:80])
    for f in ['icons/icon-192.png','icons/icon-512.png','icons/icon-maskable-512.png','icons/apple-touch-icon.png']: ok(f, g.request.get('http://localhost:8765/'+f).status==200)
    g.fill('[name=p]','phone test phrase'); g.fill('[name=p2]','phone test phrase'); g.check('[type=checkbox]'); g.click('button:text-is("Create space")'); g.wait_for_selector('.drop'); ok('creates a space when hosted',True)
    ok('only its own files requested '+str(sorted(set(reqs))),all(r.startswith('http://localhost:8765/') or r.startswith('data:') for r in reqs)); ok('no console errors '+str(errs),not errs); b.close()
finally: srv.terminate()
