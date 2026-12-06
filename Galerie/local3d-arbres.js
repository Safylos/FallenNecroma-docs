(function childBoot(start){
  window.addEventListener('message',async function first(event){
    if(event.source!==parent||event.data?.type!=='ouvrir'||!event.ports?.length)return;
    window.removeEventListener('message',first);
    const port=event.ports[0],files=new Map(event.data.files),urls=new Map();
    const storage={getItem:()=>event.data.saved,setItem:(key,value)=>{event.data.saved=value;port.postMessage({type:'save',value})}};
    const waiting=new Map();let seq=0;
    port.onmessage=e=>{const w=waiting.get(e.data?.id);if(!w)return;waiting.delete(e.data.id);if(e.data.error)w.no(Error(e.data.error));else w.ok(e.data.blob);};
    const file=async(path)=>{if(event.data.online)return await new Promise((ok,no)=>{const id=++seq;waiting.set(id,{ok,no});port.postMessage({type:'asset',path,id})});const f=files.get(path);if(!f)throw Error('Ressource locale manquante · '+path);return f};
    const assign=(el,path)=>{async function load(){
      try{if(!urls.has(path))urls.set(path,file(path).then(f=>URL.createObjectURL(f)));el.src=await urls.get(path);}
      catch{urls.delete(path);el.alt='Aperçu indisponible';el.dispatchEvent(new Event('error'));}
    }
    if(event.data.online&&el.loading==='lazy'&&'IntersectionObserver' in window){const obs=new IntersectionObserver(es=>{if(es.some(x=>x.isIntersecting)){obs.disconnect();load();}},{rootMargin:'180px'});obs.observe(el);}else load();};
    const split=(text,prefix,tail='')=>{
      const s=text.trim();
      if(!s.startsWith(prefix)||(tail&&!s.endsWith(tail)))throw Error('Format de données incompatible');
      return JSON.parse(s.slice(prefix.length,tail?-tail.length:undefined));
    };
    const dec=async(dir,id)=>{
      if(!/^[A-Za-z0-9_ -]+$/.test(id))throw Error('Référence invalide');
      const value=split(await (await file(dir+'/'+id+'.js')).text(),'receive('+JSON.stringify(id)+',',')');
      if(typeof value!=='string'||(dir==='images'?!/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(value):!/^[A-Za-z0-9+/=]+$/.test(value)))throw Error('Données de ressource invalides');
      return value;
    };
    const tree=async(id)=>split(await (await file('atelier3d/'+id+'.js')).text(),'window.Forest.register('+JSON.stringify(id)+',',');');
    const blobText=async path=>(await file(path)).text();
    const swap=document.getElementById('autreAtelier');if(swap)swap.onclick=e=>{e.preventDefault();port.postMessage({type:'switch'})};
    async function ask(question){
      const dlg=document.createElement('dialog'),msg=document.createElement('p'),ok=document.createElement('button'),no=document.createElement('button');
      msg.textContent=question;ok.textContent='Supprimer';no.textContent='Annuler';dlg.append(msg,no,ok);document.body.append(dlg);dlg.showModal();
      return new Promise(resolve=>{const finish=v=>{dlg.close();dlg.remove();resolve(v)};ok.onclick=()=>finish(true);no.onclick=()=>finish(false);dlg.oncancel=e=>{e.preventDefault();finish(false)}});
    }
    function copyHelp(content){
      const dlg=document.createElement('dialog'),area=document.createElement('textarea'),end=document.createElement('button');
      area.value=content;area.rows=7;area.readOnly=true;end.textContent='Fermer';dlg.append('Copie avec Ctrl+C',area,end);document.body.append(dlg);dlg.showModal();area.select();end.onclick=()=>{dlg.close();dlg.remove()};
    }
    try{await start({storage,assign,dec,tree,blobText,split,ask,copyHelp});port.postMessage({type:'ready'})}
    catch(e){const msg='Impossible d’ouvrir cet atelier. '+e.message;document.body.replaceChildren(document.createTextNode(msg));port.postMessage({type:'error',message:e.message})}
  });
})(async function(offline){
window.TreeAssets=offline.split(await offline.blobText('atelier3d/textures.js'),'window.TreeAssets=',';');
for(const v of Object.values(TreeAssets.images))if(typeof v!=='string'||!/^data:image\/webp;base64,[A-Za-z0-9+/=]+$/.test(v))throw Error('Texture invalide');
// Un seul contexte WebGL pour toutes les vues. Aucune dépendance réseau.
window.Forest=(()=>{
 const surface=document.createElement('canvas'),g=surface.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true});
 if(!g||!window.TreeAssets)return {available:false};
 const models=new Map(),loads=new Map(),images=new Map(),views=new WeakMap();
 let frame;
 const cameras={A:{},B:{}};
 function home(side){
   for(const camera of side?[cameras[side]]:Object.values(cameras))
     Object.assign(camera,{yaw:.34,pitch:.16,scale:1,pan:[0,0]});
   update(side);
 }
 function basis(a,b){
   const c=Math.cos(a),s=Math.sin(a),u=Math.cos(b),v=Math.sin(b);
   return [s*-1,c*v,c*u, c,s*v,s*u, 0,u,-v]; // lignes droite, haut, profondeur
 }
 const vs=`#version 300 es
 layout(location=0) in vec3 pos;
 layout(location=1) in vec3 normal;
 layout(location=2) in vec2 uv;
 uniform vec4 bounds;
 uniform vec2 heights,pan;
 uniform float scale,floorZ;
 uniform mat3 camera,sun;
 uniform bool ground,depthOnly;
 out vec2 st;out vec3 n,shadow,p;out float h;
 void main(){
   p=ground?vec3(pos.xy,floorZ-.002):(pos-bounds.xyz)/bounds.w;
   vec3 q=camera*p;
   vec3 lp=(sun*p)*vec3(.89,.89,.42);
   shadow=lp*.5+.5;
   gl_Position=depthOnly?vec4(lp,1.):vec4(q.xy*scale+pan,q.z*.22,1.);
   st=uv;n=normal;h=(pos.z-heights.x)/max(heights.y-heights.x,.001);
 }`;
 const fs=`#version 300 es
 precision highp float;
 precision highp sampler2DShadow;
 in vec2 st;in vec3 n,shadow,p;in float h;
 uniform sampler2D maskTex,ss,albedo;
 uniform sampler2DShadow depthMap,skyMap;
 uniform float amount;
 uniform bool leaf,ground,night,depthOnly,colored,world,snow;
 uniform vec3 base,top,tint;
 uniform mat3 sun;
 out vec4 frag;
 float visibility(){
   if(any(greaterThan(abs(shadow-.5),vec3(.496))))return 1.;
   float v=0.;
   for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)
     v+=texture(depthMap,shadow+vec3(vec2(i,j)/1024.,-.0011));
   return v/9.;
 }
 void main(){
   if(leaf && texture(maskTex,st).r<.34)discard;
   if(depthOnly){frag=vec4(1.);return;}
   float lit=visibility();
   vec3 rgb;
   if(ground){
     float shade=1.-.27*exp(-7.*dot(p.xy,p.xy))-.23*(1.-lit);
     rgb=(night?vec3(.034,.055,.104):vec3(.71,.76,.72))*shade;
   }else{
     float d=-(sun*normalize(n)).z;
     vec3 tex=pow(texture(albedo,st).rgb,vec3(2.2));
     vec3 pigment=snow?vec3(.9,.96,1.):tex*tint;
     float diffuse=max(d,0.);
     if(leaf){
       float f=smoothstep(.14,.86,h);
       if(world)f=.55+.45*f;
       pigment=colored?tex:mix(base,top,f);
       diffuse=.35+.65*abs(d);
       pigment*=.82+.32*texture(ss,st).r;
     }
     if(amount>0.&&!snow){
       // Vue verticale du modèle. Les branches abritées reçoivent moins de neige.
       vec3 sky=p.yxz*vec3(.445,.445,-.21)+.5;
       sky.z-=.002+.045*amount;
       float exposed=0.;
       for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)
         exposed+=texture(skyMap,sky+vec3(vec2(i,j)*.0015,0.))/9.;
       float slope=leaf?.38+.62*abs(normalize(n).z):max(0.,normalize(n).z);
       float cover=smoothstep(.03,.88,slope+amount-.53)*mix(leaf?.16:.02,1.,exposed)*smoothstep(0.,.38,amount);
       pigment=mix(pigment,vec3(.80,.91,1.),cover);
       diffuse=mix(diffuse,.63+.24*diffuse,cover);
     }
     vec3 fill=night?vec3(.19,.26,.49):vec3(.52,.57,.64);
     vec3 key=night?vec3(.30,.48,.90):vec3(1.22,1.13,.92);
     rgb=pigment*(fill+key*diffuse*(.16+.84*lit));
   }
   frag=vec4(pow(max(rgb,vec3(0.)),vec3(1./2.2)),1.);
 }`;
 const program=g.createProgram();
 for(const [type,source] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]]){
   const shader=g.createShader(type);g.shaderSource(shader,source);g.compileShader(shader);
   if(!g.getShaderParameter(shader,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(shader));
   g.attachShader(program,shader);
 }
 g.linkProgram(program);
 if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
 g.useProgram(program);g.enable(g.DEPTH_TEST);
 const loc=Object.fromEntries(Array.from({length:g.getProgramParameter(program,g.ACTIVE_UNIFORMS)},(_,i)=>{
   const k=g.getActiveUniform(program,i).name;return [k,g.getUniformLocation(program,k)];
 }));
 const flag=(k,v)=>g.uniform1i(loc[k],Number(v)),vec=(k,v)=>g.uniform3fv(loc[k],v);
 ['maskTex','ss','albedo','depthMap','skyMap'].forEach((k,i)=>flag(k,i));
 const T=g.TEXTURE_2D,F=g.FRAMEBUFFER;
 function bind(i,t){g.activeTexture(g.TEXTURE0+i);g.bindTexture(T,t)}
 function depth(size){
   const t=g.createTexture();bind(3,t);
   g.texImage2D(T,0,g.DEPTH_COMPONENT24,size,size,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
   g.texParameteri(T,g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE);
   g.texParameteri(T,g.TEXTURE_MIN_FILTER,g.LINEAR);
   return t;
 }
 const map=depth(1024),skyMap=depth(1024),dummy=depth(1),fb=g.createFramebuffer();
 g.bindFramebuffer(F,fb);g.framebufferTexture2D(F,g.DEPTH_ATTACHMENT,T,map,0);
 g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
 if(g.checkFramebufferStatus(F)!==g.FRAMEBUFFER_COMPLETE)return {available:false};
 g.bindFramebuffer(F,null);
 const white=g.createTexture();bind(0,white);
 g.texImage2D(T,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
 function texture(name){
   if(!name)return Promise.resolve(white);
   if(!images.has(name))images.set(name,new Promise((resolve,reject)=>{
     const im=new Image();
     im.onload=()=>{const t=g.createTexture();bind(0,t);g.texImage2D(T,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,im);g.generateMipmap(T);resolve(t)};
     im.onerror=()=>reject(Error('Texture introuvable · '+name));im.src=TreeAssets.images[name];
   }));
   return images.get(name);
 }
 const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
 function geometry(vertices,indices){
   const vao=g.createVertexArray();g.bindVertexArray(vao);
   for(const [target,data] of [[g.ARRAY_BUFFER,vertices],[g.ELEMENT_ARRAY_BUFFER,indices]]){
     g.bindBuffer(target,g.createBuffer());g.bufferData(target,data,g.STATIC_DRAW);
   }
   [3,3,2].forEach((size,i)=>{g.enableVertexAttribArray(i);g.vertexAttribPointer(i,size,g.FLOAT,false,32,i*12)});
   return ()=>{g.bindVertexArray(vao);g.drawElements(g.TRIANGLES,indices.length,g.UNSIGNED_INT,0)};
 }
 const plane=geometry(new Float32Array([[-80,-80],[80,-80],[80,80],[-80,80]].flatMap(p=>[...p,0,0,0,1,0,0])),new Uint32Array([0,1,2,0,2,3]));
 function register(name,t){
   for(const p of t.parts){
     p.draw=geometry(new Float32Array(bytes(p.vertices).buffer),new Uint32Array(bytes(p.indices).buffer));
     delete p.vertices;delete p.indices;
   }
   models.set(name,t);
 }
 function model(name){
   if(!loads.has(name))loads.set(name,offline.tree(name).then(t=>{register(name,t);return models.get(name)}));
   return loads.get(name);
 }
 function linear(hex){return hex.slice(1).match(/../g).map(v=>{const x=parseInt(v,16)/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4})}
 function render(c,{tree,parts,night,colors,amount}){
   const {yaw,pitch,scale,pan}=cameras[c.dataset.side];
   const size=Math.min(1800,Math.round(c.clientWidth*Math.min(2,devicePixelRatio)));
   if(!size)return;
   if(surface.width!==size)surface.width=surface.height=size;
   if(c.width!==size)c.width=c.height=size;
   g.uniform4fv(loc.bounds,[...tree.center,tree.radius]);g.uniform2fv(loc.heights,tree.leaves);
   g.uniform1f(loc.floorZ,tree.floor);g.uniform2fv(loc.pan,pan);g.uniform1f(loc.scale,.92*scale);
   g.uniformMatrix3fv(loc.camera,false,basis(yaw,pitch));g.uniform1f(loc.amount,amount);
   flag('night',night);
   for(const pass of amount?['sky','sun','color']:['sun','color']){
     const depthOnly=pass!=='color';
     g.uniformMatrix3fv(loc.sun,false,pass==='sky'?basis(0,Math.PI/2):basis(night?-.74:1.05,night?.57:.89));
     bind(4,depthOnly||!amount?dummy:skyMap);
     flag('depthOnly',depthOnly);bind(3,depthOnly?dummy:map);g.bindFramebuffer(F,depthOnly?fb:null);
     if(depthOnly)g.framebufferTexture2D(F,g.DEPTH_ATTACHMENT,T,pass==='sky'?skyMap:map,0);
     const dim=depthOnly?1024:size;g.viewport(0,0,dim,dim);
     g.clearColor(...(night?[.216,.268,.357]:[.855,.883,.862]),1);
     g.clear(g.DEPTH_BUFFER_BIT|(depthOnly?0:g.COLOR_BUFFER_BIT));
     flag('ground',false);
     for(const {part,m,tex} of parts){
       tex.forEach((t,i)=>bind(i,t));flag('leaf',part.leaf);flag('snow',m.snow);
       if(!depthOnly){
         vec('tint',m.tint);flag('colored',!!m.tex&&!colors);flag('world',m.world&&!colors);
         vec('base',colors?linear(colors[0]):m.main);
         vec('top',colors?linear(colors[1]):(m.grad||m.curve?m.top:m.main));
       }
       part.draw();
     }
     if(!depthOnly&&pitch>0){flag('ground',true);flag('leaf',false);plane()}
   }
   c.getContext('2d').drawImage(surface,0,0);c.dataset.ready='1';
 }
 const dirty=new Set();
 function update(side){
   if(cameras[side])dirty.add(side);else{dirty.add('A');dirty.add('B')}
   if(frame)return;
   frame=requestAnimationFrame(()=>{
     frame=0;
     for(const c of document.querySelectorAll('canvas[data-tree]')){
       if(!dirty.has(c.dataset.side))continue;
       const v=views.get(c);if(v?.parts)render(c,v);
     }
     dirty.clear();
   });
 }
 function configure(c,name,pair,colors,night,amount=0){
   const v={colors,night,amount};views.set(c,v);c.dataset.tree=name;delete c.dataset.ready;
   model(name).then(async tree=>{
     v.tree=tree;
     v.parts=await Promise.all(tree.parts.map(async part=>{
       const m=TreeAssets.styles[part.material];
       return {part,m,tex:await Promise.all([...(part.leaf?pair:[null,null]),m.tex].map(texture))};
     }));
     update(c.dataset.side);
   }).catch(err=>{if(views.get(c)===v){const msg=document.createElement('p');msg.className='studioError';msg.textContent=err.message+' · Essaie les captures Unreal.';c.replaceWith(msg)}});
 }
 function controls(c,side){
   c.dataset.side=side;
   const camera=cameras[side],reset=()=>home(side);
   function zoom(f){camera.scale=Math.max(.45,Math.min(14,camera.scale*f));update(side)}
   function orbit(x,y){camera.yaw+=x;camera.pitch=Math.max(-1.54,Math.min(1.54,camera.pitch+y));update(side)}
   const points=new Map(),distance=()=>{const [a,b]=points.values();return Math.hypot(a[0]-b[0],a[1]-b[1])};
   c.tabIndex=0;
   c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);points.set(e.pointerId,[e.clientX,e.clientY])};
   c.onlostpointercapture=e=>points.delete(e.pointerId);
   c.onpointermove=e=>{
     if(!points.has(e.pointerId))return;
     const d=points.size===2?distance():0,[x,y]=points.get(e.pointerId);
     points.set(e.pointerId,[e.clientX,e.clientY]);
     const dx=(e.clientX-x)/c.clientWidth,dy=(e.clientY-y)/c.clientWidth;
     if(d)zoom(distance()/d);
     else if(e.shiftKey){camera.pan[0]+=2*dx;camera.pan[1]-=2*dy;update(side)}
     // La face visible suit le pointeur. Une inclinaison positive la déplace vers le bas.
     else orbit(5*dx,3*dy);
   };
   c.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?1.12:1/1.12)},{passive:false});
   c.ondblclick=reset;
   c.onkeydown=e=>{
     const f={ArrowLeft:()=>orbit(-.12,0),ArrowRight:()=>orbit(.12,0),ArrowUp:()=>orbit(0,-.1),ArrowDown:()=>orbit(0,.1),'+':()=>zoom(1.15),'-':()=>zoom(1/1.15),Home:reset}[e.key];
     if(f){e.preventDefault();e.stopPropagation();f()}
   };
 }
 window.addEventListener('resize',update);
 surface.addEventListener('webglcontextlost',()=>{window.Forest.available=false;setMode('photo')});
 home();return {available:true,register,configure,controls,home};
})();

'use strict';
const catalogue=JSON.parse((await offline.blobText('Feuillages.html')).match(/(?:^|\n)const catalogue=([^\r\n]+);\r?\nconst \$=/)[1]);
const $=id=>document.getElementById(id);
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n};
const trees=(catalogue?.trees||[]).filter(t=>t.path.startsWith('/Game/SoStylized/Environment/Trees/'));
const variants=catalogue?.variants||{}, original='Original';
const options=t=>t.materials.length?[original,...Object.keys(variants)]:[original];
const label=k=>k===original?'D’origine':k.replaceAll('_',' ');
const lightName=l=>l==='jour'?'Jour':'Nuit';
const url=(t,l,k)=>'vues/'+encodeURIComponent(t.name)+'/'+l+'-'+encodeURIComponent(k)+'.webp';
const normalize=s=>s.normalize('NFD').toLowerCase().replace(/[^a-z0-9]/g,'');
let light='jour',target='B',kind='trees',mode='3d';
const queries={trees:'',leaves:''},state={},panels={};
function picture(src,lazy=false){
  const img=el('img');img.alt='';img.decoding='async';if(lazy)img.loading='lazy';
  img.onerror=()=>img.replaceWith(el('span','Aperçu indisponible','missing'));
  offline.assign(img,decodeURIComponent(src));return img;
}
function pressed(group,value){
  for(const b of $(group).children)b.setAttribute('aria-pressed',b.dataset.value===value);
}
function group(id,change){
  $(id).onclick=e=>{const b=e.target.closest('button');if(b)change(b.dataset.value)};
}
function zoom(t,l,k){
  $('caption').textContent=[t.name,label(k),lightName(l)].join(' · ');
  $('large').replaceChildren(picture(url(t,l,k)));
  $('large').classList.remove('big');$('magnify').setAttribute('aria-pressed','false');
  $('zoom').showModal();$('large').scrollTo(0,0);
}
$('magnify').onclick=()=>{
  const box=$('large'),big=box.classList.toggle('big');
  $('magnify').setAttribute('aria-pressed',big);
  box.scrollTo((box.scrollWidth-box.clientWidth)/2,(box.scrollHeight-box.clientHeight)/2);
};
$('close').onclick=()=>$('zoom').close();
$('zoom').onclick=e=>{if(e.target===$('zoom')&&!$('zoom').matches(':hover'))$('zoom').close()};
function build(side){
  const panel=el('article');panel.dataset.side=side;panel.setAttribute('aria-label','Vue '+side);
  panel.innerHTML='<div class="row top"><span class="badge">'+side+'</span><small></small><a class="jump" href="#library">Choisir en images</a></div>';
  panel.querySelector('a').onclick=()=>{target=side;library()};
  const controls={};
  for(const [key,title] of [['trees','Arbre'],['leaves','Feuillage']]){
    const pair=el('div',null,'pair'),lab=el('label',title),sel=el('select');
    sel.id=lab.htmlFor=key+side;sel.setAttribute('aria-label',title+' '+side);
    pair.append(lab,sel);sel.onchange=()=>choose(side,key,sel.value);
    const arrows=[-1,1].map(step=>{
      const b=el('button',step<0?'‹':'›');
      b.title=title+(step<0?' précédent':' suivant')+' · '+side;b.setAttribute('aria-label',b.title);
      b.onclick=()=>choose(side,key,sel.options[(sel.selectedIndex+step+sel.length)%sel.length].value);
      pair.append(b);return b;
    });
    controls[key]={sel,arrows};panel.append(pair);
  }
  trees.forEach((t,i)=>controls.trees.sel.add(new Option(t.name,i)));
  const views=el('div',null,'views'),info=el('div'),path=el('details');
  path.append(el('summary','Chemin Unreal'),el('code'));
  const tint=el('div',null,'tints');
  panel.append(views,tint,info,path);$('panels').append(panel);
  panels[side]={controls,views,tint,info,path,meta:panel.querySelector('small')};
  buildTints(side);
}
function draw(side){
  const {index,key}=state[side],t=trees[index],p=panels[side];
  p.meta.textContent=t.path.split('/').at(-2)+' · '+t.height.toLocaleString('fr-FR')+' m';
  const {trees:a,leaves:b}=p.controls;a.sel.value=index;
  b.sel.replaceChildren(...options(t).map(k=>new Option(label(k),k)));b.sel.value=key;
  for(const c of [a,b])for(const arrow of c.arrows)arrow.disabled=c.sel.length<2;
  b.sel.disabled=b.sel.length<2;
  p.views.replaceChildren();
  for(const l of light==='duo'?['jour','nuit']:[light]){
    if(mode==='3d'){p.views.append(stage(side,l));continue}
    const btn=el('button',null,'view');
    btn.title='Agrandir · '+[side,t.name,label(key),lightName(l)].join(' · ');
    btn.setAttribute('aria-label',btn.title);btn.onclick=()=>zoom(t,l,key);
    btn.append(picture(url(t,l,key)),el('span',lightName(l),'tag'),el('span','⤢','expand'));p.views.append(btn);
  }
  p.path.lastElementChild.textContent=t.path;
  syncTints(side);references(side);
}
function references(side){
  const {index,key,colors}=state[side],t=trees[index],p=panels[side];
  p.info.replaceChildren();
  if(!t.materials.length)p.info.append(el('p','Aucun matériau M_Leaves au LOD 0. Seule la version d’origine est disponible.','hint'));
  for(const [mat,leaf,ss,slot] of t.materials){
    const textures=key===original?[leaf,ss]:variants[key],dl=el('dl');
    const custom=mode==='3d'&&colors;
    const actual=custom&&!meta(mat).tintable?'MI_RedMapleLeaves':mat;
    const pairs=[['Matériau · emplacement '+slot,actual],['LeafTexture',textures[0]],['Subsurface Texture',textures[1]]];
    if(custom) pairs.push(['Main Color · Hex sRGB',colors[0]],['Gradient Color · Hex sRGB',colors[1]]);
    if(mode==='3d'&&state[side].snow)pairs.push(['Dépôt simulé dans la galerie uniquement',state[side].snow+' % · À recréer séparément dans Unreal']);
    for(const [name,value] of pairs)
      dl.append(el('dt',name),el('dd',value));
    p.info.append(dl);
  }
}
function choose(side,type,value){
  const s=state[side];
  if(type==='trees'){
    s.index=Number(value);
    s.key=original;
    s.colors=null;
    s.snow=0;
  }else s.key=value;
  target=side;draw(side);library();announce();
}
function announce(){
  const s=state[target];$('status').textContent='Vue '+target+' · '+trees[s.index].name+' · '+label(s.key);
}
function library(){
  pressed('target',target);pressed('kind',kind);pressed('lights',light);
  const s=state[target],tree=trees[s.index],isTree=kind==='trees',grid=$('grid');
  const search=$('search');search.placeholder=isTree?'Nom, dossier, matériau…':'Feuillage ou texture…';
  if(search.value!==queries[kind])search.value=queries[kind];
  const q=normalize(search.value),l=light==='nuit'?'nuit':'jour';
  // Les arbres montrent leur rendu d’origine. Les variantes montrent l’arbre du côté choisi.
  const entries=isTree?trees.map((t,i)=>[i,t,original,t.name.replace(/^SM_/,'').replace(/([a-z])([A-Z0-9])/g,'$1 $2'),t.path+t.materials]):
    options(tree).map(k=>[k,tree,k,label(k),label(k)+k+(k===original?tree.materials:variants[k])]);
  const winter=isTree&&$('winter').getAttribute('aria-pressed')==='true';
  $('winter').hidden=!isTree;
  const results=entries.filter(e=>(!winter||/Snow/.test(e[1].name))&&normalize(e[4]+(isTree&&/Snow/.test(e[1].name)?' neige hiver enneigé':'')).includes(q));
  if(winter)results.sort((a,b)=>winterRank(a[1])-winterRank(b[1]));
  const selected=isTree?s.index:s.key;
  const signature=JSON.stringify([kind,q,l,isTree?null:s.index,winter]);
  if(grid.dataset.signature!==signature){
    grid.dataset.signature=signature;grid.replaceChildren();
    for(const [value,t,k,title] of results){
      const b=el('button',null,'tile');b.dataset.value=value;
      b.title=isTree?t.path:label(k)+' · '+tree.name;
      b.append(picture(url(t,l,k),true),el('span',title));
      b.onclick=()=>choose(target,isTree?'trees':'leaves',value);grid.append(b);
    }
    grid.scrollTop=0;
  }
  for(const b of grid.children)b.setAttribute('aria-pressed',b.dataset.value===String(selected));
  $('count').textContent=results.length?results.length+' / '+entries.length+' · '+(isTree?'Rendus d’origine':tree.name)+' · '+lightName(l):'Aucun résultat. Essaie un autre nom.';
}
function setLight(value){light=value;draw('A');draw('B');library()}
const meta=name=>window.TreeAssets?.styles[name]||{};
const hex=v=>'#'+v.map(x=>Math.round(255*Math.max(0,Math.min(1,x<=.0031308?12.92*x:1.055*x**(1/2.4)-.055))).toString(16).padStart(2,'0')).join('');
const pine=meta('MI_PineLeaves_Snow');
const palettes={Printemps:['#2b7544','#c0de5c'],Automne:['#8c0049','#e4dc24'],Cuivre:['#722b1d','#f79b38'],Lilas:['#462772','#ec9eef']};
if(pine.main&&pine.top)palettes.Hiver=[hex(pine.main),hex(pine.top)];
const winterRank=t=>t.name.startsWith('SM_PineSnowCover')?0:t.materials.length?1:2;
$('winter').onclick=()=>{
  const enabled=$('winter').getAttribute('aria-pressed')!=='true';
  $('winter').setAttribute('aria-pressed',String(enabled));queries.trees='';library();
};
const valid=x=>typeof x==='string'&&/^#[0-9a-f]{6}$/i.test(x);
const button=(text,action)=>{const b=el('button',text);b.onclick=action;return b};
function configure(c,side,l){
  const s=state[side],t=trees[s.index],pair=s.key===original?t.materials[0]?.slice(1,3):variants[s.key];
  c.dataset.light=l;c.setAttribute('aria-label',t.name+' · '+lightName(l)+' · Flèches pour tourner, + et − pour zoomer');
  Forest.configure(c,t.name,pair,s.colors,l==='nuit',(s.snow||0)/100);
}
function stage(side,l){
  const box=el('div',null,'stage3'),canvas=()=>{const c=el('canvas');Forest.controls(c,side);configure(c,side,l);return c};
  const expand=button('⤢',()=>{
    const s=state[side];
    $('caption').textContent=[trees[s.index].name,label(s.key),lightName(l)].join(' · ');
    $('magnify').hidden=true;$('large').classList.remove('big');$('large').replaceChildren(canvas());$('zoom').showModal();
  });
  expand.title='Agrandir la vue '+side;expand.className='expand';expand.setAttribute('aria-label',expand.title);
  box.append(canvas(),el('span',lightName(l),'tag'),expand);return box;
}
$('zoom').onclose=()=>{$('large').replaceChildren();$('magnify').hidden=false};
function setMode(value){
  const ok=!!window.Forest?.available;
  mode=ok?value:'photo';pressed('mode',mode);$('mode').firstElementChild.disabled=!ok;
  $('home').hidden=mode!=='3d';
  $('instructions').textContent=mode==='3d'?'Chaque vue est indépendante. Glisse pour tourner, utilise la molette pour zoomer ou Maj + glisser pour déplacer. Double-clique pour recadrer cet arbre. Couleurs et lumière approximatives.':
    (ok?'Les captures montrent la forme choisie avec les couleurs du pack. Reviens en 3D pour retrouver tes teintes.':'La 3D nécessite WebGL 2 et le dossier atelier3d. Les captures Unreal restent disponibles.');
  draw('A');draw('B');library();announce();
}
group('mode',setMode);$('home').onclick=()=>Forest.home();
function changeColors(side,colors,editing){
  state[side].colors=colors;target=side;
  for(const c of panels[side].views.querySelectorAll('canvas'))configure(c,side,c.dataset.light);
  syncTints(side,editing);references(side);library();announce();
}
const storeKey='fallen.arbres.variantes.v1';
function parseRecipe(r){
  const index=trees.findIndex(t=>t.name===r?.tree);
  if(index<0||!options(trees[index]).includes(r.key)||typeof r.name!=='string'||!r.name.trim()||
    (r.colors!=null&&(!trees[index].materials.length||!Array.isArray(r.colors)||r.colors.length!==2||!r.colors.every(valid))))throw Error('Variante incompatible');
  const snow=r.snow??0;
  if(!Number.isInteger(snow)||snow<0||snow>100||(snow&&!trees[index].materials.length))throw Error('Dépôt incompatible');
  return {name:r.name.slice(0,80),tree:r.tree,key:r.key,colors:r.colors?.slice()||null,snow};
}
let saved=[];
try{saved=JSON.parse(offline.storage.getItem(storeKey)||'[]').map(parseRecipe)}catch{}
function persist(side,msg){
  try{offline.storage.setItem(storeKey,JSON.stringify(saved))}
  catch{msg+=' · Stockage du navigateur indisponible. Exporte tes variantes avant de fermer.'}
  for(const p of Object.values(panels)){
    p.list.replaceChildren(...saved.map((r,i)=>new Option(r.name+' · '+r.tree,i)));
    p.list.value=String(saved.length-1);p.load.disabled=p.remove.disabled=p.export.disabled=!saved.length;
  }
  panels[side].notice.textContent=msg;
}
function buildTints(side){
  const p=panels[side],box=p.tint,editor=el('div'),sw=el('div',null,'swatches'),choices=el('div',null,'palettes');
  p.editor=editor;p.note=el('p',null,'hint');
  p.fields=['Couleur principale','Dégradé'].map((title,i)=>{
    const lab=el('label',title),row=el('div',null,'row'),color=el('input'),code=el('input');
    color.type='color';color.setAttribute('aria-label',title+' '+side);code.className='hex';code.maxLength=7;
    code.setAttribute('aria-label',title+' en hexadécimal sRGB '+side);
    const edit=(v,field)=>{const pair=p.fields.map(f=>f.color.value);pair[i]=v;changeColors(side,pair,field)};
    color.oninput=()=>edit(color.value,color);
    code.oninput=()=>{const v='#'+code.value.replace(/^#/,'');if(valid(v))edit(v,code)};
    code.onblur=()=>{code.value=color.value};
    const wrap=el('div');lab.htmlFor=color.id='color'+side+i;row.append(color,code);wrap.append(lab,row);sw.append(wrap);
    return {color,code};
  });
  p.presets=[];
  for(const [name,pair] of Object.entries(palettes)){
    const b=button(name,()=>{
      const s=state[side];s.snow=name==='Hiver'&&winterRank(trees[s.index])!==0?50:0;
      changeColors(side,pair.slice());
    }),dot=el('i');
    if(name==='Hiver')b.title='Dégradé des pins enneigés du pack · MI_PineLeaves_Snow';
    dot.style.background='linear-gradient(135deg,'+pair.join(',')+')';b.prepend(dot);choices.append(b);p.presets.push([b,pair]);
  }
  choices.append(button('Couleurs du pack',()=>{state[side].snow=0;changeColors(side,null)}),button('Feuillage d’origine',()=>{
    state[side].key=original;state[side].colors=null;state[side].snow=0;target=side;draw(side);library();announce();
  }));
  const snowBox=el('div',null,'row'),lab=el('label','❄ Neige ajoutée'),slider=el('input');
  slider.type='range';slider.min=0;slider.max=100;slider.step=1;slider.style.cssText='flex:1;min-width:80px;accent-color:#376883;padding:0';
  lab.htmlFor=slider.id='snow'+side;p.snow=slider;p.amount=el('output');p.amount.htmlFor=slider.id;
  slider.oninput=()=>{state[side].snow=Number(slider.value);changeColors(side,state[side].colors)};
  snowBox.append(lab,slider,p.amount);
  editor.append(sw,choices,snowBox,el('small','Le dépôt ajouté est simulé dans la galerie. À 0 %, seule la neige du modèle reste visible.'),p.note);
  const name=el('input');name.placeholder='Nom de ma variante';name.maxLength=80;name.setAttribute('aria-label',name.placeholder+' '+side);
  const save=button('Enregistrer',()=>{
    const s=state[side],tree=trees[s.index].name;
    saved.push(parseRecipe({name:name.value.trim()||'Essai '+(saved.length+1),tree,key:s.key,colors:s.colors,snow:s.snow}));
    persist(side,'Variante ajoutée. Tu peux la charger en A ou en B.');name.value='';
  });
  save.className='primary';
  p.list=el('select',null,'recipeList');p.list.setAttribute('aria-label','Mes variantes · '+side);
  p.load=button('Charger en '+side,()=>{
    const r=saved[p.list.selectedIndex];if(!r)return;
    state[side]={index:trees.findIndex(t=>t.name===r.tree),key:r.key,colors:r.colors?.slice()||null,snow:r.snow};
    target=side;draw(side);library();announce();p.notice.textContent=r.name+' chargée en '+side;
  });
  p.remove=button('Supprimer',async()=>{
    const i=p.list.selectedIndex;if(i>=0&&await offline.ask('Supprimer « '+saved[i].name+' » de mes variantes ?')){saved.splice(i,1);persist(side,'Variante supprimée.')}
  });
  p.export=button('Exporter en JSON',()=>{
    const a=el('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(saved,null,2)],{type:'application/json'}));
    a.download='Mes-arbres.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  });
  const file=el('input');file.type='file';file.accept='.json';file.hidden=true;
  file.onchange=async()=>{
    try{const rows=JSON.parse(await file.files[0].text()).map(parseRecipe);saved=saved.concat(rows);persist(side,rows.length+' variante(s) ajoutée(s).')}
    catch{p.notice.textContent='Ce fichier ne contient pas de variantes compatibles.'}
    file.value='';
  };
  const row=(...items)=>{const r=el('div',null,'recipes');r.append(...items);return r};
  const copy=button('Copier les réglages',async()=>{
    const t=trees[state[side].index],text=[t.path,label(state[side].key),...Array.from(p.info.querySelectorAll('dt'),n=>n.textContent+' = '+n.nextElementSibling.textContent)].join('\n');
    try{await navigator.clipboard.writeText(text);p.notice.textContent='Références copiées pour Unreal.'}
    catch{offline.copyHelp(text)}
  });
  const files=el('details');files.append(el('summary','Sauvegarde et import'),el('p','Les variantes restent dans ce navigateur. Exporte la liste pour la conserver si tu changes de navigateur ou de dossier. L’import ajoute les variantes à la liste.','hint'),row(p.export,button('Importer un JSON',()=>file.click()),file,p.remove));
  p.notice=el('p',null,'hint');p.notice.setAttribute('role','status');
  box.append(editor,row(name,save),row(p.list,p.load),row(copy),files,p.notice);
  p.list.replaceChildren(...saved.map((r,i)=>new Option(r.name+' · '+r.tree,i)));
  p.load.disabled=p.remove.disabled=p.export.disabled=!saved.length;
}
function syncTints(side,editing){
  const p=panels[side],s=state[side],mat=trees[s.index].materials[0]?.[0];
  p.tint.hidden=mode!=='3d';p.editor.hidden=!mat;
  if(p.tint.hidden||!mat)return;
  const m=meta(mat),pair=s.colors||[hex(m.main),hex(m.top)];
  p.snow.value=s.snow||0;p.amount.value=p.snow.value+' %';
  p.fields.forEach(({color,code},i)=>{if(color!==editing)color.value=pair[i];if(code!==editing)code.value=pair[i]});
  for(const [b,colors] of p.presets)b.setAttribute('aria-pressed',!!s.colors&&colors.join()===pair.join().toLowerCase());
  p.note.textContent=s.colors?(m.tintable?'Teintes personnalisées.':'Pour reproduire ces teintes dans Unreal, utilise MI_RedMapleLeaves avec les textures indiquées ci-dessous.'):
    (m.tintable?'Couleurs du pack. Clique sur une pastille pour les modifier.':'Aspect du pack simulé. Les pastilles donnent les valeurs de départ pour une personnalisation à deux couleurs.');
}

if(trees.length){
  state.A={index:0,key:original};
  state.B={index:0,key:original};
  $('total').textContent=trees.length+' arbre'+(trees.length>1?'s':'')+' · '+Object.keys(variants).length+' variantes de feuillage';
  build('A');build('B');setMode(window.Forest?.available?'3d':'photo');
  group('lights',setLight);
  group('target',side=>{target=side;library()});
  group('kind',value=>{kind=value;library()});
  $('search').oninput=e=>{queries[kind]=e.target.value;library()};
  $('copy').onclick=()=>{state.B=structuredClone(state.A);target='B';draw('B');library();announce()};
  document.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight'].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey||
       $('zoom').open||e.target.closest('input,select,summary'))return;
    const tiles=Array.from($('grid').children);
    if(!tiles.length)return;
    e.preventDefault();
    const i=tiles.findIndex(b=>b.getAttribute('aria-pressed')==='true'),step=e.key==='ArrowRight'?1:-1;
    const next=tiles[i<0?(step>0?0:tiles.length-1):(i+step+tiles.length)%tiles.length];
    next.click();
    if(e.target.closest('.tile'))next.focus();
    const grid=$('grid'),box=grid.getBoundingClientRect(),tile=next.getBoundingClientRect();
    if(tile.top<box.top)grid.scrollTop+=tile.top-box.top-4;
    else if(tile.bottom>box.bottom)grid.scrollTop+=tile.bottom-box.bottom+4;
  });
  window.addEventListener('pageshow',e=>{if(e.persisted)setLight('jour')});
}else document.querySelector('main').replaceChildren(el('p','Aucun arbre SoStylized dans ce catalogue.'));

});
