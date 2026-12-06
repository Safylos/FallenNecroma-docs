(function controller(){
  const openButton=document.getElementById('local3d'),status=document.getElementById('localstatus');
  if(!openButton||!status)return;
  const base=new URL('.',document.currentScript.src),elt=(tag,label)=>Object.assign(document.createElement(tag),label==null?{}:{textContent:label});
  const input=elt('input');input.type='file';input.multiple=true;input.webkitdirectory=true;input.hidden=true;openButton.after(input);
  let dlg,frame,port,sets={},savedFocus=null,online=false;
  const access=window.fnStudioAccess,web=document.getElementById('web3d'),forget=document.getElementById('forget3d');
  const simple=/^[A-Za-z0-9_ -]+$/;
  function classify(path){
    let role=path.startsWith('Decors/')?'decors':null;
    const rel=role?path.slice(7):path;
    if(rel==='catalogue.js'||/^(objets|images)\/[A-Za-z0-9_ -]+\.js$/.test(rel)||/^(mini|captures)\/[A-Za-z0-9_ -]+\.webp$/.test(rel))return ['decors',rel];
    if(!role&&(rel==='Feuillages.html'||/^atelier3d\/[A-Za-z0-9_ -]+\.js$/.test(rel)||/^vues\/[A-Za-z0-9_ -]+\/[A-Za-z0-9_ -]+\.webp$/.test(rel)))return ['arbres',rel];
  }
  function keep(path,file){
    const type=classify(path);if(!type||file.size>32*1024*1024)return;
    (sets[type[0]]??=new Map()).set(type[1],file);
  }
  async function readDirectory(handle){
    // Ne visiter que les sous-dossiers de l’atelier. Les éléments du reste du PC ne sont jamais énumérés.
    async function walk(h,dir){
      let batch=[];
      for await(const entry of h.values()){
        if(entry.kind==='file'){
          const p=dir+entry.name;
          if(classify(p))batch.push(entry.getFile().then(f=>keep(p,f)));
          if(batch.length>=32){await Promise.all(batch);batch=[]}
        }else if(['Decors/','objets/','images/','mini/','captures/','Decors/objets/','Decors/images/','Decors/mini/','Decors/captures/','vues/','atelier3d/'].includes(dir+entry.name+'/')||(dir==='vues/'&&simple.test(entry.name))){
          await walk(entry,dir+entry.name+'/');
        }
      }
      await Promise.all(batch);
    }
    await walk(handle,'');
  }
  const keyOf=k=>'fn.galerie.locale.'+k+'.v1';
  function close(){
    if(!dlg)return;
    if(port)port.close();port=null;frame=null;
    dlg.close();dlg.remove();dlg=null;sets={};savedFocus?.focus();status.textContent='Atelier fermé.';
  }
  function launch(){
    const available=online?['decors','arbres']:['decors','arbres'].filter(k=>k==='decors'?
      sets[k]?.has('catalogue.js')&&[...sets[k].keys()].some(p=>p.startsWith('objets/')):
      sets[k]?.has('Feuillages.html')&&sets[k].has('atelier3d/textures.js'));
    if(!available.length){sets={};throw Error('Choisis le dossier Decors qui contient catalogue.js, ou son dossier parent Galerie qui contient Feuillages.html.')}
    savedFocus=online?web:openButton;dlg=elt('dialog');dlg.setAttribute('aria-label',online?'Atelier 3D en ligne':'Atelier 3D local');
    dlg.style.cssText='padding:0;width:98vw;height:95dvh;max-width:none;max-height:none;border:0;border-radius:12px;background:#fffcf4;color:#153d32';
    const bar=elt('div');bar.style.cssText='display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:6px 12px;border-bottom:1px solid #acbbae';
    const note=elt('strong','Atelier du PC');const toggle=elt('button'),done=elt('button','Fermer');done.style.marginLeft='auto';
    bar.append(note,toggle,done);toggle.hidden=available.length<2;
    const stage=elt('div');stage.style.cssText='height:calc(100% - 58px);min-height:180px';dlg.append(bar,stage);document.body.append(dlg);dlg.showModal();
    dlg.addEventListener('cancel',e=>{e.preventDefault();close()});done.onclick=close;
    function enter(kind){
      if(port)port.close();port=null;
      note.textContent=online?'Chargement de la 3D…':'Chargement local…';toggle.textContent=kind==='decors'?'Ouvrir les arbres':'Ouvrir les décors';
      toggle.onclick=()=>enter(kind==='decors'?'arbres':'decors');
      frame=elt('iframe');const active=frame;
      frame.setAttribute('sandbox','allow-scripts allow-downloads');
      frame.setAttribute('referrerpolicy','no-referrer');frame.title='Atelier local · '+kind;
      frame.style.cssText='border:0;width:100%;height:100%;background:#fbfaf4';
      frame.onload=()=>{
        if(frame!==active)return;
        const channel=new MessageChannel();port=channel.port1;
        const reply=port;port.onmessage=async e=>{
          if(frame!==active)return;
          if(e.data?.type==='asset'&&online&&typeof e.data.path==='string'&&Number.isSafeInteger(e.data.id)){
            try{const blob=await access.get(kind,e.data.path);if(active===frame)reply.postMessage({id:e.data.id,blob})}
            catch(err){if(active===frame)reply.postMessage({id:e.data.id,error:err.message})}return;
          }
          if(e.data?.type==='ready'){note.textContent=online?(kind==='decors'?'Décors en 3D':'Arbres en 3D'):(kind==='decors'?'Décors du PC':'Arbres du PC');status.textContent=online?'Atelier actif. Rotation libre et réglages du studio.':'Atelier actif. Les fichiers restent dans ton navigateur.'}
          if(e.data?.type==='error')note.textContent='Lecture impossible · '+String(e.data.message).slice(0,200);
          if(e.data?.type==='save'&&typeof e.data.value==='string'&&e.data.value.length<3000000){
            try{localStorage.setItem(keyOf(kind),e.data.value)}catch{note.textContent='Stockage indisponible · exporte tes variantes en JSON'}
          }
          if(e.data?.type==='switch'){const other=kind==='decors'?'arbres':'decors';if(available.includes(other))enter(other);else note.textContent='Pour ouvrir les deux ateliers, sélectionne le dossier parent Galerie.'}
        };
        let saved='[]';try{saved=localStorage.getItem(keyOf(kind))||'[]'}catch{}
        frame.contentWindow.postMessage({type:'ouvrir',online,files:online?[]:[...sets[kind]],saved},'*',[channel.port2]);
      };
      frame.src=new URL(kind==='decors'?'local3d-studio.html':'local3d-arbres.html',base);
      stage.replaceChildren(frame);
    }
    enter(available[0]);done.focus();
  }
  const fail=e=>{if(e.name!=='AbortError')status.textContent=e.message;else status.textContent='Sélection annulée.'};
  openButton.onclick=async()=>{
    online=false;sets={};input.value='';
    status.textContent='Choisis le dossier Decors ou le dossier parent Galerie. Lecture sur ton PC, sans transfert.';
    if(typeof window.showDirectoryPicker!=='function'){input.click();return}
    try{const h=await window.showDirectoryPicker({mode:'read',id:'fallen-atelier'});status.textContent='Lecture des fichiers locaux…';await readDirectory(h);launch()}
    catch(e){if(e.name==='SecurityError'){input.click();return}fail(e)}
  };
  input.onchange=()=>{
    try{for(const f of input.files){const rel=f.webkitRelativePath.split('/').slice(1).join('/');keep(rel,f)}launch()}catch(e){fail(e)}finally{input.value=''}
  };
  if(web&&access){
    let busy=false;
    async function start(interactive=false,code=null){
      if(busy||dlg)return;busy=true;web.disabled=true;
      try{
        if(interactive)status.textContent='Ouverture de l’atelier…';
        let allowed=false,problem='';
        try{allowed=await access.open(code,!!code)}catch(e){problem=e.message;if(!interactive||code)throw e;}
        if(allowed){online=true;sets={};forget.hidden=false;launch()}
        else if(interactive){const d=elt('dialog'),title=elt('h2','Ouvrir mon atelier 3D'),msg=elt('p','Sur cet appareil, ouvre ton lien personnel, ou colle ici ce lien ou son code d’accès. Ensuite, cette page retrouvera ton atelier sans dossier à sélectionner.'),form=elt('form'),codeInput=elt('input'),cancel=elt('button','Annuler'),ok=elt('button','Ouvrir');
          codeInput.type='password';codeInput.autocomplete='off';codeInput.setAttribute('aria-label','Lien personnel ou code');cancel.type='button';ok.type='submit';form.append(codeInput,ok,cancel);d.append(title,msg,form);document.body.append(d);d.showModal();cancel.onclick=()=>d.close();
          d.onclose=()=>d.remove();form.onsubmit=e=>{e.preventDefault();const v=codeInput.value.trim();d.close();start(true,v.includes('#atelier=')?v.split('#atelier=').pop():v)};codeInput.focus();status.textContent=problem;}
      }catch(e){status.textContent=e.message;}finally{busy=false;web.disabled=false;}
    }
    web.onclick=()=>start(true);forget.onclick=()=>access.forget();start();
  }
})();
