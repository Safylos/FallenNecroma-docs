'use strict';
const byId=new Map(fiches.map(r=>[r.id,r])), $=id=>document.getElementById(id);
const title=id=>id.replace(/^(SM|BP|DA|NS|NE|T|MI|LL|LG)_/,'').replace(/([a-z])([A-Z])/g,'$1 $2').replaceAll('_',' ');
const norm=v=>v.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const dict=new Map(fiches.map(r=>[r.id,norm([r.id,title(r.id),r.f,r.p,...r.paint].join(' '))]));
const order=['SM_BoulderClassic1','SM_CliffClassic1','SM_KnotwoodTree03','SM_PineSnowCover01','BP_StylizedSky_Classic','BP_Fantasy_Water','NS_WaterfallSplash'];
const rank=x=>order.indexOf(x)<0?999:order.indexOf(x);
const sorted=fiches.slice().sort((a,b)=>rank(a.id)-rank(b.id)||a.f.localeCompare(b.f,'fr')||a.id.localeCompare(b.id,'fr',{numeric:true}));
let light='jour',active='A',big=null;
const panel={},timers={},states={},storage='fallen.atlas.public.v1';let saves=[];
const blank=id=>({id,mode:'angles',frame:0,ix:0});
function options(s){const r=byId.get(s.id);return [['angles',r.kind==='mesh'||r.kind==='proxy'||r.kind==='terrain'?'Vues tournantes':'Séquence illustrée'],...(r.lights.includes(light)?[['captures','Capture Unreal']]:[]),...(r.pal.length?[['variantes','Palettes et variantes']]:[]),...(r.shapes?[['formes','Formes des feuilles · Unreal']]:[]) ]}
function source(s){
 const r=byId.get(s.id),m=s.mode,n=m==='angles'?8:m==='formes'?r.shapes.length:m==='variantes'?r.pal.length:1;
 return {url:m+'/'+r.id+'-'+light+'.webp',cols:m==='angles'||m==='formes'?4:m==='variantes'?n:1,rows:m==='angles'?2:m==='formes'?Math.ceil(n/4):1,i:m==='angles'?s.frame:m==='captures'?0:s.ix,n};
}
function pixels(dst,src){
 dst.style.backgroundImage='url("'+src.url+'")';dst.style.backgroundSize=src.cols*100+'% '+src.rows*100+'%';
 dst.style.backgroundPosition=(src.cols<=1?0:100*(src.i%src.cols)/(src.cols-1))+'% '+(src.rows<=1?0:100*Math.floor(src.i/src.cols)/(src.rows-1))+'%';
}
function paint(side){
 const s=states[side],p=panel[side],src=source(s);
 pixels(p.querySelector('.pix'),src);p.querySelector('.meter').textContent=src.n>1?(src.i+1)+' / '+src.n:'Unreal';
 p.querySelector('.stamp').textContent=light==='jour'?'☀ Jour':'☾ Nuit';
 if(big===side){pixels($('bigScene').firstElementChild,src);$('bigCount').textContent=src.i+1+' / '+src.n;$('bigPrev').disabled=$('bigNext').disabled=src.n<2}
}
function stop(side){clearInterval(timers[side]);timers[side]=null;panel[side].querySelector('.play').textContent='Lecture'}
function step(side,by){const s=states[side],src=source(s);if(src.n<2)return;const i=(src.i+by%src.n+src.n)%src.n;if(s.mode==='angles')s.frame=i;else{s.ix=i;panel[side].querySelector('.sub').value=String(i)}paint(side)}
function gestures(scene,get){
 let start=null;
 scene.onpointerdown=e=>{if(e.button!==0)return;start=e.clientX;scene.setPointerCapture(e.pointerId)};
 scene.onpointermove=e=>{const side=get();if(start==null||!side)return;let n=Math.trunc((e.clientX-start)/30);if(n){stop(side);step(side,n);start+=30*n}};
 scene.onlostpointercapture=()=>start=null;
 scene.onkeydown=e=>{if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();stop(get());step(get(),e.key==='ArrowRight'?1:-1)}};
}
function render(side){
 const s=states[side],r=byId.get(s.id),p=panel[side],get=cl=>p.querySelector('.'+cl);stop(side);
 const opts=options(s);if(!opts.some(([k])=>k===s.mode))s.mode='angles';
 get('family').textContent=r.f;get('name').textContent=r.id;get('path').textContent=r.p;
 get('size').textContent=r.d?'Dimensions · '+r.d.map(v=>Number(v).toLocaleString('fr-FR',{maximumFractionDigits:2})).join(' × ')+' m':'';
 get('ft').textContent=r.paint.length?'Types de peinture · '+r.paint.join(', '):'';
 get('mode').replaceChildren(...opts.map(([k,t])=>new Option(t,k)));get('mode').value=s.mode;
 const subs=s.mode==='variantes'?r.pal:s.mode==='formes'?r.shapes:[];
 get('subblock').hidden=!subs.length;get('subLabel').textContent=s.mode==='formes'?'Forme des feuilles':'Variante';
 get('sub').replaceChildren(...subs.map((v,i)=>new Option(v==='Original'?'D’origine':v.replaceAll('_',' '),i)));
 if(!Number.isInteger(s.ix)||s.ix<0||s.ix>=subs.length)s.ix=0;get('sub').value=String(s.ix);
 get('prev').disabled=get('next').disabled=source(s).n<2;get('play').disabled=s.mode!=='angles';
 get('hint').textContent=s.mode==='captures'?'Rendu fixe du moteur. Compare la lumière et les matériaux d’origine.':s.mode==='formes'?'Même arbre, même éclairage. Chaque image montre une forme de feuillage rendue dans Unreal.':s.mode==='variantes'?'Même cadrage pour comparer les variantes. Les réglages libres sont disponibles en 3D locale.':r.kind==='mesh'?'Glisse horizontalement pour examiner la silhouette sous huit angles.':r.kind==='proxy'?'Huit vues sur une géométrie représentative. Le mouvement du Blueprint est simplifié.':r.kind==='terrain'?'Couche de terrain sur un relief de démonstration.':r.kind==='sprite'?'Texture présentée dans une composition de démonstration.':'Séquence de huit instants illustrant l’ambiance.';
 paint(side)
}
function choose(side,id){states[side]=blank(id);render(side);highlight()}
function highlight(){for(const b of $('target').children)b.setAttribute('aria-pressed',String(b.dataset.to===active));for(const b of $('items').children)if(b.dataset.id)b.setAttribute('aria-pressed',String(b.dataset.id===states[active].id))}
function list(){
 const words=norm($('query').value.trim()).split(/\s+/).filter(Boolean),family=$('family').value;
 const ids=sorted.filter(r=>(!family||family===r.f)&&words.every(w=>dict.get(r.id).includes(w)));
 if(words.length)ids.sort((a,b)=>Number(norm(b.id)===words.join(' '))-Number(norm(a.id)===words.join(' ')));
 const grid=$('items');grid.replaceChildren();$('found').textContent=ids.length+' / '+fiches.length;
 let batch=document.createDocumentFragment();
 for(const r of ids){const b=document.createElement('button'),im=new Image(),t=document.createElement('span');b.className='tile';b.dataset.id=r.id;b.title=r.id;im.loading='lazy';im.decoding='async';im.alt='';im.src='vignettes/'+r.id+'.webp';t.textContent=title(r.id);b.append(im,t);batch.append(b)}
 grid.append(batch);if(!ids.length)grid.textContent='Aucun décor trouvé. Essaie un autre nom ou une autre famille.';
 grid.scrollTop=0;highlight();
}
function setLight(v){
 light=v;for(const b of $('lights').children)b.setAttribute('aria-pressed',String(b.dataset.light===v));
 render('A');render('B');
}
for(const side of ['A','B']){
 const p=$('panel').content.firstElementChild.cloneNode(true);panel[side]=p;p.dataset.side=side;$('panels').append(p);p.querySelector('.badge').textContent=side;
 const get=cl=>p.querySelector('.'+cl);
 states[side]=blank(order[side==='A'?0:1]);
 get('mode').setAttribute('aria-label','Aperçu '+side);get('mode').onchange=e=>{states[side].mode=e.target.value;states[side].ix=0;render(side)};
 get('sub').id='sub'+side;get('subLabel').htmlFor=get('sub').id;
 get('sub').onchange=e=>{states[side].ix=Number(e.target.value);paint(side)};
 get('prev').onclick=()=>{stop(side);step(side,-1)};get('next').onclick=()=>{stop(side);step(side,1)};
 get('play').onclick=()=>{if(timers[side])return stop(side);get('play').textContent='Pause';timers[side]=setInterval(()=>step(side,1),240)};
 get('zoom').onclick=()=>{big=side;$('caption').textContent=side+' · '+states[side].id;$('large').showModal();paint(side)};
 get('scene').setAttribute('aria-label','Aperçu '+side+' · flèches pour changer de vue');gestures(get('scene'),()=>side);render(side)
}
$('close').onclick=()=>$('large').close();$('large').onclose=()=>big=null;
$('bigPrev').onclick=()=>step(big,-1);$('bigNext').onclick=()=>step(big,1);gestures($('bigScene'),()=>big);
for(const b of $('lights').children)b.onclick=()=>setLight(b.dataset.light);
for(const b of $('target').children)b.onclick=()=>{active=b.dataset.to;highlight()};
$('copy').onclick=()=>{states.B={...states.A};active='B';render('B');highlight()};
$('items').onclick=e=>{const id=e.target.closest('button')?.dataset.id;if(byId.has(id))choose(active,id)};
for(const f of [...new Set(sorted.map(r=>r.f))].sort((a,b)=>a.localeCompare(b,'fr'))) $('family').add(new Option(f,f));
$('query').oninput=$('family').onchange=list;
$('subtitle').textContent=fiches.length+' décors · '+new Set(sorted.map(r=>r.f)).size+' familles · Comparaison sans installation';
function normalize(x){
 if(!x||typeof x.name!=='string'||!x.name.trim()||!['jour','nuit'].includes(x.light))throw Error();
 const v={name:x.name.trim().slice(0,70),light:x.light};
 for(const k of ['A','B']){const a=x[k],r=a&&byId.get(a.id);if(!r||!['angles','captures','formes','variantes'].includes(a.mode))throw Error();v[k]={id:r.id,mode:a.mode,ix:Number.isInteger(a.ix)?a.ix:0,frame:Number.isInteger(a.frame)&&a.frame>=0&&a.frame<8?a.frame:0}}
 return v;
}
function menu(){$('saved').replaceChildren(...saves.map((x,i)=>new Option(x.name,i)));$('open').disabled=$('export').disabled=!saves.length}
function persist(){try{localStorage.setItem(storage,JSON.stringify(saves))}catch{$('info').textContent='Le stockage est indisponible. Exporte ta liste avant de fermer.'}menu()}
try{saves=JSON.parse(localStorage.getItem(storage)||'[]').map(normalize)}catch{}menu();
$('save').onclick=()=>{saves.unshift(normalize({name:$('nom').value.trim()||'Comparaison '+(saves.length+1),light,...states}));$('nom').value='';$('info').textContent='Comparaison enregistrée.';persist()};
$('open').onclick=()=>{const v=saves[Number($('saved').value)];states.A={...v.A};states.B={...v.B};setLight(v.light);highlight();$('info').textContent=v.name+' chargée.'};
$('export').onclick=()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(saves,null,2)],{type:'application/json'})),a=document.createElement('a');a.href=url;a.download='Fallen-Necromer-comparaisons.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),5000)};
$('import').onchange=async e=>{try{const arr=JSON.parse(await e.target.files[0].text()).map(normalize);saves=[...arr,...saves];$('info').textContent=arr.length+' comparaison(s) importée(s).';persist()}catch{$('info').textContent='Fichier de comparaisons incompatible.'}e.target.value=''};
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop('A');stop('B')}});
const initial=new URLSearchParams(location.search);
if(byId.has(initial.get('a')))choose('A',initial.get('a'));
if(byId.has(initial.get('b')))choose('B',initial.get('b'));
if([...$('family').options].some(o=>o.value===initial.get('famille')))$('family').value=initial.get('famille');
list();
