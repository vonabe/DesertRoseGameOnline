/* Visible route selector, independent of legacy keyboard layout and canvas focus. */
(() => {
  let pending=null, current=null;
  const panel=document.createElement('nav');
  panel.setAttribute('aria-label','Выбор трассы');
  panel.style='position:fixed;top:10px;left:50%;transform:translateX(-50%);z-index:6;display:flex;align-items:center;gap:4px;padding:5px;border:1px solid #ffffff25;border-radius:8px;background:#132037d9;font:13px system-ui;color:#e7f4ff;box-shadow:0 2px 12px #0003';
  const routes=[['track','Горное кольцо 2,1 км','KeyF'],['highway','Шоссе 6 км','KeyH'],['yard','Полигон','KeyP'],['desert','Пустыня · рейд 30 км','KeyJ'],['winter','Морозная долина · 25,8 км','KeyK']];
  const buttons=new Map();
  let isLoading=false,loadStart=0,maxTask=0,steps=0,cancelLoaded=false,loadingRoute='desert';
  const loading=document.createElement('div');loading.style='display:none;position:fixed;inset:0;z-index:100;background:#112034f5;color:#fff;align-items:center;justify-content:center;flex-direction:column;gap:14px;font:600 16px system-ui;';loading.setAttribute('role','status');
  const label=document.createElement('div'),detail=document.createElement('div'),bar=document.createElement('progress');bar.style='width:min(360px,75vw);height:16px;accent-color:#7bb7ee';detail.style='font:13px system-ui;color:#b8d5ed';label.textContent='Подготовка пустыни';loading.append(label,bar,detail);document.body.append(loading);
  function request(route){if(!buttons.has(route))return false;document.querySelector('#canvas')?.focus();pending=route;cancelLoaded=false;if(isLoading)loading.style.display='flex';window.JoltRadio?.setLoading(true);return true;}
  for(const [id,label,code] of routes){
    const button=document.createElement('button');
    button.type='button';button.textContent=label+' · '+code.slice(-1);
    button.style='border:0;border-radius:5px;padding:8px 12px;background:transparent;color:inherit;cursor:pointer;font:600 13px system-ui;white-space:nowrap';
    button.addEventListener('click',()=>{button.blur();request(id)});
    panel.append(button);buttons.set(id,button);
  }
  document.body.append(panel);
  const recovery=document.createElement('button');recovery.id='jolt-recovery';recovery.type='button';recovery.textContent='Поставить на колёса';recovery.style='position:fixed;left:13px;top:380px;z-index:6;width:234px;padding:12px;background:#a64e20;color:white;border:0;border-radius:5px;font:600 13px system-ui;cursor:pointer;display:none';document.body.append(recovery);
  let recover=false,restore=false;
  const restoreButton=document.createElement('button');restoreButton.id='jolt-restore';restoreButton.type='button';restoreButton.textContent='Вернуться на маршрут · G';restoreButton.style='position:fixed;left:13px;top:492px;z-index:6;width:234px;padding:12px;background:#8b642f;color:white;border:0;border-radius:5px;font:600 13px system-ui;cursor:pointer;display:none';document.body.append(restoreButton);restoreButton.onclick=()=>{restore=true;restoreButton.blur();document.querySelector('#canvas')?.focus()};
  window.addEventListener('keydown',e=>{if(e.code==='KeyG'&&current&&!e.repeat&&!e.target.matches?.('input,textarea,select')){restore=true;e.preventDefault()}},true);
  recovery.onclick=()=>{recover=true;recovery.blur();document.querySelector('#canvas')?.focus()};

  const keys=Object.fromEntries(routes.map(r=>[r[2],r[0]]));
  window.addEventListener('keydown',e=>{
    if(e.repeat||!keys[e.code]||e.ctrlKey||e.altKey||e.metaKey||e.target.matches?.('input,textarea,select,[contenteditable=true]'))return;
    if(window.joltPowertrain?.isOpen()||window.JoltLobby)return;
    request(keys[e.code]);e.preventDefault();
  },true);
  window.JoltRoute={request,requestRestore(){restore=true;},
    consume(){if(isLoading)return null;const r=pending;pending=null;return r},
    cancel(){pending=null;loading.style.display='none';if(!isLoading)window.JoltRadio?.setLoading(false);else cancelLoaded=true;},
    busy:()=>isLoading||pending!==null,peek:()=>pending,
    loadBegin(route='desert'){loadingRoute=route;isLoading=true;cancelLoaded=false;window.JoltRadio?.setLoading(true);loadStart=performance.now();maxTask=0;steps=0;
      // In the room UI this is a nonblocking progress toast; cancellation remains reachable.
      if(window.JoltLobby){Object.assign(loading.style,{inset:'auto',bottom:'16px',left:'50%',transform:'translateX(-50%)',width:'min(440px,92vw)',padding:'12px 16px',border:'1px solid #ffffff30',borderRadius:'10px',pointerEvents:'none',boxSizing:'border-box',gap:'8px',fontSize:'13px'});}
      loading.style.display='flex';label.textContent=loadingRoute==='winter'?'Подготовка зимней долины':'Подготовка пустыни';detail.textContent='Загрузка данных…';bar.removeAttribute('value');},
    loadSample(ms){maxTask=Math.max(maxTask,ms);steps++;},
    loadProgress(o){label.textContent=o.stage;bar.max=o.total;bar.value=o.done;detail.textContent=o.done+' / '+o.total+' · '+((performance.now()-loadStart)/1000).toFixed(1)+' сек.';document.documentElement.dataset.joltLoad=JSON.stringify({...o,steps,maxTask:Math.round(maxTask),ready:false});},
    loadDone(){isLoading=false;if(pending===null&&!cancelLoaded)pending=loadingRoute;cancelLoaded=false;loading.style.display='none';if(pending===null)window.JoltRadio?.setLoading(false);label.textContent='Готово — старт заезда';bar.value=bar.max;document.documentElement.dataset.joltLoad=JSON.stringify({ready:true,steps,maxTask:Math.round(maxTask),elapsed:Math.round(performance.now()-loadStart)});},
    loadError(e){isLoading=false;cancelLoaded=false;if(pending&&pending!==loadingRoute){loading.style.display='none';return;}pending=null;window.JoltRadio?.setLoading(false);label.textContent='Ошибка подготовки карты';detail.textContent=String(e);if(window.JoltLobby?.routeFailed){loading.style.display='none';window.JoltLobby.routeFailed(String(e));return;}const retry=document.createElement('button');retry.textContent='Перезагрузить игру';retry.onclick=()=>location.reload();loading.append(retry);},
    restore(){const v=restore;restore=false;return v},
    recovery(needed){recovery.style.display=needed?'block':'none';const v=recover;recover=false;return v},
    update(route){if(!isLoading&&pending===null){loading.style.display='none';window.JoltRadio?.setLoading(false);}restoreButton.style.display='block';if(route===current)return;current=route;
      for(const [id,b] of buttons){b.style.background=id===route?'#3775ab':'transparent';b.setAttribute('aria-pressed',String(id===route))}
      document.documentElement.dataset.joltRoute=route;
    }
  };
})();

(()=>{const el=document.createElement("div");el.style="position:fixed;right:13px;bottom:15px;z-index:6;background:#102332df;border:1px solid #ffffff25;border-radius:4px;padding:6px 9px;color:#dcf4ff;font:600 12px monospace;pointer-events:none";el.textContent="FPS …";document.body.append(el);let frames=0,start=0,last=0;
 window.JoltFrameMeter={tick(){const now=performance.now();if(!start||now-last>1500){start=now;frames=0;}last=now;frames++;if(now-start>=700){const ms=(now-start)/frames,fps=Math.round(1000/ms);el.textContent=fps+" FPS · "+ms.toFixed(1)+" ms";document.documentElement.dataset.joltFps=JSON.stringify({fps,frameMs:+ms.toFixed(1)});start=now;frames=0;}}};})();
