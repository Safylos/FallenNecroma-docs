// Le fragment d'activation n'est pas envoyé au serveur. On le retire avant de charger l'interface.
(() => {
 'use strict';
 const base=new URL('./atelier-v1/',document.currentScript.src),match=/^#atelier=([A-Za-z0-9_-]{43})$/.exec(location.hash);
 const malformed=!match&&location.hash.startsWith('#atelier=');
 if(match||malformed)history.replaceState(null,'',location.pathname+location.search);
 const ad=s=>new TextEncoder().encode('FN3D01'+s),hex=buf=>Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,'0')).join('');
 function importKey(s){if(!/^[A-Za-z0-9_-]{43}$/.test(s))throw Error('Le code doit contenir 43 caractères.');const raw=Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='),c=>c.charCodeAt(0));return crypto.subtle.importKey('raw',raw,'AES-GCM',false,['decrypt']);}
 const initial=match?importKey(match[1]):null;
 let key=null,index=null,dbp=null,mem=new Map(),pending=new Map();
 function database(){if(!dbp)dbp=new Promise((ok,no)=>{const r=indexedDB.open('fallen-galerie-acces',1);r.onupgradeneeded=()=>r.result.createObjectStore('personnel');r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});return dbp;}
 async function store(op,value){const db=await database();return await new Promise((ok,no)=>{const tx=db.transaction('personnel',op==='get'?'readonly':'readwrite'),os=tx.objectStore('personnel'),r=op==='put'?os.put(value,'cle'):op==='get'?os.get('cle'):os.delete('cle');tx.oncomplete=()=>ok(r.result);tx.onerror=tx.onabort=()=>no(tx.error)});}
 const req=async n=>{const r=await fetch(new URL(n,base),{referrerPolicy:'no-referrer',credentials:'omit',cache:n==='edition.json'?'no-cache':'default',redirect:'error'});if(!r.ok)throw Error('Le serveur ne fournit pas les données 3D ('+r.status+').');return r;};
 async function decrypt(k,h,slot){if(!/^[0-9a-f]{64}$/.test(h))throw Error('Référence de données invalide.');
  const b=new Uint8Array(await (await req(h+'.bin')).arrayBuffer());
  if(b.length<34||new TextDecoder().decode(b.subarray(0,6))!=='FN3D01'||hex(await crypto.subtle.digest('SHA-256',b))!==h)throw Error('Données 3D incomplètes. Recharge la page.');
  let zipped;try{zipped=await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(6,18),additionalData:ad(slot)},k,b.subarray(18));}catch{throw Error('Cet accès personnel ne correspond pas à cette édition.');}
  return new Uint8Array(await new Response(new Blob([zipped]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());}
 async function open(candidate,persist){
  if(malformed&&!candidate&&!index)throw Error('Lien personnel incomplet. Rouvre ton lien privé.');
  if(index&&!candidate)return true;
  const k=candidate?await importKey(candidate):initial?await initial:key||await store('get').catch(()=>null);
  if(!k)return false;
  const ed=await (await req('edition.json')).json();if(ed.version!==1)throw Error('Édition 3D incompatible.');
  const next=JSON.parse(new TextDecoder().decode(await decrypt(k,ed.index,'index')));
  index=next;key=k;if(initial||persist)await store('put',key).catch(()=>{});return true;}
 async function get(kind,p){
  const row=index?.[kind+'/'+p];if(!Array.isArray(row))throw Error('Ressource absente de cet atelier.');
  const [h,o,n]=row;let b=mem.get(h);
  if(!b){let wait=pending.get(h);if(!wait){wait=decrypt(key,h,'data');pending.set(h,wait);}
   try{b=await wait;}finally{pending.delete(h);}
   if(mem.size>23)mem.delete(mem.keys().next().value);mem.set(h,b);}
  if(!Number.isSafeInteger(o)||!Number.isSafeInteger(n)||o<0||n<=0||o+n>b.length)throw Error('Ressource incomplète.');
  return new Blob([b.subarray(o,o+n)],{type:p.endsWith('.webp')?'image/webp':'text/plain'});}
 async function forget(){key=null;index=null;mem.clear();pending.clear();await store('delete').catch(()=>{});location.replace(location.pathname+location.search);}
 window.fnStudioAccess={open,get,forget};
})();
