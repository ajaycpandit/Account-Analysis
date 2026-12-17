// Encrypted storage. Each person's data is one AES-256-GCM blob; the key comes from their passphrase
// (PBKDF2-SHA-256, 600,000 rounds) and is never stored.
const ITER=600000, te=new TextEncoder(), td=new TextDecoder();
const b64=u=>{let s='';u=new Uint8Array(u);for(let i=0;i<u.length;i+=8192)s+=String.fromCharCode(...u.subarray(i,i+8192));return btoa(s)}, un=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const open=()=>new Promise((ok,no)=>{const r=indexedDB.open('where-it-went',1);r.onupgradeneeded=()=>r.result.createObjectStore('vaults',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const run=async(mode,f)=>{const db=await open();try{return await new Promise((ok,no)=>{const t=db.transaction('vaults',mode),q=f(t.objectStore('vaults'));t.oncomplete=()=>ok(q?.result);t.onerror=t.onabort=()=>no(t.error||new Error('storage'))})}finally{db.close()}};
const all=()=>run('readonly',s=>s.getAll());
// Earlier versions stored a readable name beside the encrypted data. Remove it on sight.
export async function count(){const r=await all();for(const x of r)if('name' in x){delete x.name;await run('readwrite',s=>s.put(x))}return r.length}
// No list of people exists: a passphrase is tried against every space here.
export async function find(pass){for(const r of await all()){try{return await Session.unlock(r,pass)}catch(e){if(e.message!=='wrong')throw e}}return null}
export const get=id=>run('readonly',s=>s.get(id));
export const remove=id=>run('readwrite',s=>s.delete(id));
async function derive(pass,salt,iter){const k=await crypto.subtle.importKey('raw',te.encode(pass.normalize('NFKC')),'PBKDF2',false,['deriveKey']);return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:iter},k,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])}
const aad=r=>te.encode(`wiw1|${r.id}`);
export class Session{
  constructor(id,salt,iter,key,rev){Object.assign(this,{id,salt,iter,key,rev});this.q=Promise.resolve()}
  static async create(pass,data){const salt=crypto.getRandomValues(new Uint8Array(16));const s=new Session(crypto.randomUUID(),salt,ITER,await derive(pass,salt,ITER),0);await s.save(data);return s}
  static async unlock(rec,pass){const salt=un(rec.salt),key=await derive(pass,salt,rec.iter);let pt;
    try{pt=await crypto.subtle.decrypt({name:'AES-GCM',iv:un(rec.iv),additionalData:aad(rec)},key,un(rec.ct))}catch{throw new Error('wrong')}
    return{session:new Session(rec.id,salt,rec.iter,key,rec.rev),data:JSON.parse(td.decode(pt))}}
  save(data){const pt=te.encode(JSON.stringify(data));return this.q=this.q.catch(()=>{}).then(async()=>{
    const cur=await get(this.id);if(this.rev>0&&(!cur||cur.rev!==this.rev))throw new Error('conflict');
    const iv=crypto.getRandomValues(new Uint8Array(12)),ct=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad(this)},this.key,pt);
    await run('readwrite',s=>s.put({id:this.id,salt:b64(this.salt),iter:this.iter,iv:b64(iv),ct:b64(ct),rev:this.rev+1}));this.rev++})}
  async repass(pass,data){const salt=crypto.getRandomValues(new Uint8Array(16)),key=await derive(pass,salt,ITER);await this.q.catch(()=>{});this.salt=salt;this.iter=ITER;this.key=key;await this.save(data)}
}
export const backup=async id=>JSON.stringify({app:'where-it-went',...(await get(id))});
export async function restore(text,pass){let r;try{r=JSON.parse(text)}catch{throw new Error('format')}
  if(r?.app!=='where-it-went'||![r.id,r.salt,r.iv,r.ct].every(x=>typeof x==='string')||!(r.iter>=100000&&r.iter<=5e6)||!(r.rev>=1))throw new Error('format');
  const{app,name,...rec}=r;const o=await Session.unlock(rec,pass);const cur=await get(rec.id);o.session.rev=cur?cur.rev:0;
  if(cur&&cur.rev>rec.rev)o.older=true;return o}
