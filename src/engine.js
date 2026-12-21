// Analysis engine: parsing, merchant cleanup, categories, fixed-bill detection, month summaries.
// Pure functions, no DOM and no network. Amounts are integer cents; money out is negative.

export const CATS = ['Housing','Utilities','Phone & internet','Insurance','Loan payments','Subscriptions','Childcare & school',
  'Groceries','Dining','Transport','Shopping','Home & garden','Health','Personal care','Entertainment','Travel','Pets',
  'Gifts & donations','Taxes','Fees & interest','Cash','People (Zelle, Venmo)','Other','Income','Transfers & savings'];
const ALWAYS_FIXED = new Set(['Housing','Utilities','Phone & internet','Insurance','Loan payments','Childcare & school']);
const HABIT = new Set(['Groceries','Dining','Transport']);
export const TRANSFER = 'Transfers & savings', INCOME = 'Income', PEOPLE = 'People (Zelle, Venmo)';

// ---------- dates ----------
const DAY = 864e5;
export const dnum = s => Math.round(Date.UTC(+s.slice(0,4), +s.slice(5,7)-1, +s.slice(8,10)) / DAY);
export const dstr = n => new Date(n*DAY).toISOString().slice(0,10);
export const addMonths = (m, k) => { const i = +m.slice(0,4)*12 + (+m.slice(5,7)-1) + k; return `${Math.floor(i/12)}-${String(i%12+1).padStart(2,'0')}`; };
const monthStart = m => dnum(m+'-01'), monthEnd = m => dnum(addMonths(m,1)+'-01') - 1;
const MON = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,oct:10,nov:11,dec:12};
const mk = (y,m,d) => { y=+y; m=+m; d=+d; if (y<100) y+=2000; if (!(m>=1&&m<=12&&d>=1&&d<=31&&y>1990&&y<2100)) return null;
  const s=`${y}-${String(m).padStart(2,'0')}-${String(d).padStart(2,'0')}`; return dstr(dnum(s))===s ? s : null; };
export function parseDate(v, order='mdy') {
  const s = String(v??'').trim(); let m;
  if ((m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})(?!\d)/))) return mk(m[1],m[2],m[3]);
  if ((m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{4}|\d{2})(?!\d)/))) return order==='dmy' ? mk(m[3],m[2],m[1]) : mk(m[3],m[1],m[2]);
  if ((m = s.match(/^(\d{4})(\d{2})(\d{2})(?!\d{4,}\b.*[a-z])/))) return mk(m[1],m[2],m[3]);
  if ((m = s.match(/^([a-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/i)) && MON[m[1].toLowerCase()]) return mk(m[3],MON[m[1].toLowerCase()],m[2]);
  if ((m = s.match(/^(\d{1,2})[-\s]([a-z]{3})[a-z]*[-\s,]+(\d{4}|\d{2})/i)) && MON[m[2].toLowerCase()]) return mk(m[3],MON[m[2].toLowerCase()],m[1]);
  return null;
}
export function guessOrder(values) {
  let first=0, second=0;
  for (const v of values) { const m = String(v).trim().match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.]\d{2,4}/); if (m) { if (+m[1]>12) first++; if (+m[2]>12) second++; } }
  return first && !second ? 'dmy' : 'mdy';
}

// ---------- amounts ----------
export function parseAmount(v) {
  let s = String(v??'').trim().replace(/[\u2212\u2013]/g,'-'); if (!s) return null;
  const cr = /\bCR\b/i.test(s), dr = /\bDR\b/i.test(s);
  let neg = /^\(.*\)$/.test(s) || /-\s*[$£€₹]?\s*[\d.]/.test(s) || /\d\s*-$/.test(s) || dr;
  s = s.replace(/\b(CR|DR|USD)\b/gi,'').replace(/[^\d.,]/g,'');
  if (!/\d/.test(s)) return null;
  if (/,\d{2}$/.test(s) && !/\.\d{2}$/.test(s)) s = s.replace(/\./g,'').replace(',','.'); else s = s.replace(/,/g,'');
  const n = Math.round(parseFloat(s)*100); if (!isFinite(n)) return null;
  return cr ? n : neg ? -n : n;
}

// ---------- CSV ----------
export function csvRows(text) {
  text = text.replace(/^\uFEFF/,'');
  const head = text.split(/\r?\n/).slice(0,25).join('\n');
  const delim = [',',';','\t','|'].map(d=>[d, head.split(d).length]).sort((a,b)=>b[1]-a[1])[0][0];
  const rows=[]; let row=[], cell='', q=false;
  for (let i=0;i<text.length;i++) { const c=text[i];
    if (q) { if (c==='"') { if (text[i+1]==='"') { cell+='"'; i++; } else q=false; } else cell+=c; }
    else if (c==='"' && !cell.trim()) { q=true; cell=''; }
    else if (c===delim) { row.push(cell.trim()); cell=''; }
    else if (c==='\n'||c==='\r') { if (c==='\r'&&text[i+1]==='\n') i++; row.push(cell.trim()); cell=''; if (row.some(x=>x)) rows.push(row); row=[]; }
    else cell+=c;
  }
  row.push(cell.trim()); if (row.some(x=>x)) rows.push(row);
  return rows;
}
const pick = (h, res, not) => { for (const re of res) { const i = h.findIndex(x => re.test(x) && !(not && not.test(x))); if (i>=0) return i; } return -1; };
function mapHeader(r) {
  const h = r.map(x=>x.toLowerCase().replace(/\s+/g,' ').trim());
  return {
    date: pick(h,[/^(transaction|trans\.?|txn) date/,/^date/,/date/], /due/),
    desc: pick(h,[/^description$/,/^(payee|merchant)/,/description|narration|particulars/,/^(name|memo|details|transaction)$/]),
    amount: pick(h,[/^amount/,/amount/], /debit|credit|withdraw|deposit|balance|foreign/),
    out: pick(h,[/^debits?\b/,/debit|withdraw|money out|paid out/], /type|indicator|card|credit/),
    in: pick(h,[/^credits?\b/,/credit|deposit|money in|paid in/], /type|indicator|card|limit|debit/),
    type: pick(h,[/^(transaction )?type$/,/debit.?credit|credit.?debit|indicator/,/^details$/]),
    cat: pick(h,[/^category$/,/category/])
  };
}
export function readCsv(text) {
  const rows = csvRows(text); if (!rows.length) return { error: 'This file is empty.' };
  let hi=-1, map=null;
  for (let i=0;i<Math.min(rows.length,40);i++) { const m = mapHeader(rows[i]);
    if (m.date>=0 && m.desc>=0 && (m.amount>=0||m.out>=0||m.in>=0) && !parseDate(rows[i][m.date])) { hi=i; map=m; break; } }
  const body = rows.slice(hi+1); let header = hi>=0 ? rows[hi] : null;
  if (!map) { // no header row: work out columns from the contents
    const w = Math.max(...body.map(r=>r.length)), S = body.slice(0,50);
    const score = f => Array.from({length:w},(_,c)=>S.filter(r=>f(r[c]||'')).length/S.length);
    const ds = score(x=>!!parseDate(x)), as = score(x=>/^[-($]*[\d,]+\.\d{2}\)?$/.test(x)), ls = Array.from({length:w},(_,c)=>S.reduce((a,r)=>a+(/[a-z]{3}/i.test(r[c]||'')?(r[c]||'').length:0),0));
    const best = a => a.indexOf(Math.max(...a));
    map = { date: Math.max(...ds)>.6?best(ds):-1, amount: Math.max(...as)>.6?best(as):-1, desc: Math.max(...ls)>0?best(ls):-1, out:-1, in:-1, type:-1, cat:-1 };
    header = Array.from({length:w},(_,i)=>`Column ${i+1}`);
  }
  if (map.out>=0 && map.in>=0) map.amount=-1; else if (map.amount>=0) map.out=map.in=-1;
  return { kind:'csv', header, body, map, order: guessOrder(body.map(r=>r[map.date]||'')), sig: 'csv:'+(hi>=0 ? header.join('|').toLowerCase() : 'none'+header.length) };
}
const CARD_PAY = /payment.{0,14}thank|automatic payment|autopay payment|online payment|mobile payment|payment received|electronic payment|internet payment/i;
const INCOME_RE = /payroll|direct dep|dir dep|salary|\bpaycheck\b|interest (paid|earned|payment)|dividend|tax ref|treas 310|soc sec|unemploy/i;
export function csvTx(f, map=f.map, order=f.order) {
  let raw=[], bad=0;
  for (const r of f.body) {
    const date = parseDate(r[map.date], order), desc = (r[map.desc]||'').replace(/\s+/g,' ').trim(); let amt=null;
    if (map.amount>=0) amt = parseAmount(r[map.amount]);
    else { const o=parseAmount(r[map.out]), i=parseAmount(r[map.in]); if (o) amt=-Math.abs(o); else if (i) amt=Math.abs(i); }
    if (!date || amt===null) { if (r.filter(x=>x).length>2 && !/balance|total/i.test(r.join(' '))) bad++; continue; }
    if (!amt) continue;
    raw.push({ date, amt, desc: desc||'No description', bc: map.cat>=0 ? r[map.cat] : undefined, ty: map.type>=0 ? r[map.type] : '' });
  }
  const card = guessCard(f, raw); let note='';
  if (map.amount>=0 && raw.length) {
    const dc = raw.filter(t=>/^(debit|credit|dr|cr)$/i.test(t.ty));
    if (raw.every(t=>t.amt>0) && dc.length>=raw.length*.9 && dc.some(t=>/^d/i.test(t.ty))) raw.forEach(t=>{ if (/^d/i.test(t.ty)) t.amt=-t.amt; });
    else if (shouldFlip(raw, card)) { raw.forEach(t=>t.amt=-t.amt); note='flipped'; }
  }
  raw.forEach(t=>{ delete t.ty; if (!t.bc) delete t.bc; });
  return { tx: raw, bad, card, note };
}
function guessCard(f, raw) {
  const h=(f.header||[]).join('|').toLowerCase();
  if (/card member|card no|running bal|balance|check or slip/.test(h)) return /card member|card no/.test(h);
  const pay = raw.filter(t=>CARD_PAY.test(t.desc)&&!INCOME_RE.test(t.desc)).length, inc = raw.filter(t=>INCOME_RE.test(t.desc)||/zelle|atm|^check\b/i.test(t.desc)).length;
  return pay>inc || (!inc && /post(ed)? date/.test(h) && /category/.test(h));
}
function shouldFlip(raw, card) {
  const s = t=>Math.sign(t.amt);
  if (card) { const p = raw.filter(t=>CARD_PAY.test(t.desc)).reduce((a,t)=>a+s(t),0); return p ? p<0 : raw.reduce((a,t)=>a+s(t),0)>0; }
  return raw.filter(t=>INCOME_RE.test(t.desc)).reduce((a,t)=>a+s(t),0) < 0;
}

// ---------- OFX / QFX ----------
export function readOfx(text) {
  const un = s=>s.replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&#39;|&apos;/g,"'");
  const tag=(b,t)=>{ const m=b.match(new RegExp(`<${t}>([^<\\r\\n]*)`,'i')); return m?un(m[1].trim()):''; };
  const tx=[]; let bad=0;
  for (const b of text.split(/<STMTTRN>/i).slice(1)) { const body=b.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0];
    const date=parseDate(tag(body,'DTPOSTED').slice(0,8)), amt=parseAmount(tag(body,'TRNAMT')); const n=tag(body,'NAME')||tag(body,'PAYEE'), m=tag(body,'MEMO');
    if (!date||amt===null) { bad++; continue; } if (!amt) continue;
    tx.push({date,amt,desc:(n && m && !n.includes(m) && !m.startsWith(n) ? n+' '+m : (m.startsWith(n)?m:n)||'No description').replace(/\s+/g,' ')}); }
  return { kind:'ofx', tx, bad, card:/<CREDITCARDMSGSRS|<CCSTMTRS/i.test(text), sig:'ofx:'+(tag(text,'ORG')||'')+(/CCSTMTRS/i.test(text)?'c':'b') };
}

// ---------- PDF statements. Input: pages of [{s,x,y,w}] text pieces ----------
const AMT = /^[-+(]?\s*[-+]?\$?\s*[-+]?\d{1,3}(?:,\d{3})*\.\d{2}\s*(?:\)|-|CR|DR)?$|^[-+(]?\$?[-+]?\d+\.\d{2}(?:\)|-)?$/i;
const SEC_IN = /^(deposits?|total deposits|credits?\b|other credits|additions|payments?,? (and|&)|payments, credits|payments? received|interest (paid|earned))/i;
const SEC_OUT = /^(withdrawals?|atm|checks?\b|debits?\b|other debits|purchases?|electronic (withdrawals|payments)|card purchases|fees\b|interest charged|service fees|other (withdrawals|subtractions)|new charges|cash advances)/i;
export function readPdf(pages) {
  const lines=[];
  for (const p of pages) { const L=[];
    for (const it of [...p].filter(i=>i.s.trim()).sort((a,b)=>b.y-a.y||a.x-b.x)) { const l=L.length&&Math.abs(L[L.length-1].y-it.y)<=2.5?L[L.length-1]:null; if (l) l.i.push(it); else L.push({y:it.y,i:[it]}); }
    for (const l of L) { l.i.sort((a,b)=>a.x-b.x); const w=[]; // join pieces that touch, split pieces that carry several columns
      for (const it of l.i) { const last=w[w.length-1];
        if (last && it.x-(last.x+last.w)<1.2) { last.s+=it.s; last.w=it.x+it.w-last.x; } else w.push({...it}); }
      lines.push({ w, t:w.map(x=>x.s.trim()).join(' ').replace(/\s+/g,' ') }); } }
  const all=lines.map(l=>l.t).join('\n'); if (all.replace(/\s/g,'').length<40) return { error:'This PDF is a scan, so it has no readable text. Download the CSV or QFX version from your bank instead.' };
  const card=/minimum payment|credit limit|credit line|available credit/i.test(all);
  const full=(all.match(/\b\d{1,2}\/\d{1,2}\/(?:\d{4}|\d{2})\b|\b[A-Z][a-z]{2,8}\.? \d{1,2}, \d{4}\b/g)||[]).map(x=>parseDate(x)).filter(Boolean).sort();
  const end = full.length ? dnum(full[full.length-1]) : null;
  const infer=(m,d)=>{ if (end===null) return null; const y=+dstr(end).slice(0,4); for (const k of [y,y-1]) { const s=mk(k,m,d); if (s&&dnum(s)<=end+3) return s; } return null; };
  const rowDate=t=>{ let m;
    if ((m=t.match(/^(\d{1,2}[\/-]\d{1,2}[\/-](?:\d{4}|\d{2}))(?!\d)\s*/))) return [parseDate(m[1]),m[0].length];
    if ((m=t.match(/^([A-Z][a-z]{2})[a-z]*\.? (\d{1,2}),? (\d{4})\s+/))&&MON[m[1].toLowerCase()]) return [mk(m[3],MON[m[1].toLowerCase()],m[2]),m[0].length];
    if ((m=t.match(/^(\d{1,2})[\/-](\d{1,2})(?![\d\/-])\*?\s+/))) return [infer(m[1],m[2]),m[0].length];
    if ((m=t.match(/^([A-Za-z]{3})[a-z]*\.? (\d{1,2})(?!\d)\s+/))&&MON[m[1].toLowerCase()]) return [infer(MON[m[1].toLowerCase()],m[2]),m[0].length];
    return [null,0]; };
  const money = re=>{ const m=all.match(new RegExp(`(?:${re})[^\\n$]{0,60}?(-?\\$?\\s?-?[\\d,]+\\.\\d{2})`,'i')); return m?parseAmount(m[1]):null; };
  const open=money(card?'previous balance':'(?:beginning|opening|starting|previous) balance'), close=money(card?'new balance(?! transfer)':'(?:ending|closing|new) balance');
  const tx=[]; let sec=0, cols=null, bal=open, bad=0;
  for (const {w,t} of lines) {
    let [date,n]=rowDate(t);
    if (!date) {
      const hd=w.filter(x=>x.s.length<32), ci=hd.find(x=>/deposit|addition|credit/i.test(x.s)), co=hd.find(x=>/withdraw|subtraction|debit/i.test(x.s)), cb=hd.find(x=>/balance/i.test(x.s));
      if (ci&&co&&ci!==co&&w.length>=4&&!/\d\.\d\d/.test(t)) cols={in:ci.x+ci.w,out:co.x+co.w,bal:cb?cb.x+cb.w:null};
      else if (t.length<90) { if (SEC_IN.test(t)) { sec=1; } else if (SEC_OUT.test(t)) { sec=-1; } }
      continue;
    }
    let rest=t.slice(n); const [d2,n2]=rowDate(rest); if (d2) rest=rest.slice(n2); // second (posting) date
    const nums=[]; let k=w.length; while (k>0 && AMT.test(w[k-1].s.trim())) nums.unshift(w[--k]);
    let vals=nums.map(x=>x.s.trim());
    if (!vals.length) { let m; while ((m=rest.match(/(?:^|\s)([-+(]?\$?-?[\d,]+\.\d{2}(?:\)|-)?)$/))) { vals.unshift(m[1]); rest=rest.slice(0,m.index); } } else for (const v of [...vals].reverse()) { const i=rest.lastIndexOf(v); if (i>=0) rest=rest.slice(0,i); }
    if (!vals.length) { continue; }
    const desc=rest.replace(/[$\s]+$/,'').trim();
    if (!/[a-z]/i.test(desc)) { continue; } // daily balance tables
    if (/^(beginning|ending|opening|closing|previous|new) balance|^total\b/i.test(desc)) { if (!card) bal=parseAmount(vals[vals.length-1]); continue; }
    const a=parseAmount(vals[0]); if (!a) continue; let sign=0, explicit=/^[-(]|^\$-|-$/.test(vals[0].replace(/\s/g,''));
    const nb=vals.length>1?parseAmount(vals[vals.length-1]):null;
    if (card) sign=explicit||/CR$/i.test(vals[0])||sec===1?1:-1;
    else if (explicit) sign=-1;
    else if (nb!==null&&bal!==null&&Math.abs(Math.abs(nb-bal)-Math.abs(a))<=1) sign=Math.sign(nb-bal);
    else if (cols&&nums.length) { const r=nums[0].x+nums[0].w; sign=Math.abs(r-cols.in)<Math.abs(r-cols.out)?1:-1; }
    else if (/^\+/.test(vals[0])) sign=1; else sign=sec|| (INCOME_RE.test(desc)?1:-1);
    const amt=sign*Math.abs(a); if (nb!==null) bal=nb; else if (bal!==null) bal+=amt;
    tx.push({date,amt,desc});
  }
  const sum=tx.reduce((s,t)=>s+t.amt,0); let diff=null;
  if (open!==null&&close!==null&&tx.length) diff = card ? (open-sum)-close : (open+sum)-close;
  if (!tx.length) return { error:'No transactions could be read from this PDF. Download the CSV or QFX version from your bank instead.' };
  return { kind:'pdf', tx, bad, card, diff, sig:'pdf:'+(card?'c':'b')+':'+lines.slice(0,40).map(l=>l.t).join(' ').toLowerCase().replace(/[^a-z ]/g,'').split(' ').filter(x=>x.length>4).slice(0,3).join('-') };
}

// ---------- merchants & categories ----------
const B=(re,name,cat)=>[re,name,cat];
const BRANDS=[
 B(/amazon prime|prime membership|amzn prime/,'Amazon Prime','Subscriptions'),B(/prime video/,'Prime Video','Subscriptions'),B(/audible/,'Audible','Subscriptions'),
 B(/whole ?foods|wholefds/,'Whole Foods','Groceries'),B(/amazon|amzn/,'Amazon','Shopping'),
 B(/netflix/,'Netflix','Subscriptions'),B(/spotify/,'Spotify','Subscriptions'),B(/hulu/,'Hulu','Subscriptions'),B(/disney ?(plus|\+)|disneyplus/,'Disney+','Subscriptions'),B(/\bhbo|\bmax\.com|hbomax/,'Max','Subscriptions'),B(/youtube ?(tv|premium)?/,'YouTube','Subscriptions'),B(/peacock/,'Peacock','Subscriptions'),B(/paramount ?(\+|plus)/,'Paramount+','Subscriptions'),
 B(/apple\.com\/bill|itunes/,'Apple services','Subscriptions'),B(/apple store|apple\.com/,'Apple Store','Shopping'),B(/google ?\*? ?(one|storage|workspace|gsuite|play)/,'Google services','Subscriptions'),B(/microsoft|msft|xbox/,'Microsoft','Subscriptions'),B(/adobe/,'Adobe','Subscriptions'),B(/openai|chatgpt/,'OpenAI','Subscriptions'),B(/claude\.ai|anthropic/,'Anthropic','Subscriptions'),B(/dropbox/,'Dropbox','Subscriptions'),B(/github/,'GitHub','Subscriptions'),B(/supabase/,'Supabase','Subscriptions'),B(/nytimes|new york times|wsj|washington ?post|inquirer/,'News subscription','Subscriptions'),B(/sling tv|fubo/,'Streaming TV','Subscriptions'),B(/planet fit/,'Planet Fitness','Subscriptions'),B(/la fitness|ymca|equinox|orangetheory|crunch fit|peloton/,'Gym','Subscriptions'),
 B(/comcast|xfinity/,'Xfinity','Phone & internet'),B(/verizon|vzwrlss|\bvz\b/,'Verizon','Phone & internet'),B(/t-?mobile|tmobile/,'T-Mobile','Phone & internet'),B(/\bat&t|\batt\*/,'AT&T','Phone & internet'),B(/mint mobile/,'Mint Mobile','Phone & internet'),B(/spectrum|cox comm|optimum|frontier comm/,'Internet provider','Phone & internet'),
 B(/\bpeco\b/,'PECO','Utilities'),B(/\bpgw\b|phila(delphia)? gas/,'PGW','Utilities'),B(/\bppl\b/,'PPL','Utilities'),B(/pse&?g/,'PSE&G','Utilities'),B(/con ?ed(ison)?\b/,'Con Edison','Utilities'),B(/duke energy/,'Duke Energy','Utilities'),B(/aqua (pa|penn|america)/,'Aqua','Utilities'),B(/american water/,'American Water','Utilities'),B(/north penn water|water authority|water dept|sewer|water bill/,'Water & sewer','Utilities'),B(/waste management|republic services|whitetail|trash/,'Trash service','Utilities'),B(/electric co|energy co|gas & elec|power co|utilit/,null,'Utilities'),
 B(/geico/,'GEICO','Insurance'),B(/progressive/,'Progressive','Insurance'),B(/state farm/,'State Farm','Insurance'),B(/allstate/,'Allstate','Insurance'),B(/liberty mutual/,'Liberty Mutual','Insurance'),B(/usaa/,'USAA','Insurance'),B(/erie ins/,'Erie Insurance','Insurance'),B(/nationwide/,'Nationwide','Insurance'),B(/metlife|prudential|northwestern mu|new york life|\binsurance\b|\bins prem|assurance/,null,'Insurance'),
 B(/mortgage|\bmtg\b|rocket mortg|mr ?cooper|pennymac|freedom mtg|loancare|newrez|shellpoint/,null,'Housing'),B(/\brent\b|property m(gmt|anagement)|apartments|\bhoa\b|homeowners assoc/,null,'Housing'),
 B(/nelnet|navient|mohela|aidvantage|student (ln|loan)|dept education/,'Student loan','Loan payments'),B(/toyota fin|honda fin|ford credit|ally auto|gm financial|nissan motor acc|auto loan|auto finance|carmax auto|subaru motors fin|hyundai motor fin|vw credit|bmw fin/,null,'Loan payments'),B(/affirm|klarna|afterpay|upstart|sofi (loan|lending)|lending ?club/,null,'Loan payments'),
 B(/daycare|day care|kindercare|goddard|primrose|preschool|montessori|tuition|university|college|kumon|school dist/,null,'Childcare & school'),
 B(/giant (food|co|\d)|\bgiant\b(?! eagle)/,'Giant','Groceries'),B(/wegmans/,'Wegmans','Groceries'),B(/trader joe/,"Trader Joe's",'Groceries'),B(/\baldi\b/,'Aldi','Groceries'),B(/\blidl\b/,'Lidl','Groceries'),B(/acme/,'Acme','Groceries'),B(/shoprite/,'ShopRite','Groceries'),B(/weis m/,'Weis','Groceries'),B(/costco gas/,'Costco Gas','Transport'),B(/costco/,'Costco','Groceries'),B(/\bbj'?s whole|\bbjs\b/,"BJ's",'Groceries'),B(/sam'?s ?club/,"Sam's Club",'Groceries'),B(/h ?mart/,'H Mart','Groceries'),B(/patel bro/,'Patel Brothers','Groceries'),B(/kroger/,'Kroger','Groceries'),B(/safeway/,'Safeway','Groceries'),B(/publix/,'Publix','Groceries'),B(/stop & shop/,'Stop & Shop','Groceries'),B(/instacart/,'Instacart','Groceries'),B(/grocer|supermarket|food market|farmers m|indian (store|bazaar)/,null,'Groceries'),
 B(/doordash/,'DoorDash','Dining'),B(/uber ?\*? ?eats/,'Uber Eats','Dining'),B(/grubhub/,'Grubhub','Dining'),B(/starbucks/,'Starbucks','Dining'),B(/dunkin/,"Dunkin'",'Dining'),B(/mcdonald/,"McDonald's",'Dining'),B(/chipotle/,'Chipotle','Dining'),B(/panera/,'Panera','Dining'),B(/chick-?fil/,'Chick-fil-A','Dining'),B(/wendy'?s/,"Wendy's",'Dining'),B(/taco bell/,'Taco Bell','Dining'),B(/domino'?s/,"Domino's",'Dining'),B(/subway \d|subway sand/,'Subway','Dining'),B(/wawa/,'Wawa','Transport'),B(/sheetz/,'Sheetz','Transport'),B(/tst\*|restaurant|pizza|grill|cafe|coffee|diner|bakery|sushi|taqueria|kitchen|\bbar\b|brew|bistro|eatery|deli\b|curry|biryani|burger|bagel|ice cream/,null,'Dining'),
 B(/exxon|mobil\b/,'Exxon','Transport'),B(/shell (oil|service)|\bshell\b/,'Shell','Transport'),B(/sunoco/,'Sunoco','Transport'),B(/\bbp\b|bp#/,'BP','Transport'),B(/lukoil/,'Lukoil','Transport'),B(/\buber\b/,'Uber','Transport'),B(/\blyft/,'Lyft','Transport'),B(/septa/,'SEPTA','Transport'),B(/e-?z ?pass|turnpike/,'E-ZPass','Transport'),B(/parking|parkmobile|ppa\b|jiffy lube|pep boys|autozone|tire|car wash|auto repair|fuel|chargepoint|tesla supercharg/,null,'Transport'),
 B(/home ?depot/,'Home Depot','Home & garden'),B(/lowe'?s/,"Lowe's",'Home & garden'),B(/ikea/,'IKEA','Home & garden'),B(/wayfair/,'Wayfair','Home & garden'),B(/ace hardware|hardware|nursery|lawn|plumb|landscap/,null,'Home & garden'),
 B(/petco|petsmart|chewy|veterinar|\bvet\b|animal hosp/,null,'Pets'),
 B(/walmart|wal-mart|wm supercenter/,'Walmart','Shopping'),B(/target/,'Target','Shopping'),B(/best ?buy/,'Best Buy','Shopping'),B(/macy/,"Macy's",'Shopping'),B(/kohl/,"Kohl's",'Shopping'),B(/etsy/,'Etsy','Shopping'),B(/ebay/,'eBay','Shopping'),B(/old navy|\bgap\b/,'Gap / Old Navy','Shopping'),B(/nike|tj ?maxx|marshalls|ross store|nordstrom|five below|dollar (tree|gen)|temu|shein|staples|uniqlo/,null,'Shopping'),
 B(/\bcvs\b/,'CVS','Health'),B(/walgreens/,'Walgreens','Health'),B(/rite aid/,'Rite Aid','Health'),B(/pharmac|dental|dentist|medical|hospital|doctor|orthod|optical|vision|urgent care|quest diag|labcorp|physical ther|pediatric|penn medicine|jefferson health/,null,'Health'),
 B(/salon|barber|hair|\bspa\b|nails|sephora|ulta/,null,'Personal care'),
 B(/amc \d|amc theat|regal cin|cinema|ticketmaster|stubhub|steam ?games|playstation|nintendo|theat(er|re)|museum|bowling|zoo\b/,null,'Entertainment'),
 B(/airbnb/,'Airbnb','Travel'),B(/airline|united air|delta air|southwes|frontier air|spirit air|marriott|hilton|hyatt|hotel|expedia|booking\.com|amtrak|hertz|enterprise rent|\bavis\b|air india/,null,'Travel'),
 B(/donat|charity|red cross|unicef|gofundme|temple|church|1-?800-?flowers/,null,'Gifts & donations'),
 B(/\birs\b|usataxpymt|dept of revenue|pa dor|berkheimer|keystone collect|property tax|turbotax|h&r block/,null,'Taxes'),
 B(/overdraft|service (fee|charge)|monthly (maintenance )?fee|maintenance fee|late fee|atm fee|foreign trans|interest charge|annual (membership )?fee|finance charge|nsf fee/,null,'Fees & interest'),
 B(/\batm\b|cash withdraw|withdrawal.*cash/,'Cash withdrawal','Cash')];
const CARDPAY_OUT=/credit (card|crd).{0,20}(pay|pmt|epay|auto)|crcardpmt|crd (epay|autopay)|cardmember serv|card online payment|citi (card|autopay)|discover.{0,12}(e-?pay|payment)|amex epay|american express.{0,12}(ach|pmt|pay)|applecard|gsbank.{0,10}payment|capital one.{0,14}(pmt|pymt|payment|autopay)|barclaycard|synchrony.{0,14}(pay|pmt)|chase card|payment to .{0,20}card/i;
const XFER=/(online|mobile|internal|account|funds|ach|recurring|wire|automatic)? ?(transfer|xfer|\btrsf\b)( (to|from|type|credit|debit)|$)|\btransfer (to|from)|overdraft protection|venmo.{0,6}cash ?out|cashout|vanguard|fidelity|schwab|robinhood|coinbase|e\*?trade|betterment|wealthfront|acorns|brokerage|\b529\b|roth|savings deposit/i;
const BANKCAT=[[/grocer|supermarket/i,'Groceries'],[/food|drink|restaurant|dining/i,'Dining'],[/gas|fuel|auto|transport|parking/i,'Transport'],[/util/i,'Utilities'],[/phone|internet|cable/i,'Phone & internet'],[/insur/i,'Insurance'],[/health|medical|pharm|drug/i,'Health'],[/travel|airfare|lodging|hotel/i,'Travel'],[/entertain/i,'Entertainment'],[/home|garden/i,'Home & garden'],[/shop|merchandise|department|warehouse/i,'Shopping'],[/personal/i,'Personal care'],[/educat/i,'Childcare & school'],[/fee|interest/i,'Fees & interest'],[/gift|donat|charit/i,'Gifts & donations']];
const STATE=/ (A[KLRZ]|C[AOT]|D[CE]|FL|GA|HI|I[ADLN]|K[SY]|LA|M[ADEINOST]|N[CDEHJMVY]|O[HKR]|PA|RI|S[CD]|T[NX]|UT|V[AT]|W[AIVY])( US(A)?)?$/;
const title=s=>s.toLowerCase().replace(/(^|[\s\-\/&.])([a-z])/g,(m,a,b)=>a+b.toUpperCase()).replace(/\b(Llc|Inc|Atm|Pa|Usa|Hoa|Irs)\b/g,x=>x.toUpperCase());
const cache=new Map();
export function identify(desc) { // -> {key,name,cat,cardpay}
  let r=cache.get(desc); if (r) return r;
  const low=desc.toLowerCase(); let name=null,cat=null,cardpay=false;
  const p=desc.match(/\b(zelle|venmo|cash app|paypal inst xfer)\b/i);
  if (CARDPAY_OUT.test(desc)||CARD_PAY.test(desc)&&!/zelle/i.test(desc)) { name='Credit card payment'; cat=TRANSFER; cardpay=true; }
  else if (p && !/cash ?out/i.test(desc)) { const who=desc.match(/\b(?:to|from)\s+([a-z][a-z'.-]+(?:\s+[a-z][a-z'.-]*)?)/i); name=title(p[1])+(who?' '+title(who[0].replace(/\s+(on|conf|ref|id|web)$/i,'')):''); name=name.replace(/ (To|From) /,m=>m.toLowerCase()); cat=PEOPLE; }
  else if (XFER.test(desc)) { name='Transfer'; cat=TRANSFER; const b=desc.match(/vanguard|fidelity|schwab|robinhood|coinbase|e\*?trade|betterment|wealthfront|acorns/i); if (b) name=title(b[0]); }
  else if (INCOME_RE.test(desc)) cat=INCOME;
  else for (const [re,n,c] of BRANDS) if (re.test(low)) { name=n; cat=c; break; }
  if (!name) {
    let s=' '+desc.toUpperCase()+' ';
    s=s.replace(/PURCHASE AUTHORIZED ON \d\d\/\d\d|RECURRING PAYMENT AUTHORIZED ON \d\d\/\d\d/g,' ').replace(/\b(DES|ID|INDN|CO ID|WEB ID|PPD ID|CCD ID|CONF#?|REF#?|TRACE)\s*[:#].*/,' ').replace(/ (PPD|CCD|WEB|ACH)( ID)?\b.*/,' ')
     .replace(/^ *((POS|DEBIT|VISA|MASTERCARD|CHECKCARD|CHECK CARD|DDA|CARD|PURCHASE|RECURRING|PRE-?AUTHORIZED|ELECTRONIC|EXTERNAL|WITHDRAWAL|ACH|PMT|ONLINE|BILL PAY(MENT)?|PIN|SIGNATURE|MERCHANT|PYMT|PAYMENT TO)[ \-:]+(\d{4} |\d\d\/\d\d )?)+/,' ')
     .replace(/\b(SQ|TST|SP|PP|PAYPAL|IN|CKE|PY|FSP|EB|DD|BT|WPY|GOOGLE) ?\*/g,' ').replace(/\*.*$/,' ').replace(/\b\d{1,2}\/\d{1,2}(\/\d{2,4})?\b/g,' ').replace(/\b\d{3}[-. ]\d{3}[-. ]\d{4}\b/g,' ').replace(/\b(WWW\.|HTTPS?:\/\/)/g,' ').replace(/\s+/g,' ').trim();
    s=s.replace(STATE,''); const tok=s.split(' '); const cut=tok.findIndex((t,i)=>i>0&&/\d{2,}|^#/.test(t)); if (cut>0) tok.length=cut;
    s=tok.filter(t=>!/^[X\d#\-.]+$/.test(t)).slice(0,3).join(' ').replace(/[^A-Z0-9&'.\-\/ ]/g,'').trim();
    name=s?title(s):/^\W*check\b/i.test(desc)?'Check':desc.slice(0,28); if (/^check( paid)?( #?\d+)?$/i.test(desc.trim())) name='Check';
  }
  r={key:name.toLowerCase(),name,cat,cardpay}; if (cache.size>2e4) cache.clear(); cache.set(desc,r); return r;
}

// ---------- adding transactions, with overlap removal ----------
// Same account + date + amount, counted per file, is treated as the same transaction.
// Adds a file's transactions to an account, skipping ones already there.
// Same amount on the same date is a duplicate. So is the same amount up to 3 days apart, when the earlier copy
// falls inside this file's dates, or just outside them for the same merchant: banks often date a statement line and a download line differently.
// Matching is one to one, so two real charges of the same amount are both kept.
export function merge(vault, acct, list, file, dry) {
  const have=new Set(vault.tx.map(t=>t.id)), pool={}, used=new Set(), n={}; let added=0,dupes=0;
  for (const t of vault.tx) if (t.acct===acct&&!t.src.includes(file)) (pool[t.amt]||=[]).push(t);
  const L=[...list].sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:0); if (!L.length) return {added,dupes};
  const lo=dnum(L[0].date), hi=dnum(L[L.length-1].date);
  const pick=(t,exact)=>{ const d=dnum(t.date); let best=null,bd=9;
    for (const x of pool[t.amt]||[]) { if (used.has(x.id)) continue; const xd=dnum(x.date), g=Math.abs(xd-d);
      if (exact?g!==0:(g>3||((xd<lo||xd>hi)&&identify(x.desc).key!==identify(t.desc).key))) continue; if (g<bd) { best=x; bd=g; } } return best; };
  const left=[]; for (const t of L) { const c=pick(t,true); if (c) { used.add(c.id); dupes++; if (!dry&&!c.src.includes(file)) c.src.push(file); } else left.push(t); }
  for (const t of left) { const c=pick(t,false);
    if (c) { used.add(c.id); dupes++; if (!dry&&!c.src.includes(file)) c.src.push(file); continue; }
    added++; if (dry) continue;
    const k=`${acct}|${t.date}|${t.amt}`; let i=n[k]||1; while (have.has(`${k}|${i}`)) i++; n[k]=i+1; const id=`${k}|${i}`;
    const r={id,acct,date:t.date,amt:t.amt,desc:t.desc,src:[file]}; if (t.bc) r.bc=t.bc; vault.tx.push(r); have.add(id); }
  return {added,dupes};
}
export function removeFile(vault, id) {
  vault.tx=vault.tx.filter(t=>{ t.src=t.src.filter(s=>s!==id); return t.src.length; });
  vault.files=vault.files.filter(f=>f.id!==id); const used=new Set(vault.files.map(f=>f.acct)); vault.accounts=vault.accounts.filter(a=>used.has(a.id)||a.type==='cash');
}

// ---------- analysis ----------
const CAD=[['weekly',6,8,7,52],['every two weeks',13,15,14,26],['monthly',25,36,30.4,12],['quarterly',84,98,91,4],['twice a year',170,195,182,2],['yearly',350,380,365,1]];
function cadence(ds) { const g=ds.slice(1).map((d,i)=>d-ds[i]).filter(x=>x>0); if (!g.length) return null;
  for (const c of CAD) { const ok=g.filter(x=>x>=c[1]&&x<=c[2]).length, miss=c[0]==='monthly'?g.filter(x=>x>=54&&x<=68).length:0; if (ok&&(ok+miss)/g.length>=.7) return c; } return null; }
const near=(a,b,p)=>Math.abs(a-b)<=Math.max(Math.abs(a),Math.abs(b))*p;
const steadyOf=a=>{ if (a.length<2) return true; let ok=0; for (let i=1;i<a.length;i++) if (near(a[i],a[i-1],.02)) ok++; return ok/(a.length-1)>=.6; };
const avg=a=>a.reduce((s,x)=>s+x,0)/a.length;

export function analyze(v) {
  const acct=Object.fromEntries(v.accounts.map(a=>[a.id,a]));
  const tx=v.tx.map(t=>{ const i=identify(t.desc); return {...t,key:i.key,name:i.name,auto:i.cat,cardpay:i.cardpay,month:t.date.slice(0,7),d:dnum(t.date)}; }).sort((a,b)=>a.d-b.d||(a.id<b.id?-1:1));
  const spent=new Set(tx.filter(t=>t.amt<0).map(t=>t.key));
  for (const t of tx) {
    const isCard=acct[t.acct]?.type==='card'; let c=v.txCat[t.id]||v.rules[t.key]||t.auto;
    if (!v.txCat[t.id]&&!v.rules[t.key]) {
      if (c===INCOME&&t.amt<0) c=null;
      if (!c&&t.bc) c=(BANKCAT.find(([re])=>re.test(t.bc))||[])[1];
      if (t.amt>0&&c!==TRANSFER) { if (isCard) { if (/\bpayment\b/i.test(t.desc)) c=TRANSFER; else if (c===INCOME) c='Fees & interest'; }
        else if (c===PEOPLE||!c&&!spent.has(t.key)||ALWAYS_FIXED.has(c)&&!spent.has(t.key)) c=INCOME; }
      // a card's "payment" wording on a bank account is only a transfer when it pays a card
      if (t.cardpay&&!isCard&&t.amt<0&&!CARDPAY_OUT.test(t.desc)&&!/thank/i.test(t.desc)) c='Other';
    }
    c=c||'Other'; while (v.merged[c]) c=v.merged[c]; t.cat=c;
  }
  const last=Math.max(...tx.map(t=>t.d)), cover={}; for (const t of tx) { const c=cover[t.acct]||=[t.d,t.d]; c[0]=Math.min(c[0],t.d); c[1]=Math.max(c[1],t.d); }
  // fixed bills
  const by={}; for (const t of tx) if (t.amt<0&&t.cat!==TRANSFER&&t.cat!==INCOME) (by[t.key]||=[]).push(t);
  const bills=[];
  const addBill=(L,whole,extra)=>{ const a=L.map(t=>-t.amt), c=cadence([...new Set(L.map(t=>t.d))])||extra; const b={id:L[0].key+(whole?'':'@'+a[0]),key:L[0].key,name:L[0].name,cat:L[L.length-1].cat,tx:L,whole,cad:c?c[0]:null,period:c?c[3]:null,perYear:c?c[4]:null,steady:steadyOf(a),once:L.length===1,forced:v.fixed[L[0].key]===true};
    L.forEach(t=>t.bill=b.id); bills.push(b); return b; };
  for (const key in by) { const L=by[key]; if (v.fixed[key]===false) continue;
    const cat=L[L.length-1].cat, a=L.map(t=>-t.amt), ds=[...new Set(L.map(t=>t.d))], c=cadence(ds);
    if (v.fixed[key]===true||isFixedCat(v,cat)) { addBill(L,true); continue; }
    const pairs=a.slice(1).every((x,i)=>near(x,a[i],.35));
    const need=cat==='Subscriptions'?1:HABIT.has(cat)||(c&&c[3]<20)?4:(c&&c[3]>80)?2:3;
    if (L.length===1) { if (need===1) addBill(L,true); continue; }
    if (c&&L.length>=need&&pairs&&steadyOf(a)&&ds.length===L.length&&(c[3]<80||cat==='Subscriptions'||c[3]>80&&a.every(x=>near(x,a[0],.15)))) { addBill(L,true); continue; }
    // several charges a month from one merchant: look for a repeating amount inside them
    const chains=[]; for (const t of L) { const ch=chains.find(h=>{ const p=h[h.length-1],g=t.d-p.d; return g>=25&&g<=36&&near(t.amt,p.amt,.005); }); if (ch) ch.push(t); else chains.push([t]); }
    const min=cat==='Subscriptions'?2:3;
    for (const ch of chains.filter(h=>h.length>=min).sort((x,y)=>y.length-x.length)) {
      const e=ch[ch.length-1], same=L.filter(t=>near(t.amt,ch[0].amt,.005)&&t.d>=ch[0].d&&t.d<=e.d).length; if (same>ch.length*1.3||ch.some(t=>t.bill)) continue;
      if (cat==='Subscriptions') { const nx=L.filter(t=>!t.bill&&!ch.includes(t)&&t.d-e.d>=26&&t.d-e.d<=35&&near(t.amt,e.amt,.35)); if (nx.length===1) ch.push(nx[0]); }
      addBill(ch,false);
    }
    if (cat==='Subscriptions'&&!L.some(t=>t.bill)&&L.length<=2) addBill(L,true);
  }
  const bmap=Object.fromEntries(bills.map(b=>[b.id,b]));
  for (const t of tx) if (t.amt>0&&t.cat!==INCOME&&t.cat!==TRANSFER&&bmap[t.key]?.whole) t.bill=t.key; // refunds on a bill
  for (const b of bills) { const a=b.tx.map(t=>-t.amt), end=b.tx[b.tx.length-1];
    const until=cover[end.acct][1]; b.last=end; b.typical=b.steady?a[a.length-1]:Math.round(avg(a.slice(-6))); b.active=b.period?until-end.d<=b.period*1.2+5:until-end.d<=45;
    b.monthly=b.perYear?Math.round(b.typical*b.perYear/12):b.once?b.typical:Math.round(a.reduce((s,x)=>s+x,0)/new Set(b.tx.map(t=>t.month)).size); }
  bills.sort((x,y)=>y.monthly-x.monthly);
  // months
  const months=[]; if (tx.length) for (let m=tx[0].month;m<=tx[tx.length-1].month;m=addMonths(m,1)) months.push(m);
  const gaps=m=>{ const s=monthStart(m),e=monthEnd(m),o=[]; for (const a of v.accounts) { const c=cover[a.id]; if (!c||a.type==='cash') continue;
      if (c[1]>=s&&c[1]<e-8) o.push({a,until:dstr(c[1])}); else if (c[1]<s&&c[1]>=s-40) o.push({a,none:true}); if (c[0]<=e&&c[0]>s+8) o.push({a,from:dstr(c[0])}); } return o; };
  const M={};
  for (const m of months) { const T=tx.filter(t=>t.month===m), r={m,tx:T,income:0,fixed:0,flex:0,moved:0,saved:0,cats:{},gaps:gaps(m)}; let cardOut=0;
    for (const t of T) { if (t.cat===INCOME) r.income+=t.amt; else if (t.cat===TRANSFER) { if (t.amt<0) { r.moved-=t.amt; if (t.cardpay&&acct[t.acct].type!=='card') cardOut-=t.amt; else if (!t.cardpay&&acct[t.acct].type!=='card') r.saved-=t.amt; } } else if (t.bill) r.fixed-=t.amt; else { r.flex-=t.amt; r.cats[t.cat]=(r.cats[t.cat]||0)-t.amt; } }
    r.spent=r.fixed+r.flex; r.partial=r.gaps.length>0;
    const cardCovers=v.accounts.some(a=>a.type==='card'&&cover[a.id]&&cover[a.id][0]<=monthEnd(m)&&cover[a.id][1]>=monthStart(m)-31);
    r.unseenCard=cardCovers?0:cardOut; M[m]=r; }
  for (const m of months) { const r=M[m], prev=months.filter(x=>x<m&&!M[x].partial).slice(-3); r.prev=prev; r.usual={};
    if (prev.length) { const cs=new Set([...Object.keys(r.cats),...prev.flatMap(p=>Object.keys(M[p].cats))]); for (const c of cs) r.usual[c]=Math.round(avg(prev.map(p=>M[p].cats[c]||0))); r.usualFlex=Math.round(avg(prev.map(p=>M[p].flex))); r.usualFixed=Math.round(avg(prev.map(p=>M[p].fixed))); }
    r.changes=changes(m); }
  function changes(m) { const s=monthStart(m),e=monthEnd(m),out=[];
    for (const b of bills) { const now=b.tx.filter(t=>t.month===m), before=b.tx.filter(t=>t.d<s), ac=cover[b.last.acct];
      if (now.length) { const cur=-now[now.length-1].amt;
        if (!before.length) { if (s-ac[0]>=Math.max(45,(b.period||30)+10)&&(!b.period||b.period<80)) out.push({type:'new',b,cur,sev:cur}); }
        else { const pa=before.map(t=>-t.amt);
          if (b.steady) { const p=-(now.length>1?now[now.length-2]:before[before.length-1]).amt, p0=pa[pa.length-1], ref=now.length>1&&!near(p0,cur,.01)?p0:p, d=cur-ref; if (Math.abs(d)>=50&&Math.abs(d)>=ref*.01) out.push({type:d>0?'up':'down',b,cur,ref,d,year:b.perYear?d*b.perYear:null,sev:Math.abs(d)*(b.perYear||12)/12}); }
          else if (b.cad==='monthly') { const ref=Math.round(avg(pa.slice(-6))), tot=now.reduce((x,t)=>x-t.amt,0), d=tot-ref; if (now.length===1&&Math.abs(d)>=1000&&Math.abs(d)>=ref*.2) out.push({type:d>0?'high':'low',b,cur:tot,ref,d,sev:Math.abs(d)}); } }
        if (b.cad==='monthly') for (let i=1;i<now.length;i++) if (now[i].d-now[i-1].d<20) { out.push({type:'twice',b,cur,sev:cur,dates:now.map(t=>t.date)}); break; }
      } else if (before.length>=2&&b.period) { const l=before[before.length-1], due=Math.round(l.d+b.period), grace=due+(b.period>80?20:7);
        if (due>=s&&due<=e&&ac[1]>=grace&&!b.tx.some(t=>t.d>l.d&&t.d<=grace)) out.push({type:'missed',b,cur:-l.amt,lastDate:l.date,sev:-l.amt}); }
    } return out.sort((x,y)=>y.sev-x.sev); }
  const def=[...months].reverse().find(m=>!M[m].partial)||months[months.length-1];
  return {tx,bills,months,M,def,cover,accounts:v.accounts};
}
// Month comparison. Each merchant (or fixed bill) is matched between the two periods.
// base is a month, or 'avg' for the average of the full months before mb.
const gk=t=>t.bill?'b:'+t.bill:'m:'+t.key;
// Whole years, merchant by merchant. Totals, not averages, so an incomplete year shows as smaller.
export function compareYears(A,yB,yA){ const has=m=>A.M[m].tx.length>0, mB=A.months.filter(m=>m.startsWith(yB)&&has(m)), mA=A.months.filter(m=>m.startsWith(yA)&&has(m)); if(!mB.length||!mA.length) return null;
  const collect=list=>{ const g={}; for(const m of list) for(const t of A.M[m].tx){ if(t.cat===TRANSFER||t.cat===INCOME) continue;
      const x=g[gk(t)]||={name:t.name,cat:t.cat,fixed:!!t.bill,sum:0,n:0}; x.sum-=t.amt; if(t.amt<0) x.n++; x.cat=t.cat; } return g; };
  const a=collect(mA), b=collect(mB), before=new Set(A.tx.filter(t=>t.month<mB[0]).map(gk));
  const items=[...new Set([...Object.keys(a),...Object.keys(b)])].map(k=>{ const x=a[k]||{sum:0,n:0}, y=b[k]||{sum:0,n:0}, ref=b[k]||a[k], d=y.sum-x.sum;
    const kind=!a[k]?(before.has(k)?'back':'first'):!b[k]?'gone':Math.abs(d)<Math.max(500,Math.abs(x.sum)*.03)?'same':'changed';
    let freq=0,price=0; if(kind==='changed'&&x.n>0&&y.n>0){ freq=(y.n-x.n)*x.sum/x.n; price=d-freq; }
    return {k,name:ref.name,cat:ref.cat,fixed:ref.fixed,a:x.sum,an:x.n,b:y.sum,bn:y.n,d,kind,freq,price,once:false}; });
  const groups={}; for(const it of items){ const g=groups[it.fixed?'*fixed':it.cat]||={id:it.fixed?'*fixed':it.cat,a:0,b:0,d:0,items:[]}; g.a+=it.a; g.b+=it.b; g.d+=it.d; g.items.push(it); }
  const tot=ms=>({spent:ms.reduce((s,m)=>s+A.M[m].spent,0),fixed:ms.reduce((s,m)=>s+A.M[m].fixed,0),flex:ms.reduce((s,m)=>s+A.M[m].flex,0),income:ms.reduce((s,m)=>s+A.M[m].income,0),n:ms.length});
  return {items,groups:Object.values(groups).sort((x,y)=>Math.abs(y.d)-Math.abs(x.d)),A:tot(mA),B:tot(mB)}; }
export function compare(A,mb,base){ const r=A.M[mb]; if(!r) return null;
  const ms=(base==='avg'?r.prev:[base]).filter(m=>A.M[m]&&m!==mb); if(!ms.length) return null;
  const collect=list=>{ const g={}; for(const m of list) for(const t of A.M[m].tx){ if(t.cat===TRANSFER||t.cat===INCOME) continue;
      const x=g[gk(t)]||={name:t.name,cat:t.cat,fixed:!!t.bill,sum:0,n:0,tx:[]}; x.sum-=t.amt; if(t.amt<0) x.n++; x.cat=t.cat; x.tx.push(t); }
    for(const x of Object.values(g)){ x.sum/=list.length; x.n/=list.length; } return g; };
  const a=collect(ms), b=collect([mb]), before=new Set(A.tx.filter(t=>t.month<mb).map(gk));
  const items=[...new Set([...Object.keys(a),...Object.keys(b)])].map(k=>{ const x=a[k]||{sum:0,n:0}, y=b[k]||{sum:0,n:0}, ref=b[k]||a[k], d=y.sum-x.sum;
    const kind=!a[k]?(before.has(k)?'back':'first'):!b[k]?'gone':Math.abs(d)<Math.max(100,Math.abs(x.sum)*.03)?'same':'changed';
    let freq=0,price=0; if(kind==='changed'&&x.n>0&&y.n>0){ freq=(y.n-x.n)*x.sum/x.n; price=d-freq; }
    return {k,name:ref.name,cat:ref.cat,fixed:ref.fixed,a:x.sum,an:x.n,b:y.sum,bn:y.n,d,kind,freq,price,once:kind==='first'&&!ref.fixed&&y.n===1,tx:y.tx||[]}; });
  const groups={}; for(const it of items){ const g=groups[it.fixed?'*fixed':it.cat]||={id:it.fixed?'*fixed':it.cat,a:0,b:0,d:0,items:[]}; g.a+=it.a; g.b+=it.b; g.d+=it.d; g.items.push(it); }
  const avgOf=f=>ms.reduce((s,m)=>s+A.M[m][f],0)/ms.length, side=f=>({spent:f('spent'),fixed:f('fixed'),flex:f('flex'),income:f('income')});
  return {mb,ms,items,groups:Object.values(groups).sort((x,y)=>Math.abs(y.d)-Math.abs(x.d)),A:side(avgOf),B:side(f=>r[f]),partial:[mb,...ms].filter(m=>A.M[m].partial)}; }
// ---------- purchases added by hand ----------
export const MANUAL={id:'manual',name:'Added by hand',type:'cash'};
export function addManual(v,{date,amt,desc,cash,cat}){ if(!v.accounts.some(a=>a.id==='manual')) v.accounts.push({...MANUAL});
  const id='manual|'+(globalThis.crypto?.randomUUID?.()||Math.random().toString(36).slice(2)); const t={id,acct:'manual',date,amt,desc:desc||'Purchase',src:['manual']}; if(cash) t.cash=true;
  v.tx.push(t); if(cat) v.txCat[id]=cat; return id; }
// A hand-added purchase is replaced when a statement shows the same amount from 1 day before to 10 days after it.
export function reconcile(v){ const real=v.tx.filter(t=>t.acct!=='manual'), used=new Set(); let n=0;
  v.tx=v.tx.filter(t=>{ if(t.acct!=='manual'||t.cash) return true; const d=dnum(t.date);
    const h=real.find(x=>!used.has(x.id)&&x.amt===t.amt&&dnum(x.date)>=d-1&&dnum(x.date)<=d+10); if(!h) return true;
    used.add(h.id); if(v.txCat[t.id]&&!v.txCat[h.id]&&!v.rules[identify(h.desc).key]) v.txCat[h.id]=v.txCat[t.id]; delete v.txCat[t.id]; n++; return false; });
  return n; }
// ---------- plan for the current month: what has happened plus what is expected ----------
// Income that repeats from the same payer: how often, the regular amount, raises, and bonuses (deposits well above regular).
const FREQ={weekly:[7,52,'every week'],biweekly:[14,26,'every two weeks'],semimonthly:[15.2,24,'twice a month'],monthly:[30.4,12,'once a month']};
export function incomeStreams(A){ const by={}; for(const t of A.tx) if(t.cat===INCOME&&t.amt>0) (by[t.key]||=[]).push(t);
  const list=[];
  for(const L of Object.values(by)){ if(L.length<3) continue; const so=L.map(t=>t.amt).sort((a,b)=>a-b), med=so[Math.floor(so.length/2)];
    const extra=L.filter(t=>t.amt>med*1.1+5000), reg=L.filter(t=>!extra.includes(t)); if(reg.length<3) continue;
    const ds=reg.map(t=>t.d), g=ds.slice(1).map((d,i)=>d-ds[i]), share=(lo,hi)=>g.filter(x=>x>=lo&&x<=hi).length/g.length;
    const dom=reg.map(t=>+t.date.slice(8)), cl=[]; for(const x of dom){ const c=cl.find(c=>Math.abs(c.v-x)<=3); if(c){c.n++;} else cl.push({v:x,n:1}); }
    const top=cl.sort((a,b)=>b.n-a.n).slice(0,2), twoDays=top.length===2&&top[0].n+top[1].n>=dom.length*.85&&share(10,20)>=.8;
    let freq=null; if(share(6,8)>=.8) freq='weekly'; else if(share(13,15)>=.85&&!twoDays) freq='biweekly'; else if(twoDays) freq='semimonthly'; else if(share(26,35)>=.8) freq='monthly';
    // the regular amount now, and when it last stepped up or down
    const a=reg.map(t=>t.amt), amount=[...a.slice(-3)].sort((x,y)=>x-y)[Math.min(1,a.slice(-3).length-1)];
    let change=null; for(let i=a.length-1;i>0;i--){ if(!near(a[i],amount,.01)){ if(i<a.length-1&&a.slice(i+1).every(x=>near(x,amount,.01))&&Math.abs(amount-a[i])>=1000) change={from:a[i],to:amount,date:reg[i+1].date}; break; } }
    const days=top.map(c=>c.v).sort((x,y)=>x-y), last=reg[reg.length-1];
    const next=(s,e)=>{ const out=[]; if(freq==='semimonthly'){ for(let m=dstr(s).slice(0,7);dnum(m+'-01')<=e;m=addMonths(m,1)) for(const dd of days){ const d=Math.min(dnum(m+'-01')+dd-1,monthEnd(m)); if(d>=s&&d<=e&&d>last.d+5) out.push(d); } }
      else if(freq==='monthly'){ for(let m=dstr(s).slice(0,7);dnum(m+'-01')<=e;m=addMonths(m,1)){ const d=Math.min(dnum(m+'-01')+(+last.date.slice(8))-1,monthEnd(m)); if(d>=s&&d<=e&&d>last.d+5) out.push(d); } }
      else if(freq){ const p=FREQ[freq][0]; for(let d=last.d+p;d<=e;d+=p) if(d>=s) out.push(d); } return out; };
    list.push({key:L[0].key,name:L[0].name,freq,freqText:freq?FREQ[freq][2]:'at irregular times',days,amount,perMonth:freq?amount*FREQ[freq][1]/12:null,change,extra:extra.map(t=>({date:t.date,amt:t.amt,over:t.amt-amount})),count:reg.length,last:last.date,next,small:med<10000}); }
  list.sort((x,y)=>(y.perMonth||0)-(x.perMonth||0)); return {list}; }
export function plan(A,today){ const m=today.slice(0,7), s=monthStart(m), e=monthEnd(m), td=dnum(today), r=A.M[m], exp=[];
  const before=A.months.filter(x=>x<m), recent=before.slice(-3);
  // regular pay, projected from how often it arrives
  const now=r?r.tx.filter(t=>t.cat===INCOME&&t.amt>0):[], used=new Set();
  for(const st of incomeStreams(A).list){ if(!st.freq) continue;
    for(const d of st.next(s,e)){ const hit=now.find(x=>!used.has(x.id)&&x.key===st.key&&Math.abs(x.d-d)<=5); if(hit){used.add(hit.id);continue}
      exp.push({kind:'in',name:st.name,date:dstr(d),amt:st.amount}); } }
  // fixed bills not yet paid this month. Bills that vary are planned at their highest recent amount.
  for(const b of A.bills){ if(!b.active) continue; const l=b.last, a=b.steady?b.typical:Math.max(...b.tx.slice(-3).map(t=>-t.amt));
    if(!b.period||b.cad==='monthly'){ if(l.month>=m) continue; exp.push({kind:'bill',name:b.name,date:dstr(Math.min(s+(+l.date.slice(8))-1,e)),amt:-a,varies:!b.steady}); }
    else for(let d=Math.round(l.d+b.period); d<=e; d=Math.round(d+b.period)) if(d>=s&&d>l.d) exp.push({kind:'bill',name:b.name,date:dstr(d),amt:-a,varies:!b.steady}); }
  exp.sort((x,y)=>x.date<y.date?-1:x.date>y.date?1:0);
  const full=before.filter(x=>!A.M[x].partial).slice(-8);
  const latest=A.accounts.filter(a=>a.type!=='cash'&&A.cover[a.id]).map(a=>({name:a.name,last:dstr(A.cover[a.id][1])}));
  return {m,today,daysLeft:Math.max(1,e-td+1),inA:r?r.income:0,inE:exp.filter(x=>x.kind==='in').reduce((x,y)=>x+y.amt,0),
    fxA:r?r.fixed:0,fxE:-exp.filter(x=>x.kind==='bill').reduce((x,y)=>x+y.amt,0),flex:r?r.flex:0,exp,
    hist:full.map(x=>({m:x,left:A.M[x].income-A.M[x].spent,flex:A.M[x].flex})),latest}; }
// ---------- more views ----------
const spendTx=t=>t.cat!==TRANSFER&&t.cat!==INCOME;
// Category by month, each compared with its own average over the months shown.
export function trends(A,n=8){ const ms=A.months.slice(-n), rows={}; for(const m of ms){ for(const [c,x] of Object.entries(A.M[m].cats)) (rows[c]||=Object.fromEntries(ms.map(k=>[k,0])))[c===c?m:m]+=x; }
  const list=Object.entries(rows).map(([c,v])=>({c,v:ms.map(m=>v[m]),tot:ms.reduce((s,m)=>s+v[m],0)})).filter(r=>r.tot>0).sort((a,b)=>b.tot-a.tot);
  list.push({c:'*fixed',v:ms.map(m=>A.M[m].fixed),tot:0}); for(const r of list) r.avg=r.v.reduce((s,x)=>s+x,0)/ms.length;
  const full=ms.map((m,i)=>[m,i]).filter(([m])=>!A.M[m].partial), notes=[];
  if(full.length>=2){ const [lm,li]=full[full.length-1];
    for(const r of list){ if(r.c==='*fixed') continue; let k=0; for(let j=full.length-1;j>0&&r.v[full[j][1]]>r.v[full[j-1][1]];j--) k++;
      const x=r.v[li], others=full.filter(f=>f[1]!==li).map(f=>r.v[f[1]]), base=others.reduce((s,y)=>s+y,0)/Math.max(1,others.length);
      if(k>=3) notes.push({c:r.c,type:'rising',k,from:r.v[full[full.length-1-k][1]],to:x,m:lm,sev:x-r.v[full[full.length-1-k][1]]});
      else if(x>=base*1.5&&x-base>=10000) notes.push({c:r.c,type:'jump',x,base,m:lm,sev:x-base});
      else if(x<=base*.7&&base-x>=5000) notes.push({c:r.c,type:'drop',x,base,m:lm,sev:base-x}); }
    const f=list[list.length-1], d=f.v[li]-f.v[full[0][1]]; if(Math.abs(d)>=5000) notes.push({c:'*fixed',type:'fixed',d,from:full[0][0],m:lm,sev:Math.abs(d)*.5}); }
  return {ms,rows:list,notes:notes.sort((a,b)=>b.sev-a.sev).slice(0,4)}; }
// Small purchases you choose each time, repeated at the same places.
const ESSENTIAL=new Set(['Groceries','Transport','Housing','Utilities','Phone & internet','Insurance','Loan payments','Health','Childcare & school','Taxes','Fees & interest','Cash',PEOPLE]);
export function habits(A){ const ms=A.months.filter(m=>!A.M[m].partial); const span=Math.max(1,ms.length), by={};
  for(const t of A.tx) if(t.amt<0&&!t.bill&&spendTx(t)&&!ESSENTIAL.has(t.cat)&&ms.includes(t.month)&&-t.amt<15000) (by[t.key]||=[]).push(t);
  const L=Object.values(by).filter(x=>x.length>=4&&new Set(x.map(t=>t.month)).size>=2&&x.reduce((s,t)=>s-t.amt,0)/x.length<=5000).map(x=>{ const tot=x.reduce((s,t)=>s-t.amt,0); return {name:x[0].name,cat:x[x.length-1].cat,n:x.length,perMonth:x.length/span,avg:tot/x.length,year:tot/span*12}; }).sort((a,b)=>b.year-a.year).slice(0,6);
  return {span,list:L,skip:L.slice(0,4).reduce((s,h)=>s+h.avg*12,0)}; }
export function needsSplit(A,v,n=8){ const ms=A.months.slice(-n);
  const rows=ms.map(m=>{ let need=0,want=0; for(const t of A.M[m].tx) if(spendTx(t)) (isNeed(v,t.cat)?need-=t.amt:want-=t.amt); return {m,need,want,income:A.M[m].income,saved:A.M[m].saved,partial:A.M[m].partial}; });
  const full=rows.filter(r=>!r.partial&&r.income>0), av=k=>full.length?full.reduce((s,r)=>s+r[k],0)/full.length:0;
  return {rows,avg:{need:av('need'),want:av('want'),income:av('income'),saved:av('saved')},n:full.length}; }
export function calendar(A,m){ const r=A.M[m], days={}, bills={}, pay={};
  for(const t of r.tx){ const d=+t.date.slice(8); if(spendTx(t)){ days[d]=(days[d]||0)-t.amt; if(t.bill) (bills[d]||=[]).push(t.name); } else if(t.cat===INCOME&&t.amt>=50000) pay[d]=(pay[d]||0)+t.amt; }
  const end=+dstr(monthEnd(m)).slice(8), pd=Object.keys(pay).map(Number).sort((a,b)=>a-b), win=[];
  for(let i=0;i<pd.length;i++){ const a=pd[i], b=(pd[i+1]||end+1)-1; let out=0,inn=0; const bl=[]; for(const t of r.tx){ const d=+t.date.slice(8); if(d<a||d>b) continue; if(spendTx(t)){ out-=t.amt; if(t.bill) bl.push({name:t.name,amt:-t.amt}); } else if(t.cat===INCOME) inn+=t.amt; } win.push({a,b,inn,out,bills:bl.sort((x,y)=>y.amt-x.amt)}); }
  const first=(new Date(Date.UTC(+m.slice(0,4),+m.slice(5)-1,1))).getUTCDay(), early=Object.entries(bills).filter(([d])=>d<=15).flatMap(([d])=>r.tx.filter(t=>t.bill&&+t.date.slice(8)===+d)).reduce((s,t)=>s-t.amt,0), late=r.fixed-early;
  const top=Object.entries(days).map(([d,x])=>({d:+d,x,why:r.tx.filter(t=>+t.date.slice(8)===+d&&spendTx(t)).sort((p,q)=>p.amt-q.amt)[0].name})).sort((a,b)=>b.x-a.x).slice(0,3);
  return {m,days,bills,pay,end,first,win,early,late,top,partial:r.partial}; }
// Every month's spending by category, the largest 7 categories by name and the rest as Other.
export function byCategory(A,withFixed){ const ms=A.months, tot={}, per={};
  for(const m of ms){ per[m]={}; for(const t of A.M[m].tx){ if(!spendTx(t)||(!withFixed&&t.bill)) continue; per[m][t.cat]=(per[m][t.cat]||0)-t.amt; tot[t.cat]=(tot[t.cat]||0)-t.amt; } }
  const cats=Object.entries(tot).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).map(x=>x[0]), keep=cats.slice(0,cats.length>8?7:8), rest=cats.slice(keep.length);
  const rows=ms.map(m=>{ const v=keep.map(c=>Math.max(0,per[m][c]||0)); if(rest.length) v.push(Math.max(0,rest.reduce((s,c)=>s+(per[m][c]||0),0))); return {m,v,total:v.reduce((s,x)=>s+x,0)}; });
  return {ms,cats:rest.length?[...keep,'*other']:keep,rows,rest}; }
export const SECTIONS=['months','summary','bar','rest','changes','fixed'];
const hash=s=>{let a=0x811c9dc5,b=5381;for(let i=0;i<s.length;i++){a=Math.imul(a^s.charCodeAt(i),16777619);b=Math.imul(b,33)^s.charCodeAt(i)}return 'h:'+(a>>>0).toString(36)+(b>>>0).toString(36)};
export const signature=s=>s&&!s.startsWith('h:')?hash(s):s;
// Fills in settings missing from older data. The name lives only in here, inside the encrypted data.
export function normalize(v){ v.name||=''; v.plan||={save:0}; v.needs||={}; v.views||={hide:[],first:'month'}; if(!v.home){ v.home={layout:'overview'}; if(v.views.first==='month') v.views.first='home'; } v.theme||='auto'; v.plan.goal??=20; v.labels||={}; v.custom||=[]; v.merged||={}; v.fixedCats||={}; v.hide||=[];
  v.layout=[...(v.layout||[]).filter(x=>SECTIONS.includes(x.id)),...SECTIONS.filter(id=>!(v.layout||[]).some(x=>x.id===id)).map(id=>({id,on:true}))];
  for(const f of v.files) f.sig=signature(f.sig); return v; }
export const emptyVault=(name='')=>normalize({v:1,name,accounts:[],files:[],tx:[],rules:{},txCat:{},fixed:{}});
export const catList=v=>[...CATS.slice(0,-3),...v.custom,...CATS.slice(-3)].filter(c=>!v.merged[c]);
const NEEDS=new Set(['Housing','Utilities','Phone & internet','Insurance','Loan payments','Childcare & school','Groceries','Transport','Health']);
export const isNeed=(v,c)=>v.needs[c]??NEEDS.has(c);
export const isFixedCat=(v,c)=>v.fixedCats[c]??ALWAYS_FIXED.has(c);
// Replaces only the words the person chose to hide.
export function scrub(s,words){ s=String(s);
  if(words.length) s=s.replace(new RegExp(`(?<![\\p{L}\\p{N}])(?:${words.map(w=>w.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('|')})(?![\\p{L}\\p{N}])`,'giu'),'[hidden]'); return s; }
export function hideWords(v,words){ v.hide=[...new Set([...v.hide,...words.map(w=>w.toLowerCase())])];
  for(const t of v.tx){ const d=scrub(t.desc,v.hide); if(d===t.desc) continue; const a=identify(t.desc).key,b=identify(d).key; t.desc=d; if(a!==b) for(const m of [v.rules,v.fixed]) if(a in m&&!(b in m)) m[b]=m[a]; }
  const keys=new Set(v.tx.map(t=>identify(t.desc).key)); for(const m of [v.rules,v.fixed]) for(const k in m) if(!keys.has(k)&&scrub(k,v.hide)!==k) delete m[k];
  for(const x of [...v.files,...v.accounts]) x.name=scrubFile(x.name,v.hide); }
export const scrubFile=(s,words)=>scrub(s.replace(/_/g,' '),words);
