import subprocess,json,os,re
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
os.makedirs('/tmp/w',exist_ok=True)
s=json.loads(subprocess.check_output(['node','--input-type=module','-e',"import {sampleCsvs} from '/home/claude/wiw/src/sample.js';console.log(JSON.stringify(sampleCsvs('2026-11')))"]))
open('/tmp/w/bank.csv','w').write(s['bank']); open('/tmp/w/card.csv','w').write(s['card'])
# bank PDF with deposit/withdrawal/balance columns; card PDF with sections
def pdf(path,rows):
    c=canvas.Canvas(path); c.setFont('Helvetica',9); y=800
    for r in rows:
        for x,t,right in r: (c.drawRightString if right else c.drawString)(x,y,t)
        y-=14
    c.save()
L=lambda x,t:(x,t,0); R=lambda x,t:(x,t,1)
pdf('/tmp/w/bankst.pdf',[[L(40,'Example Bank  Statement period 12/08/2025 through 01/07/2026')],[L(40,'Beginning balance'),R(560,'$1,000.00')],[L(40,'Date'),L(90,'Description'),R(380,'Deposits'),R(470,'Withdrawals'),R(560,'Balance')],
 [L(40,'12/10'),L(90,'EXAMPLE CORP TRANSFERRED WAGES'),R(380,'2,000.00')],[L(40,'12/15'),L(90,'PECO ENERGY BILL 12/14'),R(470,'140.25'),R(560,'2,859.75')],[L(40,'01/02'),L(90,'OAKRIDGE RENT'),R(470,'1,500.00'),R(560,'1,359.75')],[L(40,'Ending balance'),R(560,'$1,359.75')]])
pdf('/tmp/w/cardst.pdf',[[L(40,'Example Card  Closing date 11/20/2026')],[L(40,'Previous Balance'),R(560,'$500.00')],[L(40,'New Balance'),R(560,'$112.30')],[L(40,'Minimum Payment Due $25.00  Due date 12/15/2026  Credit limit $5,000')],[L(40,'Payments and Credits')],[L(40,'11/05'),L(90,'PAYMENT THANK YOU'),R(560,'$500.00')],[L(40,'Purchases')],[L(40,'11/02'),L(80,'11/03'),L(130,'GIANT 6442 NORTH WALES PA'),R(560,'82.30')],[L(40,'11/09'),L(80,'11/10'),L(130,'WAWA 8041'),R(560,'30.00')]])
pdf('/tmp/w/bad.pdf',[[L(40,'Example Bank 11/01/2026 through 11/30/2026')],[L(40,'Beginning balance'),R(560,'$100.00')],[L(40,'11/05'),L(90,'SHOP'),R(560,'10.00')],[L(40,'Ending balance'),R(560,'$50.00')]])
open('/tmp/w/evil.csv','w').write('Date,Description,Amount\n11/02/2026,"<img src=x onerror=window.PWNED=1><script>window.PWNED=1</script>",-5.00\n')
url='file:///home/claude/wiw/dist/where-it-went.html'
def go(pg,n): pg.select_option('#view',label=n); pg.wait_for_timeout(150)
def ok(n,c): print('ok  ' if c else 'FAIL',n)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1280,'height':900},accept_downloads=True); g=ctx.new_page(); reqs=[];errs=[]
    ctx.on('request',lambda r:reqs.append(r.url) if not r.url.startswith(('data:','blob:')) and '/where-it-went' not in r.url else None); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    g.goto(url); g.wait_for_selector('form'); g.screenshot(path='/tmp/w/gate.png')
    def create(n,pw):
        g.fill('[name=name]',n); g.fill('[name=p]',pw);g.fill('[name=p2]',pw);g.check('[type=checkbox]');g.click('text=Create space');g.wait_for_selector('.drop')
    def imp(files,name=None):
        g.set_input_files('#files',files); g.wait_for_selector('dialog[open]')
        if name: g.fill('[name=aname]',name)
    def add(): g.click('dialog button.go')
    create('Asha','correct horse one'); imp(['/tmp/w/bank.csv','/tmp/w/card.csv'],'Checking'); g.screenshot(path='/tmp/w/preview.png'); add(); g.fill('[name=aname]','Visa'); ok('card type guessed',g.input_value('[data-p=type]')=='card'); add(); g.wait_for_selector('.say')
    print('    ',g.inner_text('.say')); g.wait_for_timeout(500); g.screenshot(path='/tmp/w/month.png',full_page=True)
    imp(['/tmp/w/card.csv']); ok('account remembered',g.input_value('[data-p=acct]')!=''); add(); g.wait_for_timeout(400); ok('re-import skipped: '+g.inner_text('#toast'),'Added 0' in g.inner_text('#toast'))
    g.click('.strip .x >> nth=0'); g.wait_for_timeout(100); ok('category opens',g.locator('.sublist').count()==1)
    go(g,'Transactions'); g.fill('#q','target'); g.wait_for_timeout(400); g.click('.t >> nth=0'); g.select_option('[name=cat]','Groceries'); g.select_option('[name=fx]','1'); g.screenshot(path='/tmp/w/edit.png'); g.click('text=Save changes'); g.wait_for_timeout(300)
    go(g,'Fixed expenses'); ok('override reaches bills','Target' in g.inner_text('main')); g.wait_for_timeout(200); g.screenshot(path='/tmp/w/bills.png',full_page=True)
    go(g,'Files and privacy'); 
    with g.expect_download() as d: g.click('text=Download encrypted backup')
    ok('backup file name is neutral: '+d.value.suggested_filename,d.value.suggested_filename.startswith('where-it-went-backup-')); d.value.save_as('/tmp/w/bk.json'); bk=open('/tmp/w/bk.json').read()
    with g.expect_download() as d: g.click('text=Download CSV')
    d.value.save_as('/tmp/w/out.csv'); n=len(s['bank'].splitlines())+len(s['card'].splitlines())-2; ok(f'CSV export has all {n} rows',len(open('/tmp/w/out.csv').read().splitlines())==n+1)
    raw=g.evaluate("""()=>new Promise(k=>{const r=indexedDB.open('where-it-went');r.onsuccess=()=>{const q=r.result.transaction('vaults').objectStore('vaults').getAll();q.onsuccess=()=>k(JSON.stringify(q.result))}})""")
    ok('stored data and backup are unreadable without passphrase',not re.search('"name"|OAKRIDGE|PECO|Checking|198500',raw+bk) and 'OAKRIDGE' in open('/tmp/w/out.csv').read())
    ok('localStorage/cookies empty',g.evaluate('localStorage.length+sessionStorage.length+document.cookie.length')==0)
    g.click('header >> text=Lock'); g.click('text=Create another space'); g.wait_for_selector('[name=p2]'); create('Ravi','another secret two'); ok('second person starts empty',g.locator('.drop').count()==1)
    imp(['/tmp/w/evil.csv'],'X'); add(); g.wait_for_timeout(400); go(g,'Transactions'); g.wait_for_timeout(200); ok('hostile description is inert',g.evaluate('window.PWNED')is None and '<img' in g.inner_text('main'))
    g.click('header >> text=Lock'); g.fill('[name=p]','another secret two'); g.click('text=Unlock'); g.wait_for_timeout(1500); ok("Ravi's passphrase can't open Asha's space",'does not open' in g.inner_text('.err')) if False else ok('each passphrase opens only its own space',g.locator('#view').count()==1 and 'OAKRIDGE' not in g.inner_text('main')); g.click('header >> text=Lock'); g.fill('[name=p]','not a passphrase'); g.click('text=Unlock'); g.wait_for_selector('.err:has-text("does not open anything")')
    ok('nothing left on the page after lock','Oakridge' not in g.content().split('<script>')[0])
    g.fill('[name=p]','correct horse one'); g.click('text=Unlock'); g.wait_for_selector('.months'); ok('data survives lock',True); g.reload(); g.wait_for_selector('[data-f=unlock]'); ok('reload locks',True)
    # customize + names
    g.fill('[name=p]','correct horse one'); g.click('text=Unlock'); g.wait_for_selector('.months'); ok('name shows after unlock',g.inner_text('.who')=='Asha')
    go(g,'Files and privacy'); g.fill('[data-f=name] input','Asha K'); g.click('text=Save name'); g.wait_for_timeout(300); g.click('header >> text=Lock'); g.wait_for_selector('[data-f=unlock]'); g.fill('[name=p]','correct horse one'); g.click('text=Unlock'); g.wait_for_selector('.months'); ok('changed name is kept',g.inner_text('.who')=='Asha K')
    go(g,'Customize'); g.wait_for_timeout(200); g.screenshot(path='/tmp/w/custom.png',full_page=True)
    g.uncheck('[data-s=bar]'); g.click('[aria-label="Move Where the rest went down"]'); g.click('[aria-label="Move Where the rest went down"]')
    g.fill('[data-l=Dining]','Eating out'); g.press('[data-l=Dining]','Tab'); g.check('[data-x=Pets]'); g.fill('[name=n]','Kids'); g.click('button:text-is("Add category")'); ok('category added',g.locator('input[value=Kids]').count()==1)
    g.fill('[name=n]','eating out'); g.click('button:text-is("Add category")'); g.wait_for_timeout(100); ok('duplicate name refused','already has that name' in g.inner_text('[data-f=addcat] .err'))
    g.click('[aria-label="Remove Cash"]'); g.select_option('[name=to]','Dining'); g.click('dialog >> text=Remove category'); g.wait_for_timeout(400)
    g.click('header >> text=Lock'); g.fill('[name=p]','correct horse one'); g.click('text=Unlock'); g.wait_for_selector('.months'); m=g.inner_text('main'); ok('layout and categories survive lock',g.locator('.strip').count()==0 and 'Eating out' in m and '\nCash\n' not in m and m.index('Fixed expenses in')<m.index('Where the rest went') and '$4,936' in m); g.screenshot(path='/tmp/w/month2.png',full_page=True)
    open('/tmp/w/Testname_stmt.csv','w').write('Date,Description,Amount\n11/03/2026,EXAMPLE DES:PAY ID:1 INDN:OTHERPERSON Q CO ID:9 PPD,-7.00\n11/04/2026,ZELLE PAYMENT TO TESTNAME SURNAM,-8.00\n')
    imp(['/tmp/w/Testname_stmt.csv']); g.select_option('[data-p=acct]',''); g.fill('[name=aname]','Testname checking'); ok('statement text is left as it was','OTHERPERSON' in g.inner_text('dialog')); add(); g.wait_for_timeout(300)
    go(g,'Files and privacy'); g.fill('[name=w]','Testname, Surnam'); g.click('text=Hide these words'); g.wait_for_timeout(400); pg=g.inner_text('#app'); go(g,'Transactions'); g.fill('#q','zelle'); g.wait_for_timeout(400); pg+=g.inner_text('#app'); ok('hidden words gone everywhere',not re.search('testname|surnam',pg,re.I) and '[hidden]' in pg)
    g.click('header >> text=Lock')
    # data saved by the first version: readable name must vanish
    g.evaluate("""()=>new Promise(k=>{const r=indexedDB.open('where-it-went');r.onsuccess=()=>{const s=r.result.transaction('vaults','readwrite').objectStore('vaults');s.getAll().onsuccess=e=>{for(const x of e.target.result)s.put({...x,name:'OLDNAME'})};s.transaction.oncomplete=()=>{r.result.close();k(1)}}})""")
    g.reload(); g.wait_for_selector('[data-f=unlock]'); ok('no name on lock screen',not re.search('Asha|Ravi|OLDNAME',g.inner_text('body'))); g.screenshot(path='/tmp/w/gate2.png')
    raw=g.evaluate("""()=>new Promise(k=>{const r=indexedDB.open('where-it-went');r.onsuccess=()=>{r.result.transaction('vaults').objectStore('vaults').getAll().onsuccess=e=>{r.result.close();k(JSON.stringify(e.target.result))}}})"""); ok('no readable name in storage','Asha' not in raw and 'OLDNAME' not in raw and '"name"' not in raw and 'OLDNAME' not in g.inner_text('body'))
    g.click('text=Create another space'); g.wait_for_selector('[name=p2]'); g.fill('[name=p]','correct horse one'); g.fill('[name=p2]','correct horse one'); g.check('[type=checkbox]'); g.click('button:text-is("Create space")'); g.wait_for_selector('.err:has-text("different passphrase")'); ok('a passphrase cannot be reused',True); g.click('button:text-is("Back")'); g.wait_for_selector('[data-f=unlock]')
    # PDFs
    g.fill('[name=p]','another secret two'); g.click('text=Unlock'); g.wait_for_selector('#view')
    imp(['/tmp/w/bankst.pdf','/tmp/w/cardst.pdf','/tmp/w/bad.pdf'],'PB'); t=g.inner_text('dialog'); g.screenshot(path='/tmp/w/pdf.png'); ok('bank PDF balances, year rollover','match the statement' in t and 'Dec 10 2025 to Jan 2 2026' in t and '$1,640.25' in t and '$2,000.00' in t); add()
    t=g.inner_text('dialog'); ok('card PDF balances','match the statement' in t and '$112.30' in t and '$500.00' in t); g.fill('[name=aname]','PC'); add(); t=g.inner_text('dialog'); ok('misread PDF warns','$40.00 away' in t); g.click('text=Skip this file'); g.wait_for_timeout(300)
    # passphrase change, tamper, restore in a clean browser
    go(g,'Files and privacy'); g.fill('[name=old]','another secret two'); g.fill('[name=p]','brand new phrase'); g.fill('[name=p2]','brand new phrase'); g.click('form >> text=Change passphrase'); g.wait_for_selector('#toast:has-text("Passphrase changed")'); g.click('header >> text=Lock'); g.fill('[name=p]','brand new phrase'); g.click('text=Unlock'); g.wait_for_selector('#view'); ok('passphrase change works',True)
    try: r=g.evaluate("fetch('https://example.com').then(()=>'sent','x').catch(e=>'blocked')")
    except Exception as e: r='blocked'
    ok('network call from the page is blocked: '+r,r=='blocked'); errs=[e for e in errs if 'example.com' not in e and 'Fetch API' not in e]
    c2=b.new_context(viewport={'width':390,'height':844},color_scheme='dark',has_touch=True,is_mobile=True); h=c2.new_page(); h.goto(url); o=json.load(open('/tmp/w/bk.json')); o['name']='OLDNAME'; json.dump(o,open('/tmp/w/bk.json','w')); h.set_input_files('#bk','/tmp/w/bk.json'); h.fill('dialog [name=p]','correct horse one'); h.click('dialog >> text=Restore >> nth=-1'); h.wait_for_selector('.months'); ok('backup restores on another device, with name',h.inner_text('.who')=='Asha'); h.wait_for_timeout(400); h.screenshot(path='/tmp/w/mob.png',full_page=True); ok('no sideways scroll on phone',h.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    h.click('header >> text=Lock'); h.click('text=sample data'); h.wait_for_selector('.months'); ok('sample opens',True)
    c3=b.new_context(viewport={'width':1280,'height':900}); g=c3.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.goto(url); g.wait_for_selector('[name=p2]'); create('Z','card notice phrase'); imp(['/tmp/w/bank.csv'],'B'); add(); g.wait_for_selector('.months')
    N='text=went to a credit card'; say=g.inner_text('.say'); ok('card notice shows by default',g.locator(N).count()==1); g.screenshot(path='/tmp/w/note.png'); g.click('text=Hide this notice'); g.wait_for_timeout(400); ok('notice hides, totals same',g.locator(N).count()==0 and g.inner_text('.say')==say)
    g.click('header >> text=Lock'); g.fill('[name=p]','card notice phrase'); g.click('text=Unlock'); g.wait_for_selector('.months'); ok('stays hidden after lock',g.locator(N).count()==0)
    go(g,'Customize'); ok('switch is off',not g.is_checked('[data-k=card]')); g.check('[data-k=card]'); g.wait_for_timeout(300); go(g,'Month'); ok('switch brings it back',g.locator(N).count()==1)
    import shutil; shutil.copy('/home/claude/wiw/dist/where-it-went.html','/tmp/w/where-it-went-v5.html'); g=ctx.new_page(); g.goto('file:///tmp/w/where-it-went-v5.html'); g.wait_for_selector('[data-f=unlock]'); ok('same data from a differently named file',True)
    ok('lock screen: version, masked, nothing for a password manager','Version 11' in g.inner_text('body') and g.locator('input[type=password]').count()==0 and g.evaluate("getComputedStyle(document.querySelector('[name=p]')).webkitTextSecurity")=='disc'); g.fill('[name=p]','correct horse one'); g.screenshot(path='/tmp/w/v5.png'); g.click('text=Unlock'); g.wait_for_selector('.months'); ok('unlocks there',g.inner_text('.who')=='Asha K')
    g=ctx.new_page(); g.goto(url); g.fill('[name=p]','correct horse one'); g.click('text=Unlock'); g.wait_for_selector('.months'); g.click('[data-a=cmp]'); g.wait_for_selector('#cm'); g.select_option('#cm','2026-11'); g.select_option('#cb','prev'); g.wait_for_selector('.dv'); h1=g.inner_text('.say'); print('    ',h1); ok('compare headline',' than in October' in h1 or 'about the same' in h1)
    ok('compare shows money in and left over','left over, was' in g.inner_text('main') and 'came in, was' in g.inner_text('main')); ok('drivers listed','Best Buy' in g.inner_text('main') and 'One-time purchase' in g.inner_text('main')); g.click('.dv >> nth=0'); g.wait_for_timeout(200); ok('matched rows open',g.locator('.mr').count()>0); g.screenshot(path='/tmp/w/cmp.png',full_page=True)
    g.select_option('#cb','avg'); g.wait_for_timeout(200); ok('average baseline','than usual' in g.inner_text('.say') or 'as usual' in g.inner_text('.say'))
    g.set_viewport_size({'width':390,'height':844}); g.wait_for_timeout(200); ok('compare fits a phone',g.evaluate('document.documentElement.scrollWidth<=innerWidth')); g.click('.dv >> nth=1'); g.wait_for_timeout(200); g.screenshot(path='/tmp/w/cmpm.png',full_page=True)
    g=ctx.new_page(); g.set_viewport_size({'width':1280,'height':900}); g.goto(url); g.fill('[name=p]','correct horse one'); g.click('text=Unlock'); g.wait_for_selector('.months'); g.click('.mo:has-text("Oct")'); g.wait_for_timeout(200); t=g.inner_text('main'); print('     ',t[t.index('came in')-12:t.index('came in')+80].replace('\n',' '))
    ok('month shows money in and left over','came in' in t and 'left over' in t and '$5,782' in t and 'moved to savings' in t); ok('income line on chart',g.locator('.mo .inc').count()>=8); g.screenshot(path='/tmp/w/inc.png')
    import datetime as dt
    c4=b.new_context(viewport={'width':1280,'height':900}); g=c4.new_page(); g.on('pageerror',lambda e:errs.append(str(e))); g.clock.set_fixed_time(dt.datetime(2026,12,5,10,0)); g.goto(url); g.wait_for_selector('[name=p2]'); create('P','plan test phrase')
    imp(['/tmp/w/bank.csv','/tmp/w/card.csv'],'Checking'); add(); g.fill('[name=aname]','Visa'); add(); g.wait_for_selector('.months')
    go(g,'Plan'); g.wait_for_selector('[data-pv=head]'); m=g.inner_text('main'); print('     ',g.inner_text('[data-pv=head]'),'|',g.inner_text('[data-pv=sub]'))
    ok('plan: stale data note','newest transactions are from' in m); ok('plan: expected pay and bills','Oakridge Mortgage Pymt' in m and 'Example Corp' in m and 'expected' in m)
    h0=g.inner_text('[data-pv=head]'); g.locator('[data-plan=save]').fill('800'); g.wait_for_timeout(300); ok('plan: slider updates live',g.inner_text('[data-pv=save]')=='$800' and g.inner_text('[data-pv=head]')!=h0 and 'full months' in g.inner_text('[data-pv=real]'))
    g.fill('#afford','400'); g.wait_for_timeout(100); ok('plan: afford check '+g.inner_text('[data-pv=afford]'),g.inner_text('[data-pv=afford]').startswith(('Yes','Not within')))
    g.click('text=Add a purchase'); g.fill('[name=amt]','42.50'); g.fill('[name=desc]','Dinner out'); g.fill('[name=date]','2026-12-03'); g.select_option('[name=cat]','Dining'); g.click('text=Add purchase'); g.wait_for_timeout(400)
    ok('quick-add counts in the plan',g.inner_text('[data-pv=used]').startswith('$43 of'))
    g.screenshot(path='/tmp/w/plan.png',full_page=True)
    open('/tmp/w/dec.csv','w').write('Date,Description,Amount\n12/04/2026,LUCIA TRATTORIA,-42.50\n')
    imp(['/tmp/w/dec.csv']); add(); g.wait_for_timeout(500); ok('statement replaces the hand-added purchase: '+g.inner_text('#toast'),'matched 1 purchase' in g.inner_text('#toast'))
    g.click('header >> text=Lock'); g.fill('[name=p]','plan test phrase'); g.click('text=Unlock'); g.wait_for_selector('#view'); go(g,'Plan'); g.wait_for_selector('[data-plan=save]'); ok('savings amount kept',g.input_value('[data-plan=save]')=='800')
    go(g,'Share of income'); g.wait_for_selector('#shm'); g.select_option('#shm','2026-10'); g.wait_for_timeout(200); ok('share of income view in %: '+g.inner_text('.say'),'% of what came in' in g.inner_text('.say') and '%' in g.inner_text('.strip')); g.screenshot(path='/tmp/w/share.png',full_page=True)
    go(g,'Per year'); g.wait_for_timeout(200); ok('per year view: '+g.inner_text('.say'),'a year' in g.inner_text('.say') and 'Hulu, stopped' in g.inner_text('main')); g.screenshot(path='/tmp/w/yearly.png',full_page=True)
    go(g,'Customize'); g.uncheck('[data-vw=compare]'); g.wait_for_timeout(200); g.select_option('[data-vf="1"]','plan'); g.wait_for_timeout(300); ok('hidden view leaves the menu',g.locator('#view option[value=compare]').count()==0)
    g.click('header >> text=Lock'); g.fill('[name=p]','plan test phrase'); g.click('text=Unlock'); g.wait_for_selector('[data-pv=head]'); ok('opens on the chosen view',g.input_value('#view')=='plan')
    g.set_viewport_size({'width':390,'height':844}); g.wait_for_timeout(200); ok('plan fits a phone',g.evaluate('document.documentElement.scrollWidth<=innerWidth')); g.screenshot(path='/tmp/w/planm.png',full_page=True)
    for v in ['Share of income','Per year']: go(g,v); g.wait_for_timeout(200); ok(v+' fits a phone',g.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    g.set_viewport_size({'width':1280,'height':900})
    for v,sel,want in [('Trends','.tg','Category'),('Calendar','.cal','Between paydays'),('Small habits','.say','a year'),('Needs and wants','.nw','rule of thumb')]:
        go(g,v); g.wait_for_selector(sel); ok(v+' view: '+g.inner_text('.say')[:80],want in g.inner_text('main')); g.screenshot(path='/tmp/w/v_'+v.split()[0].lower()+'.png',full_page=True)
    g.set_viewport_size({'width':390,'height':844})
    for v in ['Trends','Calendar','Small habits','Needs and wants']: go(g,v); ok(v+' fits a phone',g.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    g.screenshot(path='/tmp/w/v_needs_m.png',full_page=True); go(g,'Calendar'); g.screenshot(path='/tmp/w/v_cal_m.png',full_page=True)
    ok('zero network requests: '+str(reqs),not [r for r in reqs if 'example.com' not in r]); ok('no page errors '+str(errs[:3]),not errs); b.close()
