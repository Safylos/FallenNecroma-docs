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
const data=offline.split(await offline.blobText('catalogue.js'),'const data=');
// Scripts locaux chargés à la demande. Les images en URL de données gardent
// les canevas lisibles dans Chrome même lorsque la page est ouverte en file://.
const pending=new Map(),cache=new Map();
function receive(id,value){pending.get(id)?.(value)}
function cached(key,load,limit=16){
 if(cache.has(key)){const v=cache.get(key);cache.delete(key);cache.set(key,v);return v}
 const v=load().catch(e=>{cache.delete(key);throw e});
 cache.set(key,v);
 const keys=[...cache.keys()].filter(k=>k[0]===key[0]);
 if(keys.length>limit)cache.delete(keys[0]);
 return v
}
const local=offline.dec;
function picture(id){
 if(!id)return null;
 return cached('i'+id,async()=>{const im=new Image();im.src=await local('images',id);await im.decode();return im},24)
}
async function geometry(id){
 const raw=Uint8Array.from(atob(await local('objets',id)),c=>c.charCodeAt(0));
 const bytes=new Uint8Array(await new Response(new Blob([raw]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
 const nl=bytes.indexOf(10),head=JSON.parse(new TextDecoder().decode(bytes.subarray(0,nl)));
 const buf=bytes.slice(nl+1).buffer;let off=0;
 return head.map(([slot,,nv,ni])=>{
  const v=new Float32Array(buf,off,nv*8);off+=nv*32;
  const i=new Uint32Array(buf,off,ni);off+=ni*4;
  return {slot,v,i}
 })
}
function terrain(){
 const v=[],i=[],n=56;
 for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
  const a=2*x/n-1,b=2*y/n-1,h=(x,y)=>.09*Math.sin(3*x+y)*Math.cos(2*y)+.04*Math.sin(6*y-x);
  const z=h(a,b),j=y*(n+1)+x;
  v.push(a,b,z,(z-h(a+.001,b))*1000,(z-h(a,b+.001))*1000,1,x/n,y/n);
  if(x*y)i.push(j-n-2,j-n-1,j,j-n-2,j,j-1)
 }
 return [{slot:0,v:new Float32Array(v),i:new Uint32Array(i)}]
}
const rgb=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)/255);
const glCanvas=document.createElement('canvas'),gl=glCanvas.getContext('webgl2',{antialias:true,alpha:false,preserveDrawingBuffer:true});
const modes=['solid','gradient','alpha','stone','water','fall','rainbow','cloud','terrain','ground','bands'];
function engine(g){
 const program=g.createProgram();
 const vs=`#version 300 es
 layout(location=0) in vec3 xyz;layout(location=1) in vec3 normal;layout(location=2) in vec2 uv;
 uniform vec4 bounds,view;uniform vec2 pan,aspect;uniform mat3 camera;
 uniform bool depth;uniform float clock;uniform int mode;
 out vec3 n,p,light;out vec2 st;
 void main(){
  p=(xyz-bounds.xyz)/bounds.w;
  if(mode==9)p=vec3(xyz.xy,view.y-.009);
  if(mode==4)p.z+=.012*sin(13.*p.x+clock)*cos(11.*p.y-clock);
  n=normal;st=uv;
  light=vec3(dot(p,vec3(-.8,.6,0)),dot(p,vec3(.48,.64,.6)),dot(p,vec3(.36,.48,-.8)))*.46+.5;
  vec3 q=camera*p;
  gl_Position=depth?vec4(light*2.-1.,1.):vec4((q.xy*view.x+pan)*aspect,q.z*.42,1.);
 }`;
 const fs=`#version 300 es
 precision highp float;precision highp int;precision highp sampler2DShadow;
 in vec3 n,p,light;in vec2 st;
 uniform vec3 mainColor,accent,coatColor;uniform vec4 view;
 uniform float clock,cover,tiling,waterDepth;uniform vec3 shallow;uniform bool depth,night,masked,river,retro;
 uniform int mode;uniform sampler2D tex,mask;uniform sampler2DShadow shadows;
 out vec4 frag;
 float cellEdge(vec2 uv){
  vec2 cell=floor(uv),f=fract(uv);
  float first=9.,second=9.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){
   vec2 off=vec2(x,y),id=cell+off;
   vec2 phase=vec2(dot(id,vec2(17.1,43.9)),dot(id,vec2(61.7,23.1)));
   float d=length(off+.5+.36*sin(phase+clock*.37)-f);
   second=min(second,max(first,d));first=min(first,d);
  }
  return second-first;
 }
 void main(){
  vec3 N=normalize(n);vec4 t=texture(tex,st);
  if(masked&&texture(mask,st).r<.33)discard;
  if((mode==2||mode==7)&&t.a<.32)discard;
  if(depth){frag=vec4(1.);return;}
  float h=clamp((p.z-view.y)/max(.001,view.z),0.,1.);
  vec3 col=t.rgb*mainColor;
  if(mode==1)col=t.rgb*mix(mainColor,accent,smoothstep(.12,.89,h));
  if(mode==3||mode==10){
   vec3 w=pow(abs(N),vec3(4.));w/=max(.001,w.x+w.y+w.z);
   vec3 q=p*1.75;
   col=mainColor*(texture(tex,q.yz).rgb*w.x+texture(tex,q.xz).rgb*w.y+texture(tex,q.xy).rgb*w.z);
   if(mode==10)col=mix(col,vec3(.89,.57,.39)*mainColor,.53);
  }
  if(mode==8)col=texture(tex,st*tiling).rgb*mainColor;
  if(mode==7)col=mainColor*(.7+.3*t.a);
  if(mode==6)col=mainColor*(.58+.42*cos(6.283*(st.x+vec3(0.,.67,.33))));
  if(mode==4||mode==5){
   vec2 q=mode==4?p.xy:vec2(st.x,st.y);
   if(river)q=vec2(q.y*2.,q.x*.45-clock*.12);
   if(mode==5)q=vec2(q.x*2.,q.y*.32-clock*.15);
   float x=q.x*17.+2.*sin(q.y*12.+clock*.6)+sin(q.x*11.+q.y*5.);
   float y=q.y*53.+clock+2.*sin(x*.26+clock*.44)+sin(q.x*7.-q.y*9.);
   float wave=.5+.22*sin(y+cos(x))+.16*cos(x*.67+y*.31+clock)+.12*sin(x*1.6-y*.61);
   float foam=smoothstep(.76,.81,wave);
   col=mix(mainColor,accent,.05+.21*wave+.69*foam);
   if(mode==4){
    // Fond fictif et reflets animés pour comparer les teintes en eau peu profonde.
    float bed=.5+.25*sin(q.x*4.+q.y*2.)+.25*cos(q.y*5.-q.x*1.7);
    float deep=smoothstep(.0,1.,waterDepth+(bed-.5)*.55);
    vec2 uv=q*11.+.32*vec2(sin(y*.29+clock*.3),cos(x*.41-clock*.4));
    float ridge=sin(uv.x+sin(uv.y+clock*.44))+cos(uv.y*1.31+sin(uv.x-clock*.28));
    float caustic=exp(-14.*abs(ridge))*(1.-deep)*smoothstep(.32,.85,wave);
    vec3 water=mix(shallow,mainColor,deep)*(.83+.19*wave+.08*bed);
    col=mix(water,accent,clamp(.03+.11*wave+.32*foam+.55*caustic,0.,1.));
    if(retro){
     float edge=cellEdge(q*5.+.06*vec2(sin(x*.41),cos(y*.21)));
     col=mix(water*vec3(.53,1.03,1.24),accent,1.-smoothstep(.035,.068,edge));
    }
   }
  }
  float grain=.05*sin(p.x*52.+cos(p.y*47.))+.04*sin(p.y*87.);
  float coat=smoothstep(1.13-cover*1.3,1.28-cover*1.3,N.z+grain);
  if(cover>0.)col=mix(col,coatColor,coat);
  float shadow=0.;
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)
   shadow+=texture(shadows,light+vec3(vec2(x,y)/1024.,-.003))/9.;
  if(mode==9){
   if(any(greaterThan(abs(light-.5),vec3(.498))))shadow=1.;
   float shade=1.-.17*exp(-4.*dot(p.xy,p.xy))-.22*(1.-shadow);
   frag=vec4((night?vec3(.065,.1,.18):vec3(.87,.895,.85))*shade,1.);return;
  }
  float sun=dot(N,vec3(-.36,-.48,.8));
  if(masked||mode==2)sun=.4+.6*abs(sun);
  float lit=max(0.,sun)*(.19+.81*shadow);
  vec3 lightColor=night?vec3(.45,.57,.8)+lit*vec3(.23,.28,.38):vec3(.72,.76,.81)+lit*vec3(.47,.42,.32);
  if(masked)lightColor*=.96+.36*h+.09*sin(31.*p.z+19.*p.x);
  frag=vec4(col*lightColor,1.);
 }`;
 for(const [type,source] of [[g.VERTEX_SHADER,vs],[g.FRAGMENT_SHADER,fs]]){
  const s=g.createShader(type);g.shaderSource(s,source);g.compileShader(s);
  if(!g.getShaderParameter(s,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(s));g.attachShader(program,s)
 }
 g.linkProgram(program);if(!g.getProgramParameter(program,g.LINK_STATUS))throw Error(g.getProgramInfoLog(program));
 g.useProgram(program);g.enable(g.DEPTH_TEST);
 const u={},loc=k=>u[k]??=g.getUniformLocation(program,k),int=(k,v)=>g.uniform1i(loc(k),+v),f=(k,v)=>g.uniform1f(loc(k),v);
 const T=g.TEXTURE_2D,F=g.FRAMEBUFFER,bind=(i,t)=>{g.activeTexture(g.TEXTURE0+i);g.bindTexture(T,t)};
 const textures=new WeakMap(),buffers=new WeakMap(),white={};
 function texture(im){
  im=im||white;if(textures.has(im))return textures.get(im);
  const t=g.createTexture();bind(0,t);
  if(im===white)g.texImage2D(T,0,g.RGBA,1,1,0,g.RGBA,g.UNSIGNED_BYTE,new Uint8Array([255,255,255,255]));
  else g.texImage2D(T,0,g.RGBA,g.RGBA,g.UNSIGNED_BYTE,im);
  g.generateMipmap(T);textures.set(im,t);return t
 }
 function vao(part){
  if(buffers.has(part))return buffers.get(part);
  const obj=g.createVertexArray();g.bindVertexArray(obj);
  for(const [type,arr] of [[g.ARRAY_BUFFER,part.v],[g.ELEMENT_ARRAY_BUFFER,part.i]]){
   g.bindBuffer(type,g.createBuffer());g.bufferData(type,arr,g.STATIC_DRAW)
  }
  for(let i=0;i<3;i++){g.enableVertexAttribArray(i);g.vertexAttribPointer(i,i===2?2:3,g.FLOAT,false,32,12*i)}
  buffers.set(part,obj);return obj
 }
 int('tex',0);int('mask',1);int('shadows',2);
 const shadow=g.createTexture(),fb=g.createFramebuffer();bind(2,shadow);
 g.texImage2D(T,0,g.DEPTH_COMPONENT24,1024,1024,0,g.DEPTH_COMPONENT,g.UNSIGNED_INT,null);
 g.texParameteri(T,g.TEXTURE_COMPARE_MODE,g.COMPARE_REF_TO_TEXTURE);g.texParameteri(T,g.TEXTURE_MIN_FILTER,g.LINEAR);
 g.bindFramebuffer(F,fb);g.framebufferTexture2D(F,g.DEPTH_ATTACHMENT,T,shadow,0);g.drawBuffers([g.NONE]);g.readBuffer(g.NONE);
 if(g.checkFramebufferStatus(F)!==g.FRAMEBUFFER_COMPLETE)throw Error('Ombres indisponibles');
 const floor={v:new Float32Array([[-4,-4],[4,-4],[4,4],[-4,4]].flatMap(([x,y])=>[x,y,0,0,0,1,0,0])),i:new Uint32Array([0,1,2,0,2,3])};
 return (canvas,r,state,parts,night,time)=>{
  const {yaw:a,pitch:b,zoom,pan}=state.cam,c=Math.cos(a),s=Math.sin(a),v=Math.cos(b),w=Math.sin(b);
  const W=canvas.width,H=canvas.height;
  if(glCanvas.width!==W||glCanvas.height!==H){glCanvas.width=W;glCanvas.height=H}
  const radius=r.radius||1.42,h=r.size?r.size[2]*100/radius:.18;
  g.uniformMatrix3fv(loc('camera'),false,[-s,c*w,c*v,c,s*w,s*v,0,v,-w]);
  g.uniform4f(loc('bounds'),...(r.center||[0,0,0]),radius);
  g.uniform4f(loc('view'),zoom*.91,-h/2,h,0);g.uniform2fv(loc('pan'),pan);
  g.uniform2f(loc('aspect'),Math.min(1,H/W),Math.min(1,W/H));
  int('night',night);int('river',r.id.includes('River'));f('clock',time);f('tiling',state.tile);
  for(const depth of [true,false]){
   g.bindFramebuffer(F,depth?fb:null);bind(2,depth?null:shadow);int('depth',depth);
   g.viewport(0,0,depth?1024:W,depth?1024:H);
   const dark=r.family==='Effets'||r.id.includes('IndividualCloud');
   g.clearColor(...(night?[.065,.1,.18]:dark?[.16,.29,.43]:[.87,.895,.85]),1);g.clear(g.COLOR_BUFFER_BIT|g.DEPTH_BUFFER_BIT);
   if(!depth&&b>.04&&!['Ciel','Effets','Eau','Cascades'].includes(r.family)){
    int('mode',9);int('masked',false);bind(0,texture(null));bind(1,texture(null));
    g.bindVertexArray(vao(floor));g.drawElements(g.TRIANGLES,6,g.UNSIGNED_INT,0)
   }
   for(const {part,style:m,im,mask} of parts){
    const t=texture(im),l=texture(mask);bind(0,t);bind(1,l);
    int('mode',modes.indexOf(m.mode));int('masked',!!mask);f('cover',m.cover/100);
    g.uniform3fv(loc('mainColor'),rgb(m.main));g.uniform3fv(loc('accent'),rgb(m.accent));
    g.uniform3fv(loc('coatColor'),rgb(m.coat||m.accent));
    f('waterDepth',(m.waterDepth??42)/100);g.uniform3fv(loc('shallow'),rgb(m.shallow||'#65bfbc'));
    int('retro',/Retro/i.test(m.material||''));
    g.bindVertexArray(vao(part));g.drawElements(g.TRIANGLES,part.i.length,g.UNSIGNED_INT,0);
    // Renforcer les traits subpixel sans changer le maillage ni ses dimensions.
    if(!depth&&/^SM_(LightningStrike|RainDrop)/.test(r.id)){
     for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
      g.uniform2f(loc('pan'),pan[0]+dx*2/W,pan[1]+dy*2/H);
      g.drawElements(g.TRIANGLES,part.i.length,g.UNSIGNED_INT,0)
     }
     g.uniform2fv(loc('pan'),pan)
    }
   }
  }
  canvas.getContext('2d').drawImage(glCanvas,0,0)
 }
}
const drawGL=gl&&engine(gl);
async function prepare(r,state){
 if(!r.model&&r.kind!=='terrain')return prepareScene(r,state);
 if(!drawGL)throw Error('WebGL 2 indisponible. Consulte la miniature ou la capture Unreal.');
 const parts=await cached('m'+(r.model||'tile'),async()=>r.model?geometry(r.model):terrain(),8);
 const ready=await Promise.all(parts.map(async part=>{
  const style=state.parts[part.slot];
  return {part,style,im:await picture(style.tex),mask:await picture(style.mask)}
 }));
 return (canvas,night,time)=>drawGL(canvas,r,state,ready,night,time)
}

// Illustrations déterministes. Les courbes et textures viennent du pack.
// Les trajectoires, la météo et les compositions sont propres à la galerie.
const weatherColors={AcidRain:'#66933e',BloodMoon:'#923c45',Overcast:'#687784',Foggy:'#a2b2bb',PlasmaStorm:'#663ead',Thunderstorm:'#324365',VolcanicAsh:'#784d49',Snow:'#7794ad',Rain:'#526e84'};
function palette(r,phase){
 const n=r.id.split('Sky_')[1]?.split('_')[0]||'Classic';
 return 'Curve_Sky_'+(data.curves['Curve_Sky_'+n+'_Day']?n:'Classic')+'_'+phase
}
function sceneDefaults(r){
 const n=r.id,weather=n.replace('DA_Weather_','').split('_')[0];
 let main=weatherColors[weather]||'#4286c0',accent='#fff2be';
 if(r.kind==='fx'){main='#284564';accent=/Electric|Lightning|Lighting/.test(n)?'#b6a0ff':/Vegetation/.test(n)?'#bada55':/Debris/.test(n)?'#c7966a':'#c6ecff'}
 if(r.kind==='underwater'){main=data.styles[r.path].main;accent=data.styles[r.path].accent}
 if(r.kind==='sprite'){main='#274978';accent='#fffdf0'}
 if(r.kind==='sky'){main=data.curves[palette(r,'Day')][10]}
 if(weather==='BloodMoon')accent='#ff6756';
 return {main,accent,cover:0,mode:'scene',tex:r.tex||'',mask:''}
}
async function prepareScene(r,state){
 const n=r.id,m=state.parts[0],sky=r.kind==='sky',weather=r.kind==='weather',sprite=r.kind==='sprite',under=r.kind==='underwater';
 let im=await picture(sprite?r.tex:sky||weather?state.cloud:'');
 if(sky||weather){
  // Les canaux RVB du nuage codent son éclairage. Garder la silhouette alpha.
  const cloud=document.createElement('canvas');cloud.width=im.width;cloud.height=im.height;
  const g=cloud.getContext('2d');g.drawImage(im,0,0);g.globalCompositeOperation='source-in';
  const gradient=g.createLinearGradient(0,0,0,cloud.height);
  gradient.addColorStop(0,'#fffdf2');gradient.addColorStop(1,'#a5b7ca');
  g.fillStyle=gradient;g.fillRect(0,0,cloud.width,cloud.height);im=cloud
 }
 return (canvas,night,time)=>{
  const ctx=canvas.getContext('2d'),cam=state.cam;
  const W=canvas.width,H=canvas.height,S=Math.min(W,H),t=time*.45;
  ctx.save();ctx.scale(S/500,S/500);ctx.translate(W/S*250,H/S*250);
  const grad=ctx.createLinearGradient(0,-240,0,200);
  const phase=state.phase==='Auto'?(night?'Night':'Day'):state.phase;
  if(sky&&!state.tint){
   data.curves[palette(r,phase)].slice(0,14).reverse().forEach((c,i)=>grad.addColorStop(i/13,c))
  }else{
   grad.addColorStop(0,under?m.accent:m.main);grad.addColorStop(1,under?m.main:sprite||r.kind==='fx'?'#101d39':'#f8dcae')
  }
  ctx.fillStyle=grad;ctx.fillRect(-2000,-2000,4000,4000);
  if(night&&(!sky||state.tint)){ctx.fillStyle='#07143399';ctx.fillRect(-2000,-2000,4000,4000)}
  ctx.translate(cam.pan[0]*250,-cam.pan[1]*250);ctx.scale(cam.zoom,cam.zoom);
  if(n.startsWith('CSB_'))ctx.translate(5*Math.sin(t*49),4*Math.cos(t*67));
  ctx.translate((cam.yaw-.45)*70,(cam.pitch-.48)*110);
  const dot=(x,y,size,col)=>{ctx.fillStyle=col;ctx.beginPath();ctx.arc(x,y,size,0,Math.PI*2);ctx.fill()};
  const line=(pts,col,width)=>{ctx.strokeStyle=col;ctx.lineWidth=width;ctx.beginPath();for(const [x,y] of pts)ctx.lineTo(x,y);ctx.stroke()};
  const rand=i=>{const x=Math.sin(43.22*i+5.17)*43758.55;return x-Math.floor(x)};
  const wrap=(v,d)=>((v%d)+d)%d;
  const cloud=(x,y,w)=>{
   const h=w*im.height/im.width;
   ctx.drawImage(im,x-w/2,y-h/2,w,h)
  };
  if(sprite){
   ctx.globalAlpha=.94;cloud(0,0,390/Math.max(1,im.height/im.width));ctx.globalAlpha=1;
  }else if(sky||weather||n.startsWith('CSB_')){
   if(night||phase==='Night')for(let i=0;i<145;i++)dot(rand(i)*900-450,rand(i+1)*340-280,rand(i+2)*1.35,'#ffffffac');
   const y=/Sunrise|Sunset/.test(phase)?52:-103;
   ctx.shadowBlur=36;ctx.shadowColor=m.accent;dot(84,y,37,m.accent);
   if(n.includes('Tatooine'))dot(155,y+33,21,'#fff1b9');
   if(n.includes('MoonPhases'))dot(97,y-5,33,'#293458');
   ctx.shadowBlur=0;
   if(im&&!n.endsWith('_Clear')){
    const count=/Overcast|Storm|Rain|Snow|Foggy/.test(n)?18:5;
    for(let i=0;i<count;i++){
     ctx.globalAlpha=night?.26:.82;
     cloud(wrap(rand(i)*940+12*t,940)-470,rand(i+8)*200-125,160+rand(i+3)*210)
    }
    ctx.globalAlpha=1
   }
   for(let j=0;j<3;j++){
    ctx.fillStyle=['#597985','#34545f','#183945'][j];ctx.beginPath();ctx.moveTo(-800,900);
    for(let i=-20;i<=20;i++)ctx.lineTo(i*40,103+j*38-rand(i+20*j)*65);
    ctx.lineTo(800,900);ctx.fill()
   }
  }
  if(under){
   for(let i=0;i<8;i++)line([[i*90-260,-280],[i*110-480,300]],'#d7faff21',24+rand(i)*25)
  }
  if(r.kind==='fx'||weather||under){
   const count=Math.round(state.density*(/Heavy/.test(n)?2:/Light$|Calm/.test(n)?.45:/Meteor/.test(n)?.15:1));
   const col=m.accent;
   if(/Lightning|Lighting|Storm|Thunder/.test(n)){
    ctx.save();if(n.includes('Distant')){ctx.translate(100,-25);ctx.scale(.38,.38)}
    const pts=[[0,-220]];
    for(let i=1;i<=11;i++)pts.push([rand(i+Math.floor(t*2))*112-56,i*36-220]);
    ctx.shadowBlur=20;ctx.shadowColor=col;line(pts,col,8);line(pts,'white',2);ctx.restore()
   }
   if(/Ripple|Shockwave|Splash/.test(n)){
    for(let i=0;i<4;i++){const q=wrap(t+i/4,1);ctx.globalAlpha=1-q;ctx.beginPath();ctx.ellipse(0,85,210*q,64*q,0,0,7);ctx.strokeStyle=col;ctx.lineWidth=3;ctx.stroke()}
    ctx.globalAlpha=1
   }
   for(let i=0;i<count;i++){
    const x=rand(i)*640-320,y=rand(i+31)*540,z=rand(i+61),a=rand(i+120)*6.283,q=wrap(t*(.7+z)+z,1);
    if(/Wind/.test(n)){const u=wrap(x+t*220,740)-370;line([[u,y-270],[u+51,y-279],[u+105,y-274]],col,1+2*z)}
    else if(/Splash|Debris/.test(n)){dot(Math.cos(a)*q*210,90-600*q*(1-q)*z,1+4*z,col)}
    else if(/Meteor/.test(n)){const u=wrap(x-t*180,640)-320,v=wrap(y+t*130,540)-270;line([[u,v],[u+78,v-56]],'#ffcc8677',3);dot(u,v,3,'#fff6db')}
    else if(/Rain/.test(n)){const u=wrap(x-t*100,640)-320,v=wrap(y+t*470,540)-270;line([[u,v],[u+7,v-23-z*30]],col,1+z)}
    else if(/Electric|Buildup/.test(n)){const d=190*(n.includes('Burst')?q:1-q);dot(d*Math.cos(a+t),d*Math.sin(a+t),1+3*z,col)}
    else if(/Vegetation/.test(n)){const u=wrap(x+t*55,640)-320,v=wrap(y+t*66,540)-270;ctx.fillStyle=col;ctx.beginPath();ctx.ellipse(u,v,8,3,a+t,0,7);ctx.fill()}
    else if(/Fog|Mist/.test(n)){dot(x,wrap(y+t*18,540)-270,26+z*45,'#e6f5ff0b')}
    else if(!weather||/Snow|Ash/.test(n)){const rise=under||/Fantasy|Ash/.test(n);dot(x+15*Math.sin(a+t),wrap(y+t*(rise?-1:1)*(42+z*65),540)-270,1+z*2.6,n.includes('Embers')&&i%3===0?'#ff9753':col)}
   }
  }
  ctx.restore()
 }
}

'use strict';
const $=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)],N=p=>p.split('/').pop();
const rows=new Map(data.rows.map(r=>[r.id,r])),sides=['A','B'],state={},draw={},serial={A:0,B:0},storage='fallen.decors.v1';
const norm=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
const aliases={'Rochers':'pierre bloc roche caillou','Falaises':'paroi roche','Autres plantes':'fougère bambou nénuphar algue végétation','Arbres et bois':'souche branche tronc bambou végétation','Eau':'océan rivière mer lac vague','Effets':'éclair pluie vent particules niagara','Ciel':'soleil lune','Terrain':'sol sable terre neige herbe glace','Météo':'orage pluie neige','Astres et nuages':'soleil lune planète'};
const index=data.rows.map(r=>[r,norm([r.family,aliases[r.family],r.path,...r.refs,...r.variants.flatMap(v=>[v.path,...Object.values(v.slots)])].join(' '))]);
const featured=['SM_BoulderClassic1','SM_CliffClassic1','SM_RockDesert_CliffA01','SM_Bush1','SM_Flower_Allium','SM_CactusPricklyPear03','LL_Grass','BP_Classic_Ocean','BP_StylizedSky_Dreamy','NS_RainAndFog'];
const rank=r=>featured.includes(r.id)?featured.indexOf(r.id):featured.length;
index.sort(([a],[b])=>rank(a)-rank(b)||a.family.localeCompare(b.family,'fr')||a.id.localeCompare(b.id,'fr',{numeric:true}));
let active='A',light='jour',playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,clock=1,last=0,saved=[],timer;
function notice(s){$('#notice').textContent=s;clearTimeout(timer);timer=setTimeout(()=>noticeClear(),4500)}
function noticeClear(){$('#notice').textContent=''}
function camera(r){return {yaw:.45,pitch:r.kind==='terrain'||r.family==='Eau'?.68:.48,zoom:1,pan:[0,0]}}
function layerStyle(k,r){
 const tint=k.replace('Desert','Desert ')+' Tint';
 return {mode:'terrain',main:r.tints?.[tint]||({SnowGrassBlue:'#88bcff',Ice:'#a7e2ff',DesertGrass:'#ffce87'})[k]||'#ffffff',accent:'#e4f3ff',cover:0,tex:'T_'+data.layers[k]+'_BC',mask:''}
}
function defaults(r,variant=''){
 const slots={...r.slots,...r.variants.find(v=>v.path===variant)?.slots};
 const parts=Object.fromEntries(Object.entries(slots).map(([k,m])=>[k,{...data.styles[m],material:m}]));
 if(!r.model)parts[0]=r.kind==='terrain'?layerStyle(r.layer,r):sceneDefaults(r);
 return {id:r.id,variant,parts,slot:Object.keys(parts)[0],cam:camera(r),layer:r.layer||'',tile:2,cloud:'T_SkyClouds01',phase:'Auto',density:90,speed:1,tint:false,photo:false}
}
function refs(s){
 const r=rows.get(s.id),lines=[r.path,s.variant,'Éclairage · '+light,'Aperçu · '+caption(r,s)];
 for(const [k,m] of Object.entries(s.parts)){
  if(m.mode==='water')lines.push('Simulation du navigateur · eau peu profonde '+(m.shallow||'#65bfbc')+' · profondeur relative '+(m.waterDepth??42)+' %');
  lines.push('Emplacement '+k,m.material,data.images[m.tex],data.images[m.mask],'Essai sRGB '+m.main+' / '+m.accent+' · dépôt '+(m.coat||m.accent)+' à '+m.cover+' %');
  const params=data.colors?.[m.material||r.path]||{};
  if(Object.keys(params).length)lines.push('Valeurs Unreal d’origine en RGBA linéaire, y compris les paramètres éventuellement inactifs',
    ...Object.entries(params).map(([name,v])=>name+' = '+v.map(x=>+x.toPrecision(7)).join(', ')));
 }
 if(r.kind==='terrain')lines.push('Couche '+s.layer+' · répétitions '+s.tile);
 if(r.kind==='sky')lines.push(...(s.phase==='Auto'?['Day','Night']:[s.phase]).map(p=>data.curvePaths[palette(r,p)]));
 if(['sky','weather'].includes(r.kind))lines.push(data.images[s.cloud]);
 lines.push('Vitesse × '+s.speed+' · densité indicative '+s.density,'Dépendances du pack',...r.refs);
 return lines.filter(Boolean).join('\n')
}
function caption(r,s){
 if(r.knotwood)return s.photo?'Capture Unreal du feuillage Fab dans l’atelier des arbres.':'Le pack utilise MI_KnotwoodLeaves. Le projet local affecte MI_RedMapleLeaves à cet emplacement.';
 if(s.photo&&r.kind==='fx')return 'Instant du système Niagara dans le studio Unreal. Le mouvement interactif reste une illustration.';
 if(s.photo&&['sky','proxy'].includes(r.kind))return 'Capture du préréglage du pack dans une scène Unreal dédiée. Les réglages du navigateur restent dans l’aperçu interactif.';
 if(s.photo)return 'Capture Unreal fixe · modèle et matériaux d’origine, sans les essais.';
 if(/^SM_(LightningStrike|RainDrop)/.test(r.id))return '3D · géométrie du pack, traits épaissis d’un pixel pour la lisibilité.';
 if(r.id==='SM_SunAndMoonPlane')return '3D · plan du pack sans matériau fixe. L’astre est ajouté pour illustrer son usage.';
 if(r.id.startsWith('CSB_'))return 'Simulation de secousse sur un paysage illustré. Le mouvement est indicatif.';
 return {mesh:'3D · géométrie du pack, matériaux et éclairage simplifiés.',proxy:'Simulation 3D · modèle représentatif du pack, sans logique Blueprint ni placement automatique.',terrain:'Simulation 3D · une couche sur relief synthétique, sans mélange Landscape.',sky:'Ciel simulé · courbe du pack, composition illustrative.',weather:'Météo simulée · couleurs et mouvement indicatifs, sans brouillard de scène.',fx:'Illustration animée · mouvement indicatif, sans exécution Niagara ni secousse de caméra.',sprite:'Texture du pack · composition sur fond teinté.',underwater:'Immersion simulée · couleurs du matériau, rayons et bulles illustratifs.'}[r.kind]
}
function option(value,label){return new Option(label,value)}
function select(parent,title,items,value,change){
 const l=document.createElement('label'),el=document.createElement('select');l.append(title,el);parent.append(l);
 for(const [v,t] of items)el.add(option(v,t));el.value=value;el.onchange=()=>change(el.value);return el
}
function input(parent,title,type,value,change,props={}){
 const l=document.createElement('label'),el=document.createElement('input'),out=document.createElement('span');
 Object.assign(el,{type,...props,value});l.append(title,el,out);parent.append(l);
 out.textContent=value;el.oninput=()=>{out.textContent=el.value;change(type==='range'?+el.value:el.value)}
}
function edit(side){
 const p=$('#'+side+' .edit'),s=state[side],r=rows.get(s.id),m=s.parts[s.slot];p.replaceChildren();
 const refresh=()=>{s.photo=false;render(side)},redraw=()=>{
  if(s.photo){s.photo=false;update(side);return}
  $('#'+side+' pre').textContent=refs(s);paint(side)
 };
 if(r.variants.length)select(p,'Peinture Unreal',[['','Modèle de base'],...r.variants.map(v=>[v.path,N(v.path)])],s.variant,v=>{
  state[side]={...defaults(r,v),cam:s.cam};render(side)
 });
 if(r.model){
  const keys=Object.keys(s.parts);
  if(keys.length>1)select(p,'Emplacement',keys.map(k=>[k,k+' · '+N(s.parts[k].material)]),s.slot,k=>{s.slot=k;edit(side)});
  const base=data.styles[r.slots[s.slot]].base;
  const opts=Object.keys(data.styles).filter(k=>data.styles[k].base===base).sort();
  select(p,'Matériau',opts.map(k=>[k,N(k)+(k===r.slots[s.slot]?' · origine':'')]),m.material,k=>{
   s.parts[s.slot]={...data.styles[k],material:k};refresh()
  })
 }
 if(r.kind==='terrain'){
  select(p,'Couche',Object.keys(data.layers).map(k=>[k,k]),s.layer,k=>{s.layer=k;s.parts[0]=layerStyle(k,r);refresh()});
  input(p,'Répétitions','range',s.tile,v=>{s.tile=v;redraw()},{min:1,max:8})
 }
 if(r.kind==='sky')select(p,'Moment',[['Auto','Selon l’éclairage'],['Sunrise','Aube'],['Day','Midi'],['Sunset','Crépuscule'],['Night','Minuit']],s.phase,v=>{s.phase=v;refresh()});
 if(r.id==='SM_SunAndMoonPlane'){
  const bodies=Object.keys(data.images).filter(k=>/^T_(Moon|Sun)\d/.test(k));
  select(p,'Astre',bodies.map(k=>[k,k]),m.tex,v=>{m.tex=v;refresh()})
 }
 if(['sky','weather'].includes(r.kind)||m.mode==='cloud'){
  const opts=Object.keys(data.images).filter(k=>k.startsWith('T_SkyClouds')).sort();
  select(p,'Nuage',opts.map(k=>[k,k]),m.mode==='cloud'?m.tex:s.cloud,v=>{if(m.mode==='cloud')m.tex=v;else s.cloud=v;refresh()})
 }
 if(m.mask){
  const masks=[...new Set(Object.values(data.styles).map(x=>x.mask).filter(Boolean))].sort();
  select(p,'Découpe des feuilles',masks.map(k=>[k,k]),m.mask,v=>{m.mask=v;refresh()})
 }
 const colors=document.createElement('div');colors.className='colors';p.append(colors);
 input(colors,r.kind==='sprite'?'Fond':r.kind==='sky'?'Ciel libre':'Teinte','color',m.main,v=>{m.main=v;s.tint=true;redraw()});
 if(['gradient','water','fall','scene'].includes(m.mode)&&r.kind!=='sprite')input(colors,({sky:'Astre',weather:'Astre et pluie',fx:'Particules',underwater:'Lumière'})[r.kind]||'Seconde teinte','color',m.accent,v=>{m.accent=v;redraw()});
 if(m.mode==='water'){
  input(colors,'Eau peu profonde','color',m.shallow||'#65bfbc',v=>{m.shallow=v;redraw()});
  input(p,'Profondeur simulée (%)','range',m.waterDepth??42,v=>{m.waterDepth=v;redraw()},{min:0,max:100});
 }else if(r.model||r.kind==='terrain'){
  input(colors,'Dépôt','color',m.coat||m.accent,v=>{m.coat=v;redraw()});
  input(p,'Dépôt sur le dessus (%)','range',m.cover,v=>{m.cover=v;redraw()},{min:0,max:100});
  const group=document.createElement('div');group.className='group';p.append(group);
  for(const [label,c] of [['Mousse','#789548'],['Sable','#efc686'],['Neige','#e4f3ff']]){
   const b=document.createElement('button');b.textContent=label;b.onclick=()=>{m.coat=c;m.cover=65;refresh()};group.append(b)
  }
 }
 if(['weather','fx','underwater'].includes(r.kind))input(p,'Densité','range',s.density,v=>{s.density=v;redraw()},{min:10,max:200});
 if(animated(s))input(p,'Vitesse','range',s.speed,v=>{s.speed=v;redraw()},{min:0,max:2,step:.1});
 const note=document.createElement('small');note.textContent='Les teintes et les effets sont des essais locaux. Enregistre avant de changer de décor.';p.append(note)
}
function animated(s){return ['weather','fx','sky','underwater'].includes(rows.get(s.id).kind)||Object.values(s.parts).some(m=>['water','fall'].includes(m.mode))}
function paint(side){
 const s=state[side];if(!draw[side]||s.photo)return;
 for(const c of all('#'+side+' canvas'))draw[side](c,c.dataset.light==='nuit',clock*s.speed)
}
function zoom(side,f){const c=state[side].cam;c.zoom=Math.max(.3,Math.min(16,c.zoom*f));paint(side)}
function home(side){state[side].cam=camera(rows.get(state[side].id));paint(side)}
function controls(c,side){
 const pts=new Map(),dist=()=>{const [a,b]=pts.values();return Math.hypot(a[0]-b[0],a[1]-b[1])};
 function move(x,y,pan){
  const s=state[side],cam=s.cam,r=rows.get(s.id);
  if(pan||(!r.model&&r.kind!=='terrain')){cam.pan[0]+=2*x;cam.pan[1]-=2*y}
  else{cam.yaw+=x*5;cam.pitch=Math.max(-1.56,Math.min(1.56,cam.pitch+y*3))}
  paint(side)
 }
 c.tabIndex=0;c.onpointerdown=e=>{c.setPointerCapture(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY])};
 c.onlostpointercapture=e=>pts.delete(e.pointerId);
 c.onpointermove=e=>{
  if(!pts.has(e.pointerId))return;
  const d=pts.size===2?dist():0,[x,y]=pts.get(e.pointerId);pts.set(e.pointerId,[e.clientX,e.clientY]);
  if(d)zoom(side,dist()/d);else move((e.clientX-x)/c.clientWidth,(e.clientY-y)/c.clientHeight,e.shiftKey)
 };
 c.addEventListener('wheel',e=>{e.preventDefault();zoom(side,e.deltaY<0?1.12:1/1.12)},{passive:false});
 c.ondblclick=()=>home(side);
 c.onkeydown=e=>{const fn={ArrowLeft:()=>move(-.025,0,e.shiftKey),ArrowRight:()=>move(.025,0,e.shiftKey),ArrowUp:()=>move(0,-.03,e.shiftKey),ArrowDown:()=>move(0,.03,e.shiftKey),Home:()=>home(side),'+':()=>zoom(side,1.12),'-':()=>zoom(side,1/1.12)}[e.key];if(fn){e.preventDefault();fn()}}
}
function lights(){return light==='deux'?['jour','nuit']:[light]}
async function update(side){
 const token=++serial[side],s=state[side],r=rows.get(s.id),p=$('#'+side),views=p.querySelector('.views');
 draw[side]=null;views.replaceChildren();p.style.setProperty('--columns',lights().length);
 const photo=p.querySelector('.photo');photo.hidden=!lights().every(l=>r.captures?.includes(l));
 if(photo.hidden)s.photo=false;
 photo.textContent=s.photo?'Retour à l’aperçu':'Capture Unreal';
 p.querySelector('.caption').textContent=caption(r,s);p.querySelector('pre').textContent=refs(s);
 for(const l of lights()){
  const box=document.createElement('div'),label=document.createElement('span');box.className='view';label.textContent=l==='jour'?'Jour':'Nuit';
  const c=document.createElement(s.photo?'img':'canvas');box.append(c,label);views.append(box);
  if(s.photo)offline.assign(c,'captures/'+r.id+'-'+l+'.webp');
  else{c.width=c.height=p.classList.contains('big')?960:640;c.dataset.light=l;c.setAttribute('aria-label',r.id+' · '+l);controls(c,side)}
 }
 if(s.photo)return;
 try{const fn=await prepare(r,s);if(serial[side]!==token)return;draw[side]=fn;paint(side)}
 catch(e){
  if(serial[side]!==token)return;
  console.error(e);p.querySelector('.caption').textContent=e.message+' Miniature de jour.';
  const im=new Image();offline.assign(im,'mini/'+r.id+'.webp');im.style.maxWidth='100%';views.replaceChildren(im)
 }
}
function render(side){
 const p=$('#'+side),s=state[side],r=rows.get(s.id);
 p.querySelector('h2').textContent=r.id;p.querySelector('.family').textContent=r.family;
 p.querySelector('.dimensions').textContent=r.size?(r.kind==='proxy'?'Support · ':'')+'X × Y × hauteur · '+r.size.map(v=>v.toLocaleString('fr-FR',{maximumFractionDigits:3})).join(' × ')+' m · '+r.tri.toLocaleString('fr-FR')+' triangles':'';
 edit(side);update(side);highlight()
}
function highlight(){
 for(const b of all('[data-target]'))b.setAttribute('aria-pressed',b.dataset.target===active);
 for(const b of all('#list button'))b.classList.toggle('selected',state[active]?.id===b.dataset.id)
}
function filter(){
 const q=norm($('#search').value).trim().split(/\s+/),family=$('#family').value;
 const photos=$('#photos').getAttribute('aria-pressed')==='true';
 const hits=index.filter(([r,k])=>(!family||family===r.family)&&q.every(w=>k.includes(w))&&(!photos||lights().every(l=>r.captures?.includes(l))));
 const exact=norm($('#search').value).trim();
 if(exact)hits.sort(([a],[b])=>Number(norm(b.id)===exact)-Number(norm(a.id)===exact));
 $('#count').textContent=hits.length+' / '+rows.size+' décors · '+data.rows.filter(r=>r.kind==='mesh').length+' modèles 3D';
 const list=$('#list');list.replaceChildren();list.scrollTop=0;
 for(const [r] of hits){
  const b=document.createElement('button'),im=new Image();im.loading='lazy';im.alt='';
  offline.assign(im,photos?'captures/'+r.id+'-'+lights()[0]+'.webp':'mini/'+r.id+'.webp');
  b.dataset.id=r.id;b.title=r.path;b.append(im,r.id.replace(/^(SM|BP|NS|NE|DA|MI|T|LL|LG)_/,''));list.append(b);
  b.onclick=()=>{
   const v=q.some(Boolean)&&r.variants.find(v=>q.every(w=>norm(v.path).includes(w)));
   state[active]=defaults(r,v?.path);state[active].photo=photos;render(active)
  }
 }
 highlight()
}
function validate(item){
 const s=item.state,r=rows.get(s.id);if(!r||typeof item.name!=='string')throw Error('Décor inconnu');
 const clean=defaults(r,s.variant);
 if(s.variant&&!r.variants.some(v=>v.path===s.variant))throw Error('Variante inconnue');
 const number=(n,min,max)=>{if(!Number.isFinite(n)||n<min||n>max)throw Error('Valeur hors limites');return n};
 const color=h=>{if(!/^#[0-9a-f]{6}$/i.test(h))throw Error('Couleur invalide');return h};
 const image=n=>Object.hasOwn(data.images,n)?n:'';
 if(r.kind==='terrain'&&Object.hasOwn(data.layers,s.layer)){clean.layer=s.layer;clean.parts[0]=layerStyle(s.layer,r)}
 for(const k of Object.keys(clean.parts)){
  const m=s.parts[k];
  if(r.model){
   if(!Object.hasOwn(data.styles,m.material)||data.styles[m.material].base!==clean.parts[k].base)throw Error('Matériau inconnu');
   clean.parts[k]={...data.styles[m.material],material:m.material}
  }
  Object.assign(clean.parts[k],{main:color(m.main),accent:color(m.accent),cover:number(m.cover,0,100),mask:image(m.mask),tex:image(m.tex)})
  if(m.coat)clean.parts[k].coat=color(m.coat)
  if(m.shallow)clean.parts[k].shallow=color(m.shallow);
  if(m.waterDepth!=null)clean.parts[k].waterDepth=number(m.waterDepth,0,100);
 }
 clean.cam={yaw:number(s.cam.yaw,-1e6,1e6),pitch:number(s.cam.pitch,-1.57,1.57),zoom:number(s.cam.zoom,.3,16),pan:[0,1].map(i=>number(s.cam.pan[i],-1e6,1e6))};
 Object.assign(clean,{slot:Object.hasOwn(clean.parts,s.slot)?s.slot:clean.slot,cloud:image(s.cloud)||clean.cloud,phase:['Day','Night','Sunrise','Sunset'].includes(s.phase)?s.phase:'Auto',tile:number(s.tile,1,8),density:number(s.density,10,200),speed:number(s.speed,0,2),tint:!!s.tint});
 return {name:item.name.slice(0,90),state:clean}
}
function menus(){
 for(const side of sides){
  const p=$('#'+side),el=p.querySelector('.saved');el.replaceChildren();
  saved.forEach((item,i)=>el.add(option(i,item.name+' · '+item.state.id)));
  if(!saved.length)el.add(option('','Aucun essai enregistré'));
  for(const b of p.querySelectorAll('.load,.del'))b.disabled=!saved.length
 }
}
function persist(){
 menus();
 try{offline.storage.setItem(storage,JSON.stringify(saved));notice('Essais enregistrés sur ce navigateur.')}
 catch{notice('Stockage indisponible. Exporte tes essais en JSON avant de fermer.')}
}
function expand(side){const p=$('#'+side);p.classList.toggle('big');p.querySelector('.expand').textContent=p.classList.contains('big')?'×':'⛶';update(side)}
function init(){
 try{saved=JSON.parse(offline.storage.getItem(storage)||'[]').map(validate)}catch{notice('Sauvegarde locale illisible ou indisponible.')}
 for(const f of [...new Set(data.rows.map(r=>r.family))].sort((a,b)=>a.localeCompare(b,'fr')))$('#family').add(option(f,f+' ('+data.rows.filter(r=>r.family===f).length+')'));
 $('#search').oninput=filter;$('#family').onchange=filter;
 $('#photos').onclick=()=>{
   const on=$('#photos').getAttribute('aria-pressed')!=='true';
   $('#photos').setAttribute('aria-pressed',String(on));
   $('#photos').textContent=on?'Revenir à tous les aperçus':'Parcourir les captures Unreal';
   filter();
 };
 for(const b of all('[data-target]'))b.onclick=()=>{active=b.dataset.target;highlight()};
 for(const b of all('[data-light]'))b.onclick=()=>{
  light=b.dataset.light;for(const x of all('[data-light]'))if(x.tagName==='BUTTON')x.setAttribute('aria-pressed',x===b);
  if($('#photos').getAttribute('aria-pressed')==='true')filter();
  sides.forEach(update)
 };
 for(const side of sides){
  const p=$('#'+side),el=k=>p.querySelector('.'+k);
  p.append($('#panel').content.cloneNode(true));el('letter').textContent=side;
  el('letter').onclick=()=>{active=side;highlight()};el('letter').title='Placer la prochaine sélection en '+side;
  el('expand').onclick=()=>expand(side);el('resetCam').onclick=()=>home(side);
  el('out').onclick=()=>zoom(side,.8);el('in').onclick=()=>zoom(side,1.25);
  el('photo').onclick=()=>{state[side].photo=!state[side].photo;update(side)};
  el('reset').onclick=()=>{const s=state[side];state[side]={...defaults(rows.get(s.id)),cam:s.cam};render(side)};
  el('refs').onclick=async()=>{
   try{await navigator.clipboard.writeText(refs(state[side]));notice('Références et réglages copiés.')}
   catch{const pre=p.querySelector('pre');pre.parentElement.open=true;getSelection().selectAllChildren(pre);notice('Utilise Ctrl + C pour copier la sélection.')}
  };
  el('saveBtn').onclick=()=>{const s=state[side];saved.unshift(validate({name:el('name').value.trim()||s.id,state:s}));persist()};
  el('load').onclick=()=>{const item=saved[+el('saved').value];state[side]=structuredClone(item.state);el('name').value=item.name;render(side)};
  el('del').onclick=async()=>{const i=+el('saved').value;if(await offline.ask('Retirer « '+saved[i].name+' » des essais enregistrés ?')){saved.splice(i,1);persist()}};
  state[side]=defaults(data.rows.find(r=>r.family===(side==='A'?'Rochers':'Falaises')&&r.kind==='mesh'));render(side)
 }
 menus();filter();
 $('#copy').onclick=()=>{state.B=structuredClone(state.A);active='B';render('B')};
 $('#home').onclick=()=>sides.forEach(home);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('article.big'))expand($('article.big').id)});
 const motion=()=>$('#motion').textContent=playing?'Pause':'Animer';
 motion();$('#motion').onclick=()=>{playing=!playing;motion()};
 $('#export').onclick=()=>{
  const url=URL.createObjectURL(new Blob([JSON.stringify({version:1,essais:saved},null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='Decors-SoStylized.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),10000)
 };
 $('#import').onchange=async e=>{
  try{const obj=JSON.parse(await e.target.files[0].text());if(obj.version!==1||!Array.isArray(obj.essais))throw Error('Format inconnu');
   saved=obj.essais.map(validate).concat(saved);persist()
  }catch(err){notice('Import annulé · '+err.message)}finally{e.target.value=''}
 };
 function frame(now){
  if(now-last>=50){
   if(playing){clock+=Math.min(.1,(now-last)/1000);for(const side of sides)if(animated(state[side]))paint(side)}
   last=now
  }
  requestAnimationFrame(frame)
 }
 requestAnimationFrame(frame)
}
if(location.hash!=='#controle')init();

});
