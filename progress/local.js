// Stands in for the online storage: keeps every record and photo in this phone (IndexedDB).
{
const open=new Promise((r,j)=>{const o=indexedDB.open('site-progress',1);o.onupgradeneeded=()=>{o.result.createObjectStore('docs');o.result.createObjectStore('blobs')};o.onsuccess=()=>r(o.result);o.onerror=()=>j(o.error)});
const D=new Map(),urls=new Map(),subs=new Set();
const tx=async(s,f)=>{const d=await open;return new Promise((r,j)=>{const t=d.transaction(s,'readwrite');f(t.objectStore(s));t.oncomplete=()=>r();t.onerror=t.onabort=()=>j({code:t.error?.name==='QuotaExceededError'?'quota_exceeded':'unavailable'})})};
const all=async s=>{const d=await open;return new Promise((r,j)=>{const t=d.transaction(s),o=t.objectStore(s),k=o.getAllKeys(),v=o.getAll();t.oncomplete=()=>r(k.result.map((x,i)=>[x,v.result[i]]));t.onerror=()=>j(t.error)})};
const ready=(async()=>{const docs=await all('docs');for(const[k,v]of docs)D.set(k,v);
  if(!D.has('settings/main')){const seed=await(await fetch('seed.json')).json();await tx('docs',o=>seed.forEach(x=>o.put(x.data,x.path)));seed.forEach(x=>D.set(x.path,x.data))}
  for(const[k,b]of await all('blobs'))urls.set(k,URL.createObjectURL(b));navigator.storage?.persist?.()})();
const meta={fromCache:false,hasPendingWrites:false};
const snap=k=>({id:k.split('/').pop(),exists:D.has(k),data:()=>D.has(k)?structuredClone(D.get(k)):undefined,metadata:meta});
const fire=k=>subs.forEach(s=>{if(k===s.p||k.startsWith(s.p+'/'))s.f()});
const sub=(p,f)=>{const s={p,f};subs.add(s);queueMicrotask(f);return()=>subs.delete(s)};
const put=async(k,v)=>{v=structuredClone(v);await tx('docs',o=>o.put(v,k));D.set(k,v);fire(k)};
const db={doc:k=>({set:v=>put(k,v),update:v=>D.has(k)?put(k,{...D.get(k),...v}):Promise.reject({code:'invalid_argument'}),delete:async()=>{await tx('docs',o=>o.delete(k));D.delete(k);fire(k)},onSnapshot:f=>sub(k,()=>f(snap(k)))}),
  collection:c=>{const q={orderBy:()=>q,onSnapshot:f=>sub(c,()=>f({docs:[...D.keys()].filter(k=>k.startsWith(c+'/')).map(snap),metadata:meta}))};return q}};
const assets={upload:async b=>{const id=crypto.randomUUID().replaceAll('-','');await tx('blobs',o=>o.put(b,id));urls.set(id,URL.createObjectURL(b));return{id}},
  delete:async id=>{await tx('blobs',o=>o.delete(id));URL.revokeObjectURL(urls.get(id));return{deleted:urls.delete(id)}}};
let done=null;window.saveDone=ok=>{done?.(ok);done=null};
const b64=b=>new Promise((r,j)=>{const f=new FileReader();f.onload=()=>r(f.result.slice(f.result.indexOf(',')+1));f.onerror=j;f.readAsDataURL(b)});
const downloads={save:async({filename,data})=>{const b=data instanceof Blob?data:new Blob([data]);if(done)throw{code:'rate_limited'};
  if(!window.Phone.begin())throw{code:'unavailable'};for(let i=0;i<b.size;i+=786432)if(!window.Phone.add(await b64(b.slice(i,i+786432))))throw{code:'unavailable'};
  const ok=await new Promise(r=>{done=r;window.Phone.finish(filename)});if(!ok)throw{code:'declined'};return{status:'saved'}}};
const browserSave={save:async({filename,data})=>{const a=document.createElement('a');a.href=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type:'text/csv'}));a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),6e4);return{status:'saved'}}};
window.LOCAL={url:id=>urls.get(id)||''};
window.claude={use:async n=>{await ready;return{db,assets,downloads:window.Phone?downloads:browserSave}[n]||null}};
}
