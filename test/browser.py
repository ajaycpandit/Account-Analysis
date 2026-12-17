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
def ok(n,c): print('ok  ' if c else 'FAIL',n)
with sync_playwright() as p:
    b=p.chromium.launch(); ctx=b.new_context(viewport={'width':1280,'height':900},accept_downloads=True); g=ctx.new_page(); reqs=[];errs=[]
    ctx.on('request',lambda r:reqs.append(r.url) if not r.url.startswith(('data:','blob:')) and 'where-it-went.html' not in r.url else None); g.on('pageerror',lambda e:errs.append(str(e))); g.on('console',lambda m:errs.append(m.text) if m.type=='error' else None)
    g.goto(url); g.wait_for_selector('form'); g.screenshot(path='/tmp/w/gate.png')
    def create(n,pw):
        g.fill('[name=name]',n);g.fill('[name=p]',pw);g.fill('[name=p2]',pw);g.check('[type=checkbox]');g.click('text=Create space');g.wait_for_selector('.drop')
    def imp(files,name=None):
        g.set_input_files('#files',files); g.wait_for_selector('dialog[open]')
        if name: g.fill('[name=aname]',name)
    def add(): g.click('dialog button.go')
    create('Asha','correct horse one'); imp(['/tmp/w/bank.csv','/tmp/w/card.csv'],'Checking'); g.screenshot(path='/tmp/w/preview.png'); add(); g.fill('[name=aname]','Visa'); ok('card type guessed',g.input_value('[data-p=type]')=='card'); add(); g.wait_for_selector('.say')
    print('    ',g.inner_text('.say')); g.wait_for_timeout(500); g.screenshot(path='/tmp/w/month.png',full_page=True)
    imp(['/tmp/w/card.csv']); ok('account remembered',g.input_value('[data-p=acct]')!=''); add(); g.wait_for_timeout(400); ok('re-import skipped: '+g.inner_text('#toast'),'Added 0' in g.inner_text('#toast'))
    g.click('.strip .x >> nth=0'); g.wait_for_timeout(100); ok('category opens',g.locator('.sublist').count()==1)
    g.click('text=Transactions'); g.fill('#q','target'); g.wait_for_timeout(400); g.click('.t >> nth=0'); g.select_option('[name=cat]','Groceries'); g.select_option('[name=fx]','1'); g.screenshot(path='/tmp/w/edit.png'); g.click('text=Save changes'); g.wait_for_timeout(300)
    g.click('nav >> text=Fixed expenses'); ok('override reaches bills','Target' in g.inner_text('main')); g.wait_for_timeout(200); g.screenshot(path='/tmp/w/bills.png',full_page=True)
    g.click('text=Files and privacy'); 
    with g.expect_download() as d: g.click('text=Download encrypted backup')
    d.value.save_as('/tmp/w/bk.json'); bk=open('/tmp/w/bk.json').read()
    with g.expect_download() as d: g.click('text=Download CSV')
    d.value.save_as('/tmp/w/out.csv'); n=len(s['bank'].splitlines())+len(s['card'].splitlines())-2; ok(f'CSV export has all {n} rows',len(open('/tmp/w/out.csv').read().splitlines())==n+1)
    raw=g.evaluate("""()=>new Promise(k=>{const r=indexedDB.open('where-it-went');r.onsuccess=()=>{const q=r.result.transaction('vaults').objectStore('vaults').getAll();q.onsuccess=()=>k(JSON.stringify(q.result))}})""")
    ok('stored data and backup are unreadable without passphrase',not re.search('OAKRIDGE|PECO|Checking|198500',raw+bk) and 'OAKRIDGE' in open('/tmp/w/out.csv').read())
    ok('localStorage/cookies empty',g.evaluate('localStorage.length+sessionStorage.length+document.cookie.length')==0)
    g.click('header >> text=Lock'); g.click('text=Add another person'); create('Ravi','another secret two'); ok('second person starts empty',g.locator('.drop').count()==1)
    imp(['/tmp/w/evil.csv'],'X'); add(); g.wait_for_timeout(400); g.click('text=Transactions'); g.wait_for_timeout(200); ok('hostile description is inert',g.evaluate('window.PWNED')is None and '<img' in g.inner_text('main'))
    g.click('header >> text=Lock'); g.click('text=Asha'); g.fill('[name=p]','another secret two'); g.click('text=Unlock'); g.wait_for_timeout(1500); ok("Ravi's passphrase can't open Asha's space",'does not open' in g.inner_text('.err'))
    ok('nothing left on the page after lock','Oakridge' not in g.content().split('<script>')[0])
    g.fill('[name=p]','correct horse one'); g.click('text=Unlock'); g.wait_for_selector('.months'); ok('data survives lock',True); g.reload(); g.wait_for_selector('.person'); ok('reload locks',True)
    # PDFs
    g.click('text=Ravi'); g.fill('[name=p]','another secret two'); g.click('text=Unlock'); g.wait_for_selector('nav')
    imp(['/tmp/w/bankst.pdf','/tmp/w/cardst.pdf','/tmp/w/bad.pdf'],'PB'); t=g.inner_text('dialog'); g.screenshot(path='/tmp/w/pdf.png'); ok('bank PDF balances, year rollover','match the statement' in t and 'Dec 10 2025 to Jan 2 2026' in t and '$1,640.25' in t and '$2,000.00' in t); add()
    t=g.inner_text('dialog'); ok('card PDF balances','match the statement' in t and '$112.30' in t and '$500.00' in t); g.fill('[name=aname]','PC'); add(); t=g.inner_text('dialog'); ok('misread PDF warns','$40.00 away' in t); g.click('text=Skip this file'); g.wait_for_timeout(300)
    # passphrase change, tamper, restore in a clean browser
    g.click('text=Files and privacy'); g.fill('[name=old]','another secret two'); g.fill('[name=p]','brand new phrase'); g.fill('[name=p2]','brand new phrase'); g.click('form >> text=Change passphrase'); g.wait_for_selector('#toast:has-text("Passphrase changed")'); g.click('header >> text=Lock'); g.click('text=Ravi'); g.fill('[name=p]','brand new phrase'); g.click('text=Unlock'); g.wait_for_selector('nav'); ok('passphrase change works',True)
    try: r=g.evaluate("fetch('https://example.com').then(()=>'sent','x').catch(e=>'blocked')")
    except Exception as e: r='blocked'
    ok('network call from the page is blocked: '+r,r=='blocked'); errs=[e for e in errs if 'example.com' not in e and 'Fetch API' not in e]
    c2=b.new_context(viewport={'width':390,'height':844},color_scheme='dark',has_touch=True,is_mobile=True); h=c2.new_page(); h.goto(url); h.set_input_files('#bk','/tmp/w/bk.json'); h.fill('dialog [name=p]','correct horse one'); h.click('dialog >> text=Restore >> nth=-1'); h.wait_for_selector('.months'); ok('backup restores on another device',True); h.wait_for_timeout(400); h.screenshot(path='/tmp/w/mob.png',full_page=True); ok('no sideways scroll on phone',h.evaluate('document.documentElement.scrollWidth<=innerWidth'))
    h.click('header >> text=Lock'); h.click('text=sample data'); h.wait_for_selector('.months'); ok('sample opens',True)
    ok('zero network requests: '+str(reqs),not [r for r in reqs if 'example.com' not in r]); ok('no page errors '+str(errs[:3]),not errs); b.close()
