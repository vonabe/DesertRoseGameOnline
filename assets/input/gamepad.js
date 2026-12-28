/* Standard browser Gamepad mapping (Xbox / DualShock / DualSense).
 * Device arbitration is last meaningful input, never just presence of a device. */
(() => {
 'use strict';
 const clamp=(n,l,h)=>Math.max(l,Math.min(h,n));
 const axis=(v,d=.13)=>{v=clamp(Number(v)||0,-1,1);const a=Math.abs(v);return a<=d?0:Math.sign(v)*Math.pow((a-d)/(1-d),1.25)};
 const trigger=(b)=>{let v=clamp(Number(b?.value)||0,0,1);return v<=.035?0:(v-.035)/.965};
 const neutral=()=>({connected:false,active:false,steer:0,gas:0,brake:0,hand:0,boost:false,lookX:0,lookY:0,back:false,source:'keyboard'});
 function read(p){const a=p.axes||[],b=p.buttons||[];return {connected:true,active:false,source:'gamepad',steer:axis(a[0]),gas:trigger(b[7]),brake:trigger(b[6]),hand:b[0]?.pressed?1:0,boost:!!b[1]?.pressed,lookX:axis(a[2],.18),lookY:axis(a[3],.18),back:!!b[4]?.pressed, buttons:Array.from({length:17},(_,i)=>!!b[i]?.pressed),nav:axis(a[1],.28)}}
 function pedals(p,forward,side=0,buggy=false){let gas=p.gas,brake=0;const sideRecover=buggy&&forward<12&&Math.abs(side)>Math.max(3,Math.abs(forward))*.72;if(p.brake>.03){if((forward>.55&&!sideRecover)||gas>.03){brake=p.brake;gas=0;}else gas=-p.brake;}else if(!buggy&&gas>.03&&forward<-.55){brake=gas;gas=0;}return {gas,brake,burnout:p.gas>.82&&p.brake>.82};}
 window.JoltGamepadMath={axis,trigger,read,pedals,neutral};
 let source='keyboard',previous=null,padIndex=null,menu=false,selected=0,pending={},heldAt=0,heldRestart=false,navPrev=0,mock=null,testUntil=0,suppressMenuButtons=false;
 const badge=document.createElement('button');badge.id='jolt-gamepad';badge.type='button';badge.textContent='⌨ Клавиатура · геймпад';badge.style='position:fixed;right:13px;bottom:54px;z-index:7;color:#dcf4ff;background:#17283de8;border:1px solid #ffffff35;border-radius:6px;padding:8px 11px;font:600 12px system-ui;cursor:pointer';badge.title='Управление и меню (Start / Options)';document.body.append(badge);
 const overlay=document.createElement('section');overlay.setAttribute('role','dialog');overlay.setAttribute('aria-label','Меню управления гонкой');overlay.style='display:none;position:fixed;inset:0;z-index:90;background:#091322cc;align-items:center;justify-content:center;color:#fff;font:15px system-ui';
 const card=document.createElement('div');card.style='width:min(440px,88vw);max-height:88vh;overflow:auto;background:#182a40;border:1px solid #ffffff36;border-radius:12px;padding:20px;box-shadow:0 12px 70px #0009';
 const title=document.createElement('h2');title.textContent='Пауза · управление';title.style='margin:0 0 12px';
 const help=document.createElement('div');help.style='color:#b6cadd;font-size:12px;line-height:1.55;margin-bottom:12px';help.textContent='LS — руль · RT/R2 — газ · LT/L2 — тормоз/задний ход · A/× — ручник · B/○ — нитро · X/□ — возврат · RB/R1 — камера · RS — обзор · LB/L1 — назад · рестарт — через меню. В меню: крестовина/стик, A — выбрать, B — назад.';
 const menuItems=[['Продолжить','resume'],['Начать гонку заново','restart'],['Вернуться на маршрут','restore'],['Сменить камеру','camera'],['Ferrari 458','ferrari'],['Раллийный багги','buggy'],['Горное кольцо','track'],['Пустыня','desert'],['Шоссе','highway'],['Полигон','yard'],['Переключить физику Jolt / Спорт','physics'],['Вибрация · '+(window.JoltHaptics?.enabled()?'вкл.':'выкл.'),'haptics'],['Музыка · '+(window.JoltRadio?.enabled()?'вкл.':'выкл.'),'music'],['Следующий трек','next-music']];
 const action=(act)=>{if(act==='next-music'){window.JoltRadio?.next();return;}if(act==='music'){const value=window.JoltRadio?.setEnabled(!window.JoltRadio?.enabled());rows[menuItems.findIndex(x=>x[1]==='music')].textContent='Музыка · '+(value?'вкл.':'выкл.');return;}if(act==='haptics'){const value=window.JoltHaptics?.setEnabled(!window.JoltHaptics?.enabled());rows[menuItems.findIndex(x=>x[1]==='haptics')].textContent='Вибрация · '+(value?'вкл.':'выкл.');return;}if(act!=='resume')pending[act]=true;close()};
 const rows=menuItems.map(([label,act],i)=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.style='display:block;width:100%;margin:4px 0;padding:9px 12px;text-align:left;border:1px solid #ffffff15;border-radius:5px;color:white;background:#20354e;font:600 14px system-ui;cursor:pointer';b.onclick=()=>action(act);b.onmouseenter=()=>{selected=i;highlight()};card.append(b);return b});
 card.prepend(title,help);overlay.append(card);document.body.append(overlay);
 function highlight(){rows.forEach((b,i)=>{b.style.background=i===selected?'#427cae':'#20354e';b.setAttribute('aria-selected',String(i===selected))});rows[selected]?.scrollIntoView?.({block:'nearest'});}
 function open(){menu=true;window.JoltAudio?.setPaused(true);window.JoltRadio?.setPaused(true);selected=0;overlay.style.display='flex';highlight();}
 function close(){menu=false;window.JoltAudio?.setPaused(false);window.JoltRadio?.setPaused(false);suppressMenuButtons=true;overlay.style.display='none';document.querySelector('#canvas')?.focus();}
 badge.onclick=()=>window.JoltLobby?window.JoltLobby.settings():menu?close():open();
 const driveKeys=new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space','ShiftLeft','ShiftRight','KeyC','KeyR','KeyG','KeyF','KeyH','KeyP','KeyJ','Escape']);
 window.addEventListener('keydown',e=>{if(e.repeat||!driveKeys.has(e.code)||e.target?.matches?.('input,textarea,select,[contenteditable=true]'))return;source='keyboard';if(menu){if(e.code==='Escape'){close();e.preventDefault()}else if(e.code==='ArrowUp'||e.code==='ArrowDown'){selected=(selected+(e.code==='ArrowUp'?-1:1)+rows.length)%rows.length;highlight();e.preventDefault()}else if(['KeyW','KeyA','KeyS','KeyD','Space'].includes(e.code))close();}},true);
 window.addEventListener('keydown',e=>{if(menu&&e.code==='Enter'&&!e.repeat){action(menuItems[selected][1]);e.preventDefault()}},true);
 function realPad(){try{const list=Array.from(navigator.getGamepads?.()||[]).filter(p=>p?.connected&&p.mapping==='standard');return list.find(p=>p.index===padIndex)||list[0]||null}catch(e){return null}}
 function sample(){
   const now=performance.now(),p=mock&&now<testUntil?mock:realPad(),last=previous;let v=neutral(),edges={};
   if(p&&!document.hidden&&document.hasFocus()){
     v=read(p);if(padIndex!==p.index){previous=null;padIndex=p.index;}
     const prior=previous;for(let i=0;i<v.buttons.length;i++)edges[i]=v.buttons[i]&&!(prior?.buttons[i]||false);
     const meaningful=!prior?(Math.abs(v.steer)>.12||Math.abs(v.lookX)>.12||Math.abs(v.lookY)>.12||Math.abs(v.nav)>.55||v.gas>.1||v.brake>.1||v.buttons.some(Boolean)):['steer','gas','brake','lookX','lookY','nav'].some(k=>Math.abs(v[k]-prior[k])>.07)||Object.values(edges).some(Boolean);
     if(meaningful)source='gamepad';
     if(source==='gamepad'){
       if(window.JoltLobby&&(edges[9]||window.JoltLobby.inputBlocked())){window.JoltLobby.gamepad(edges,v.nav);suppressMenuButtons=true;}else if(edges[9]){if(menu)close();else open();}
       else if(menu){
         const n=v.nav>.55?1:v.nav<-.55?-1:0,move=edges[12]?-1:edges[13]?1:n&&n!==navPrev?n:0;
         if(move){selected=(selected+move+rows.length)%rows.length;highlight();}
         if(edges[0])action(menuItems[selected][1]);else if(edges[1])close();
         navPrev=n;
       }else{
         if(edges[5])pending.camera=true;if(edges[2])pending.restore=true;
         if(edges[3]){heldAt=now;heldRestart=false;}
         if(!window.JoltLobby&&v.buttons[3]&&!heldRestart&&now-heldAt>=650){pending.restart=true;heldRestart=true;}
         if(!v.buttons[3]){heldAt=0;heldRestart=false;}
       }
     }
     if(suppressMenuButtons){if(!v.buttons[0]&&!v.buttons[1]&&!v.buttons[9])suppressMenuButtons=false;else{v.hand=0;v.boost=false;}}previous=v;v.active=source==='gamepad';v.source=source;
   }else{previous=null;padIndex=null;source='keyboard';}
   const status=p?(source==='gamepad'?'🎮 Геймпад · Start':'⌨ Клавиатура · 🎮 подключён'):'⌨ Клавиатура · геймпад';if(badge.textContent!==status)badge.textContent=status;
   if(p)badge.title=String(p.id).slice(0,100)+' · Start / Options';else badge.title='Подключите Xbox/PlayStation и нажмите любую кнопку';
   window.JoltHaptics?.setPad(source==='gamepad'&&!menu&&!document.hidden&&document.hasFocus()?p:null);
   const actions=pending;pending={};
   const result={...(v.active&&!menu?v:neutral()),source,connected:!!p,menu,...actions};
   document.documentElement.dataset.joltGamepad=JSON.stringify({source,connected:!!p,menu,steer:result.steer,gas:result.gas,brake:result.brake,lookX:result.lookX,camera:!!result.camera,restore:!!result.restore,restart:!!result.restart});
   return result;
 }
 window.JoltGamepad={sample,pedals};
 // Explicit test-only controls used by automated browser QA, not included in normal gameplay.
 if(window.JoltDev?.enabled!==false&&new URLSearchParams(location.search).has('gamepad-test')){
   const panel=document.createElement('div');panel.style='position:fixed;right:13px;top:230px;z-index:95;display:grid;grid-template-columns:repeat(2,1fr);gap:3px;background:#1a293b;padding:6px;border-radius:4px';
   let rumbleCalls=0,rumbleResets=0;const actuator={effects:['dual-rumble'],playEffect(type,opts){document.documentElement.dataset.joltMockRumble=JSON.stringify({calls:++rumbleCalls,resets:rumbleResets,type,...opts});return Promise.resolve('complete')},reset(){rumbleResets++;document.documentElement.dataset.joltMockRumble=JSON.stringify({calls:rumbleCalls,resets:rumbleResets});return Promise.resolve('complete')}};
   function button(label,axes,buttons,ms=850){const b=document.createElement('button');b.textContent=label;b.onclick=()=>{mock={id:'Test standard controller',index:99,mapping:'standard',connected:true,axes,vibrationActuator:actuator,buttons:Array.from({length:17},(_,i)=>({pressed:(buttons[i]||0)>.5,value:buttons[i]||0}))};testUntil=performance.now()+ms;document.querySelector('#canvas')?.focus()};panel.append(b);return b;}
   button('TEST RT 50%',[0,0,0,0],{7:.5},6000);button('TEST LT 50%',[0,0,0,0],{6:.5},6000);
   button('TEST steer 40%',[.40,0,0,0],{7:.4},5000);button('TEST RB',[0,0,0,0],{5:1},400);
   button('TEST Start',[0,0,0,0],{9:1},400);button('TEST Down',[0,0,0,0],{13:1},400);button('TEST A',[0,0,0,0],{0:1},400);button('TEST X',[0,0,0,0],{2:1},400);button('TEST RS',[0,0,.8,-.4],{},5000);if(window.JoltDev?.enabled!==false&&new URLSearchParams(location.search).has('wall-haptic-test'))button('TEST wall',[0,0,0,0],{7:.2},7000).addEventListener('click',()=>{window.JoltTestWallRequested=true});
   document.body.append(panel);
 }
})();
