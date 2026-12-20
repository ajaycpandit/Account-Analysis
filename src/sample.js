// Invented sample household. Runs through the same CSV readers as real files.
import { addMonths } from './engine.js';
export function sampleCsvs(lastMonth) {
  let seed=7; const R=()=>(seed=(seed*16807)%2147483647)/2147483647, r=(a,b)=>a+(b-a)*R(), pick=a=>a[Math.floor(R()*a.length)];
  const bank=[], card=[]; const us=(m,d)=>`${m.slice(5)}/${String(d).padStart(2,'0')}/${m.slice(0,4)}`;
  for (let k=0;k<8;k++) { const m=addMonths(lastMonth,k-7), mo=+m.slice(5), B=(d,s,a)=>bank.push([us(m,d),s,a.toFixed(2)]), C=(d,s,a)=>card.push([us(m,d),us(m,Math.min(28,d+1)),s,a.toFixed(2)]);
    B(1,'OAKRIDGE MORTGAGE PYMT DES:MTG PMT ID:XXXX',-1985); const pay=k<3?2810:2890.4; B(5,'EXAMPLE CORP DES:PAYROLL ID:XXXX',pay); B(20,'EXAMPLE CORP DES:PAYROLL ID:XXXX',k===4?pay+1800:pay);
    B(12,'PECO ENERGY DES:BILL PAY',-([12,1,2].includes(mo)?208:[7,8].includes(mo)?176:118)-r(0,14)-(k===7?55:0)); B(14,'NORTH PENN WATER AUTHORITY',-r(52,60)); B(15,'TOYOTA FINANCIAL DES:RETAIL PAY',-389.12);
    B(18,'PROGRESSIVE INS DES:PREM',k>=7?-158.4:-131.75); B(22,'ATM WITHDRAWAL 00412 MAIN ST',-pick([60,80,100])); B(9,'ONLINE TRANSFER TO SAVINGS XXXX',-300); if (k%2) B(17,'ZELLE PAYMENT TO MAYA R',-r(30,90));
    C(3,'XFINITY INTERNET 800-555-0100 PA',k>=7?-95:-70); C(4,'T-MOBILE AUTO PAY',-85); C(7,'NETFLIX.COM',k>=6?-19.99:-17.99); C(8,'SPOTIFY USA',-11.99); if (k<7) C(10,'HULU 877-555-0144 CA',-18.99); C(13,'AMAZON PRIME*2K41',-14.99); if (k>=7) C(6,'PLANET FITNESS CLUB FEES',-24.99);
    for (let d=2;d<28;d+=Math.round(r(4,7))) C(d,pick(['GIANT 6442 NORTH WALES PA','WEGMANS #87 MONTGOMERYVILLE PA','TRADER JOE S #638']),-r(38,142));
    for (let i=0;i<(k===7?13:8);i++) C(Math.ceil(r(1,27)),pick(['TST* LUCIA TRATTORIA LANSDALE PA','DOORDASH*THAI GARDEN','STARBUCKS 08812','CHIPOTLE 1904','CORNER BAGEL CAFE']),-r(7,58));
    for (let i=0;i<5;i++) C(Math.ceil(r(1,27)),pick(['WAWA 8041 NORTH WALES PA','SUNOCO 03321','E-ZPASS REBILL']),-r(22,54));
    for (let i=0;i<4;i++) C(Math.ceil(r(1,27)),pick(['AMAZON MKTPL*7H2','TARGET 00012','HOME DEPOT 4110','CVS/PHARMACY #1101']),-r(12,96));
    if (k===7) C(19,'BEST BUY 00571',-429.99); if (k===5) C(16,'AMAZON MKTPL REFUND',34.5);
    const due=card.filter(x=>x[0].startsWith(m.slice(5))).reduce((s,x)=>s+ +x[3],0); B(26,'EXAMPLE BANK CREDIT CARD DES:AUTOPAY',due); C(26,'AUTOMATIC PAYMENT - THANK YOU',-due); B(28,'INTEREST PAID',1.12);
  }
  const j=(h,r)=>h+'\n'+r.map(x=>x.map(c=>`"${c}"`).join(',')).join('\n');
  return { bank:j('Date,Description,Amount',bank), card:j('Transaction Date,Post Date,Description,Amount',card) };
}
