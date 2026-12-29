/* One entry point for solo rooms and direct WebRTC rooms. The game keeps its own fixed-step simulation. */
(()=>{
'use strict';
const q=new URLSearchParams(location.search),ROOM_PROTOCOL='ready-laps-spectator-radio-winter-8';
if(window.JoltDev?.enabled!==false&&[...q.keys()].some(k=>k.endsWith('-test')||k.endsWith('-audit')||k==='stability-audit'))return;
const routes=[['track','Горное кольцо · 2,1 км'],['desert','Пустыня · рейд 30 км'],['winter','❄ Морозная долина · 25,8 км'],['highway','Шоссе · свободная езда'],['yard','Полигон · свободная езда']];
const cars=[['buggy','Раллийный багги'],['ferrari','Ferrari 458']];
const levels=[['easy','Новичок'],['sport','Спорт'],['pro','Профи']];
const phy=[['sport','Спорт · помощники'],['jolt','Jolt']];
const configDefault={route:'desert',car:'buggy',bots:3,laps:1,difficulty:'sport',physics:'sport'};
const clean=(x={})=>({route:routes.some(a=>a[0]===x.route)?x.route:configDefault.route,car:cars.some(a=>a[0]===x.car)?x.car:configDefault.car,bots:Math.max(0,Math.min(7,Number.isFinite(+x.bots)?Math.floor(+x.bots):3)),laps:Math.max(1,Math.min(10,Number.isFinite(+x.laps)?Math.floor(+x.laps):1)),difficulty:levels.some(a=>a[0]===x.difficulty)?x.difficulty:'sport',physics:x.physics==='jolt'?'jolt':'sport'});
let config=configDefault;try{config=clean(JSON.parse(localStorage.getItem('jolt-room-settings')||'{}'))}catch{}
let slots=[], departed=new Set(), hostReady=false, rosterReady=new Set(), peerVersions=new Map(), hostVersion=null;
let mode='solo',screen='home',active=false,round='',phase='idle',localReady=false,raceRequested=false,ready=new Set(),localProgress=0,localFinish=null,netSeq=0,lastSentAt=0,selected=0,navPrev=0,settings=false,connectedBefore=0;
let launching=false,actionEpoch=0,prepareTimer=0,prepareSince=0,finishShown=false,standings=[],settingsReturn='home';
let spectatorId=null,spectatorRows=[],lastSpectatorUI=0,lastResultRefresh=0;
const mounted=[];
const remotes=new Map(),seqs=new Map(),colors=[[.92,.31,.16],[.27,.83,.68],[.65,.42,.95],[.94,.76,.25],[.25,.62,.94],[.93,.44,.74],[.85,.88,.92]];
const root=document.createElement('section');root.id='jolt-lobby';root.setAttribute('role','dialog');root.setAttribute('aria-label','Главное меню игры');
const menu=document.createElement('button');menu.id='jolt-menu-btn';menu.textContent='☰  Меню';menu.onclick=()=>toggle();
const online=document.createElement('aside');online.id='jolt-online-hud';online.hidden=true;
const spectator=document.createElement('aside');spectator.id='jolt-spectator';spectator.hidden=true;spectator.setAttribute('aria-label','Режим наблюдения');
document.body.append(root,menu,online,spectator);document.body.classList.add('jolt-clean');
const el=(tag,txt,cls)=>{let n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
const btn=(txt,fn,cls)=>{let b=el('button',txt,cls);b.type='button';b.onclick=fn;return b};
const options=(title,choices,key,disabled=false)=>{let l=el('label',title),s=el('select');s.setAttribute('aria-label',title);s.disabled=disabled;choices.forEach(([id,label])=>{let o=el('option',label);o.value=id;s.append(o)});s.value=String(config[key]);s.onchange=()=>{config=clean({...config,[key]:key==='bots'||key==='laps'?Number(s.value):s.value});save();if(key==='route'||key==='car'||key==='bots')render();if(mode==='online'&&isHost())syncRoom()};l.append(s);if(key==='route')l.className='wide';return l};
// Illustrated choices use the same canonical configuration and controls as the old selects.
const routeArt={
 track:{title:'Горное кольцо',meta:'2,1 км · асфальт',desc:'Серпантин, горные склоны и скоростные связки.'},
 desert:{title:'Пустыня',meta:'30 км · рейд',desc:'Дюны, каньоны, песчаные дороги и длинный маршрут.'},
 winter:{title:'Морозная долина',meta:'25,8 км · снег и лёд',desc:'Еловые леса, снежные трамплины и скользкие озёра.'},
 highway:{title:'Шоссе',meta:'Свободная езда',desc:'Открытая дорога для проверки максимальной скорости.'},
 yard:{title:'Полигон',meta:'Свободная езда',desc:'Пространство для манёвров и тестов управления.'}
};
const carArt={
 buggy:{title:'Раллийный багги',meta:'Полный привод',desc:'Подвеска для бездорожья и снежных трасс.'},
 ferrari:{title:'Ferrari 458',meta:'Спорткар',desc:'Низкая посадка и быстрые асфальтовые повороты.'}
};
function artUrl(id){return 'assets/ui/menu/'+id+'.webp?v=1.12'}
function artImage(id,alt='',lazy=true){const img=el('img');img.src=artUrl(id);img.alt=alt;img.decoding='async';if(lazy)img.loading='lazy';img.draggable=false;return img}
function visualPicker(title,choices,key,disabled=false,readonly=false){
 const group=el('section',undefined,'visual-picker wide '+(key==='car'?'car-picker':'map-picker'));group.setAttribute('aria-label',title);
 const data=key==='car'?carArt:routeArt,cur=config[key],selectedData=data[cur];
 const head=el('div',undefined,'picker-head');head.append(el('h3',title),el('span',readonly?'Выбрано организатором':'Выбрано: '+selectedData.title,'picker-selection'));group.append(head);
 if(key==='route'||readonly){const hero=el('div',undefined,'selected-preview');hero.append(artImage(cur,'',false));const caption=el('div',undefined,'preview-caption');caption.append(el('span',selectedData.meta,'eyebrow'),el('strong',selectedData.title),el('p',selectedData.desc));hero.append(caption);group.append(hero)}
 if(readonly)return group;
 const fallback=options(title,choices,key,disabled);fallback.hidden=true;fallback.className='native-picker';group.append(fallback);const select=fallback.querySelector('select');
 const grid=el('div',undefined,'art-grid '+(key==='car'?'car-grid':'map-grid'));group.append(grid);
 for(const [id] of choices){const d=data[id],card=btn('',()=>{if(disabled||id===config[key])return;select.value=id;select.dispatchEvent(new Event('change'));root.querySelector('[data-picker="'+key+'"][data-value="'+id+'"]')?.focus({preventScroll:true});},'art-card');
  card.dataset.picker=key;card.dataset.value=id;card.disabled=disabled;card.setAttribute('aria-label',d.title+' · '+d.meta);card.setAttribute('aria-pressed',String(cur===id));card.classList.toggle('selected',cur===id);
  const pic=el('div',undefined,'art-picture');pic.append(artImage(id));if(cur===id)pic.append(el('span','✓','selected-mark'));const body=el('div',undefined,'art-label');body.append(el('strong',d.title),el('small',d.meta));card.append(pic,body);grid.append(card);
 }
 return group;
}
function roomRefreshLabel(){const t=window.JoltSignal?.state()?.roomsUpdatedAt;return t?'Обновлено '+new Date(t).toLocaleTimeString('ru-RU',{hour:'2-digit',minute:'2-digit',second:'2-digit'})+' · каждые 3 сек':'Автообновление каждые 3 сек'}
function updateRoomRefresh(){const node=root.querySelector('#jolt-room-refreshed');if(node)node.textContent=roomRefreshLabel()}
const previousWatch=btn('◀',()=>cycleSpectator(-1),'spectate-arrow');previousWatch.setAttribute('aria-label','Предыдущий игрок');
const watchCaption=el('div',undefined,'spectate-caption'),watchTitle=el('strong','Наблюдение'),watchName=el('span','Ожидаем игроков…');watchCaption.append(watchTitle,watchName);
const nextWatch=btn('▶',()=>cycleSpectator(1),'spectate-arrow');nextWatch.setAttribute('aria-label','Следующий игрок');
const resultsWatch=btn('Результаты',()=>setScreen('finish'),'spectate-results');spectator.append(previousWatch,watchCaption,nextWatch,resultsWatch);
function refreshSpectatorUI(){
 const target=spectatorRows.find(r=>r.id===spectatorId);watchName.textContent=target?target.name+(target.stale?' · ожидание связи':''):'Ожидаем позицию…';
 previousWatch.disabled=nextWatch.disabled=spectatorRows.length<2;watchTitle.textContent='Наблюдение'+(target?' · '+(spectatorRows.indexOf(target)+1)+' / '+spectatorRows.length:'');
}
function cycleSpectator(dir){if(!spectatorRows.length)return;const i=spectatorRows.findIndex(r=>r.id===spectatorId);spectatorId=spectatorRows[(Math.max(0,i)+dir+spectatorRows.length)%spectatorRows.length].id;refreshSpectatorUI()}
const resetSpectator=()=>{spectatorId=null;spectatorRows=[];lastSpectatorUI=0;lastResultRefresh=0};
const hasUnfinished=()=>standings.some(r=>!r.me&&r.finish==null);
const save=()=>{try{localStorage.setItem('jolt-room-settings',JSON.stringify(config))}catch{}};
const net=()=>window.JoltNet;const status=()=>net()?.status()||{role:'none',connectedCount:0,peers:[],state:'none'};
const isHost=()=>status().role==='host',isGuest=()=>status().role==='guest';
const connected=()=>status().peers?.filter(p=>p.connected).map(p=>p.id)||[];
const peersCompatible=()=>connected().every(id=>peerVersions.get(id)===ROOM_PROTOCOL);
const localId=()=>status().localId;
const roundParticipants=()=>['host',...slots].filter(id=>!departed.has(id));
const playerName=id=>window.JoltSignal?.nameFor(id)||(id==='host'?'Организатор':'Игрок '+String(id).slice(-4));
const pingForMember=id=>{const n=window.JoltSocial?.pingForMember?.(id);return Number.isFinite(n)?Math.max(0,Math.round(n))+' мс':'—'};
const pingForPeer=id=>{const n=window.JoltSocial?.pingForPeer?.(id);if(Number.isFinite(n))return Math.max(0,Math.round(n))+' мс';const s=window.JoltSignal?.state(),member=s?.room?.members?.find(m=>window.JoltSignal?.peerForMember?.(m.id)===id);return member?pingForMember(member.id):'—'};
const allLoaded=()=>mode==='online'&&isHost()&&localReady&&roundParticipants().slice(1).every(id=>ready.has(id)&&connected().includes(id));
function syncPrepare(){
 if(mode==='online'&&isHost()&&round)net()?.broadcast({type:'round-roster',round,loaded:localReady,ready:[...ready].filter(id=>slots.includes(id)&&!departed.has(id)),departed:[...departed].filter(id=>slots.includes(id))});
 prepareStatus();
}
function removeDepartedPeers(){
 if(mode!=='online'||!isHost()||!round)return;
 const live=new Set(status().peers?.map(p=>p.id)||[]);let changed=false;
 for(const id of slots)if(!departed.has(id)&&!live.has(id)){
  departed.add(id);ready.delete(id);remotes.delete(id);seqs.delete(id);changed=true;
 }
 if(changed)syncPrepare();
}
const isRace=()=>['track','desert','winter'].includes(config.route);
const hasLaps=()=>config.route==='track'||config.route==='winter';
const showAudio=(paused)=>{window.JoltAudio?.setPaused(paused);window.JoltRadio?.setPaused(paused);};
function clearPrepare(){clearInterval(prepareTimer);prepareTimer=0}
function restoreSettings(){for(const [node,parent,next] of mounted.splice(0))if(parent)parent.insertBefore(node,next?.parentNode===parent?next:null)}
function mountSetting(id,target){const node=document.getElementById(id);if(!node)return;mounted.push([node,node.parentNode,node.nextSibling]);target.append(node);}
function resetRound(){clearPrepare();window.JoltRadio?.setRoomRound?.(null);window.JoltRoute?.cancel?.();window.JoltWorldEvents?.reset();window.JoltRemoteCars?.reset();active=false;phase='idle';round='';ready.clear();rosterReady.clear();departed.clear();hostReady=false;remotes.clear();seqs.clear();standings=[];finishShown=false;resetSpectator();localReady=false;window.JoltRace?.stop();}
const setSettings=()=>{settingsReturn=screen;setScreen('settings')};
const canStart=()=>!launching&&!busy&&(mode==='solo'||isHost()&&peersCompatible()&&(!window.JoltSignal?.state().room||(window.JoltSignal.activeMembers?.()||window.JoltSignal.state().room.members).length-1===status().connectedCount));
function prepareStatus(){
 const d=root.querySelector('#jolt-prepare-status');if(!d)return;
 const elapsed=Math.max(0,Math.floor((performance.now()-prepareSince)/1000));
 const list=roundParticipants(),me=localId();
 const loaded=id=>id===me?localReady:id==='host'?hostReady:isHost()?ready.has(id):rosterReady.has(id);
 const count=list.filter(loaded).length;
 d.textContent=localReady?(mode==='online'?(isHost()&&allLoaded()?'Все готовы · можно начать':'Готовы '+count+' / '+list.length+' · ждём '+(count===list.length?'организатора':'игроков')):'Трасса готова'):'Загрузка карты и машины…';
 d.textContent+=' · '+elapsed+' сек';
 if(elapsed>=90)d.textContent+=' · загрузка затянулась. Можно вернуться в комнату без обновления страницы.';
 const table=root.querySelector('#jolt-prepare-roster');
 if(table){
  table.replaceChildren();
  for(const id of ['host',...slots]){
   const done=!departed.has(id)&&loaded(id),gone=departed.has(id),row=el('div',undefined,'player-status-row');
   row.append(el('strong',playerName(id)+(id===me?' · ты':'')+(id==='host'?' · хост':'')),el('span',gone?'Вышел':done?'Готов':'Загрузка…',gone?'chip':done?'chip good':'chip'),el('span',pingForPeer(id),'player-ping'));
   table.append(row);
  }
 }
 const start=root.querySelector('#jolt-prepared-start');if(start)start.disabled=!allLoaded();
}
function setScreen(s){
 restoreSettings();screen=s;selected=0;navPrev=0;root.dataset.screen=s;root.hidden=s==='play'||s==='spectate';menu.hidden=s!=='play';spectator.hidden=s!=='spectate';document.body.classList.toggle('jolt-spectate',s==='spectate');document.body.classList.toggle('jolt-online',mode==='online'&&active);document.body.classList.toggle('jolt-settings',s==='settings');document.documentElement.dataset.joltLobby=JSON.stringify({screen,mode,phase,config});online.hidden=!(mode==='online'&&active);showAudio(s!=='play'&&s!=='spectate');
 window.JoltFrameScheduler?.kick();if(s==='play'||s==='spectate'){if(s==='spectate')refreshSpectatorUI();document.querySelector('#canvas')?.focus()}else render();
}
function goHome(){actionEpoch++;launching=false;busy=false;mode='solo';resetRound();window.JoltSignal?.close();net()?.close();notice='';setScreen('home')}
async function leaveToBrowser(message='Комната покинута'){
 if(busy)return;actionEpoch++;launching=false;resetRound();busy=true;notice=message;setScreen('connect');
 try{const sig=window.JoltSignal;if(sig?.leaveRoom)await sig.leaveRoom();else{await sig?.close();net()?.close();}}
 finally{busy=false;if(mode==='online'){notice=message;setScreen('connect');}}
}
function toggle(){
 if(busy||launching)return;
 if(screen==='play'){settings=false;document.body.classList.remove('jolt-show-settings');setScreen('pause')}
 else if(screen==='spectate')setScreen('finish');
 else if(screen==='finish'){if(hasUnfinished())setScreen('spectate')}
 else if(screen==='pause')setScreen(finishShown?'finish':'play');
 else if(screen==='settings')setScreen(settingsReturn);
 else if(screen==='room'){if(mode==='online')leaveToBrowser();else goHome()}
 else if(screen==='connect')goHome();
 // Loading is cancellable only through its explicit button, not an accidental gamepad press.
}
let tokenText='',answerText='',notice='',busy=false,turnText='',turnConfigured=false;
function setStatus(text){notice=text;const n=root.querySelector('.connection');if(n)n.textContent=text}
function copy(s){if(!s){setStatus('Сначала создай код');return}if(!navigator.clipboard){setStatus('Выдели и скопируй код вручную');return}navigator.clipboard.writeText(s).then(()=>setStatus('Код скопирован')).catch(()=>{setStatus('Выдели и скопируй код вручную')})}
function editToken(field,assign){field.oninput=()=>assign(field.value);field.addEventListener('paste',e=>{const t=e.clipboardData?.getData('text/plain');if(t){e.preventDefault();field.value=t.trim();assign(field.value)}});return btn('Вставить из буфера',async()=>{try{field.value=(await navigator.clipboard.readText()).trim();assign(field.value);setStatus('Код вставлен')}catch{field.focus();setStatus('Вставь код через Ctrl+V')}})}
// The game input listener must never consume editing shortcuts inside a lobby form.
for(const type of ['keydown','keyup','keypress'])window.addEventListener(type,e=>{if(e.target?.matches?.('#jolt-lobby textarea, #jolt-lobby select, #jolt-lobby input'))e.stopImmediatePropagation()},true);
async function run(fn){if(busy)return;busy=true;const generation=actionEpoch;setStatus('Подождите…');render();try{await fn()}catch(err){if(generation===actionEpoch)setStatus(err?.message||String(err))}finally{if(generation===actionEpoch){busy=false;if(screen!=='play')render()}}}
function syncRoom(){if(isHost()){net()?.broadcast({type:'room',protocol:ROOM_PROTOCOL,config});window.JoltSignal?.update(config).catch(e=>setStatus(e.message))}}
function openRoom(t){mode=t;tokenText=answerText=notice=turnText='';turnConfigured=false;setScreen(t==='solo'?'room':'connect')}
function manualNetworkBox(box){
 const state=status(),n=state.connectedCount||0;
 box.append(el('h2','Подключение P2P'),el('p',state.role==='host'?'Ты организатор комнаты.':'Приглашение для подключения без игрового VPS.'));
 if(state.role==='none'){const join=el('textarea');join.placeholder='Вставь код-приглашение';join.value=tokenText;const pasteInvite=editToken(join,v=>tokenText=v);box.append(btn('Создать комнату',()=>{net().host();tokenText=answerText=turnText='';turnConfigured=false;notice='Комната создана';setScreen('room')},'primary'),join,pasteInvite,btn('Присоединиться',()=>run(async()=>{answerText=await net().acceptOffer(join.value.trim()||tokenText.trim());tokenText='';notice='Ответ готов. Передай его создателю комнаты.';setScreen('room')})));
 }else if(isHost()){
   const count=el('p','Подключено игроков: '+(1+n)+' из 5');count.id='jolt-connected-count';box.append(count);
   const turnBox=el('details');turnBox.open=false;turnBox.append(el('summary',turnConfigured?'ICE · TURN включён':'ICE · настройка TURN (необязательно)'));const turnField=el('textarea');turnField.placeholder='Вставь JSON временных данных TURN';turnField.value=turnText;const pasteTurn=editToken(turnField,v=>turnText=v);turnBox.append(el('p','Для строгого NAT: получи временные данные от своего сервера 45.144.51.153. Они будут переданы только приглашённым участникам.'),turnField,pasteTurn,btn('Применить TURN',()=>{try{turnConfigured=net().configureTurn(turnField.value.trim());turnText='';turnField.value='';turnBox.querySelector('summary').textContent=turnConfigured?'ICE · TURN включён':'ICE · прямое подключение';setStatus(turnConfigured?'TURN настроен. Создай приглашение.':'Только прямое подключение')}catch(e){setStatus(e.message)}}));box.append(turnBox);
   const outgoing=el('textarea');outgoing.readOnly=true;outgoing.value=tokenText;outgoing.placeholder='Создай новый код для каждого гостя';const incoming=el('textarea');incoming.value=answerText;incoming.placeholder='Вставь ответ гостя';const pasteAnswer=editToken(incoming,v=>answerText=v);
   box.append(btn('Создать приглашение',()=>run(async()=>{tokenText=await net().createOffer();outgoing.value=tokenText;setStatus('Отправь код гостю, затем вставь его ответ.')})),outgoing,btn('Копировать приглашение',()=>copy(outgoing.value)),incoming,pasteAnswer,btn('Подключить гостя',()=>run(async()=>{await net().acceptAnswer(incoming.value.trim()||answerText.trim());answerText='';incoming.value='';setStatus('Ожидаем прямое соединение…')}),'primary'));
 }else{
   const response=el('textarea');response.readOnly=true;response.value=answerText;response.placeholder='Ответ для организатора';box.append(el('p','Скопируй ответ и отправь его организатору.'),response,btn('Копировать ответ',()=>copy(response.value)),el('div','Настройки и старт задаёт организатор.','notice'));
 }
 box.append(el('div',notice||state.message||'Обмен кодами нужен только для установки связи.','connection'),el('div','WebRTC: соединение напрямую, без выделенного игрового сервера. При строгом NAT может понадобиться TURN.','notice'));
}

let username='';try{username=localStorage.getItem('jolt-player-name')||''}catch{}
const routeName=id=>routes.find(x=>x[0]===id)?.[1]||id;
const nameFrom=(choices,id)=>choices.find(x=>x[0]===id)?.[1]||id;
function statusLine(box,txt=notice){const line=el('div',txt||'','connection');line.setAttribute('role','status');box.append(line);return line}
function actions(box){const row=el('div',undefined,'actions');box.append(row);return row;}
function disableWhileBusy(button){button.disabled=busy||launching;return button}
function networkBox(box){
 const sig=window.JoltSignal;if(!sig)return manualNetworkBox(box);
 const st=sig.state(),room=st.room;
 if(!st.user){
   box.append(el('h2','Имя игрока'),el('p','Введи ник, чтобы открыть список комнат.'));
   const f=el('input');f.type='text';f.maxLength=24;f.value=username;f.placeholder='Например, vonabe';f.setAttribute('aria-label','Имя игрока');f.className='nickname';f.autocomplete='nickname';f.disabled=busy;f.oninput=()=>username=f.value;
   const enter=()=>run(async()=>{if(username.trim().length<2)throw Error('Введи имя от 2 символов');const generation=actionEpoch;await sig.login(username.trim());if(generation!==actionEpoch)return;try{localStorage.setItem('jolt-player-name',username.trim())}catch{};notice='Выбери комнату';setScreen('connect')});
   f.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();enter()}});box.append(f);actions(box).append(disableWhileBusy(btn('Назад',goHome)),disableWhileBusy(btn('Продолжить',enter,'primary')));
 }else if(!room){
   const head=el('div',undefined,'room-list-head');const caption=el('div');caption.append(el('h2','Открытые комнаты'),el('p','Ты: '+st.user.name));const sync=el('span',roomRefreshLabel(),'room-sync');sync.id='jolt-room-refreshed';sync.setAttribute('role','status');caption.append(sync);head.append(caption,disableWhileBusy(btn('Создать комнату',()=>run(async()=>{const generation=actionEpoch;await sig.create(config);if(generation!==actionEpoch)return;notice='Комната открыта. Другие игроки могут войти.';setScreen('room')}),'primary')));box.append(head);
   const list=el('div',undefined,'room-list');
   if(!st.rooms.length){const empty=el('div',undefined,'empty');empty.append(el('strong','Пока нет открытых комнат'),el('p','Создай свою комнату — можно сразу поехать с ботами.'));list.append(empty);}
   for(const r of st.rooms){const item=el('div',undefined,'room-entry');let info=el('div');info.append(el('strong',r.name),el('span',routeName(r.config.route)+' · '+r.count+'/'+r.capacity+' игроков','small'));let join=btn(r.running?'Заезд идёт':r.count>=r.capacity?'Заполнена':'Войти',()=>run(async()=>{const generation=actionEpoch,chosen=await sig.join(r.id);if(generation!==actionEpoch)return;config=clean(chosen.config);notice='Подключение к организатору…';setScreen('room')}),'secondary');join.disabled=busy||r.running||r.count>=r.capacity;join.dataset.roomId=r.id;const map=routeArt[r.config?.route]?r.config.route:'desert';const thumb=artImage(map,'');thumb.className='room-thumb';item.append(thumb,info,join);list.append(item)}
   box.append(list);actions(box).append(disableWhileBusy(btn('Назад',goHome)),disableWhileBusy(btn('Обновить список',()=>run(async()=>{await sig.refresh();notice='Список обновлён'}))));
 }else{
   const count=st.host?1+status().connectedCount:status().connectedCount?room.members.length:1;
   box.append(el('h2',room.name),el('p','Игроков: '+room.members.length+' / '+room.capacity+' · '+(st.host?'Ты организатор':'Организатор: '+room.host.name)));
   const list=el('div',undefined,'roster');
   for(const m of room.members){const line=el('div',undefined,'player-status-row');const name=el('strong',m.name+(m.id===st.user.id?' · ты':''));const info=sig.connectionFor?.(m.id)||'unknown';let state=info==='self'?'Ты':info==='ready'?'Подключён':info==='waiting'?'Подключается':info==='disconnected'?'Отключился':'В комнате';if(m.id===room.host.id)state+=' · хост';const ping=el('span',pingForMember(m.id),'player-ping');ping.dataset.member=m.id;line.append(name,el('span',state,info==='ready'||info==='self'?'chip good':'chip'),ping);list.append(line)}
   box.append(list,el('div',st.host?'Подключено '+count+' из '+room.members.length+' · WebRTC':'Связь с хостом: '+(status().connectedCount?'установлена':'подключение…'),'notice'));
   if(st.host&&!peersCompatible())box.append(el('div','Ожидаем подтверждения версии игры от участников. Если сообщение не исчезнет, попроси их обновить страницу.','notice'));
   if(!st.host){box.append(el('p','Организатор выберет трассу и начнёт заезд для всех.'));if(hostVersion!==null&&hostVersion!==ROOM_PROTOCOL)box.append(el('div','У организатора другая версия игры. Обновите страницу и войдите в комнату снова.','notice'));}
 }
 statusLine(box,notice||st.notice);
}
function displayRows(box){
 if(!box)return;box.replaceChildren();
 const sorted=[...standings].sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||b.progress-a.progress||a.name.localeCompare(b.name));
 for(let i=0;i<sorted.length;i++){const r=sorted[i],line=el('div',undefined,'result-row');const rank=el('span',String(i+1),'rank');const name=el('strong',r.name+(r.me?' · ты':''));const time=r.finish==null?'На трассе':formatTime(r.finish);line.append(rank,name,el('span',time,r.finish==null?'chip':'chip good'));box.append(line);}
}
function formatTime(v){const t=Math.max(0,Number(v)||0);return Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'.'+Math.floor((t%1)*10)}
function render(){
 document.documentElement.dataset.joltLobby=JSON.stringify({screen,mode,phase,config});restoreSettings();root.replaceChildren();let wrap=el('div',undefined,'shell');root.append(wrap);
 let brand=el('div',undefined,'brand');const logo=el('span',undefined,'brand-logo');logo.append(el('i','','brand-icon'),el('b','DESERT ROSE'),el('small','DRIVE LAB'));brand.append(logo,el('small','RACING / 1.13','build-label'));wrap.append(brand);
 if(screen==='home'){
   wrap.classList.add('home-shell');const intro=el('div',undefined,'home-intro');intro.append(el('div','RALLY  /  OPEN ROAD  /  ONLINE','eyebrow'));const heading=el('h1',undefined,'home-title');heading.append(el('span','DESERT'),el('span','ROSE','title-hot'));intro.append(heading,el('p','Свободная дорога. Твоя машина. Твои правила.'));wrap.append(intro);
   const choices=el('div',undefined,'choices');
   for(const [id,title,sub,tag] of [['solo','Одиночная игра','Свободная езда или гонка против ботов.','ОФЛАЙН'],['online','Сетевая игра','Создай комнату или подключись к другу.','ОНЛАЙН']]){let b=btn('',()=>openRoom(id),'mode mode-'+id);b.append(el('span',tag,'tag'),el('strong',title),el('span',sub));choices.append(b)}
   wrap.append(choices);const foot=actions(wrap);foot.classList.add('home-footer');foot.append(btn('⚙  Управление и звук',setSettings,'quiet'),el('span','5 ЛОКАЦИЙ  ·  2 АВТОМОБИЛЯ','home-meta'));return;
 }
 if(screen==='connect'){
   wrap.append(el('h1','Сетевая игра'),el('p','Вход по имени, без кодов и паролей.'));
   let panel=el('div',undefined,'panel');if(!window.JoltSignal?.state().user)wrap.classList.add('narrow');wrap.append(panel);networkBox(panel);return;
 }
 if(screen==='settings'){
   wrap.classList.add('narrow');wrap.append(el('h1','Настройки'));
   let panel=el('div',undefined,'panel settings-panel');wrap.append(panel);
   const sound=el('section',undefined,'settings-card');sound.append(el('h2','Звук и музыка'));mountSetting('jolt-volume',sound);mountSetting('jolt-radio',sound);panel.append(sound);
   const controls=el('section',undefined,'settings-card');controls.append(el('h2','Управление'),el('p','WASD / RT, LT — вождение · Space / A — ручник · C / RB — камера · R, G / X — возврат на маршрут · Esc / Start — меню.'));
   if(window.JoltHaptics){const vibration=btn('Вибрация: '+(window.JoltHaptics.enabled()?'вкл.':'выкл.'),()=>{const on=window.JoltHaptics.setEnabled(!window.JoltHaptics.enabled());vibration.textContent='Вибрация: '+(on?'вкл.':'выкл.')});controls.append(vibration)}
   if(window.JoltDev?.enabled===true){mountSetting('powertrain-open',controls);mountSetting('jolt-live-status',controls);mountSetting('jolt-debug',controls);}panel.append(controls);actions(wrap).append(btn('Назад',()=>setScreen(settingsReturn),'primary'));return;
 }
 if(screen==='pause'){
   wrap.classList.add('narrow');wrap.append(el('h1',mode==='online'?'Меню заезда':'Пауза'),el('p',mode==='online'?'Соперники продолжают ехать, пока меню открыто.':'Текущий заезд остановлен.'));
   let a=actions(wrap);a.append(btn('Продолжить',()=>setScreen('play'),'primary'));
   if(mode==='solo'||isHost())a.append(disableWhileBusy(btn(mode==='online'?'Перезапустить для всех':'Перезапустить заезд',restart)),disableWhileBusy(btn(mode==='online'?'Вернуться в лобби':'Настроить новый заезд',openNextLobby)));
   if(finishShown)a.append(btn('Результаты',()=>setScreen('finish')));
   a.append(btn('Управление и звук',setSettings));if(!finishShown)a.append(btn('Вернуть машину на маршрут',()=>{window.JoltRoute?.requestRestore();setScreen('play')}));a.append(btn(mode==='online'?'Выйти из комнаты':'Главное меню',mode==='online'?()=>leaveToBrowser():goHome,'quiet'));return;
 }
 if(screen==='finish'){
   wrap.classList.add('narrow');wrap.append(el('h1','Финиш'),el('p',mode==='online'?'Результаты обновляются по мере финиша игроков.':'Результаты заезда.'));
   const rows=el('div',undefined,'panel results');rows.id='jolt-finish-rows';wrap.append(rows);displayRows(rows);
   const a=actions(wrap);
   if(mode==='solo'||isHost())a.append(disableWhileBusy(btn(mode==='online'?'Ещё заезд для всех':'Ещё заезд',restart,'primary')),disableWhileBusy(btn('Вернуться к настройкам',openNextLobby)));
   else wrap.append(el('p','Ждём нового заезда от организатора. Ничего перезагружать не нужно.','notice'));
   const watch=btn('Наблюдать за гонкой',()=>setScreen('spectate'));watch.id='jolt-watch-race';watch.disabled=!hasUnfinished();a.append(watch,btn(mode==='online'?'Выйти из комнаты':'Главное меню',mode==='online'?()=>leaveToBrowser():goHome,'quiet'));return;
 }
 if(screen==='prepare'){
   wrap.classList.add('narrow');wrap.append(el('h1','Подготовка заезда'),el('p',routeName(config.route)+' · '+nameFrom(cars,config.car)+(hasLaps()?' · Кругов: '+config.laps:'')));
   const status=el('div',undefined,'notice');status.id='jolt-prepare-status';wrap.append(status);
   if(mode==='online'){const panel=el('div',undefined,'panel');panel.append(el('h2','Готовность игроков'));const head=el('div',undefined,'player-status-row player-status-head');head.append(el('span','Игрок'),el('span','Статус'),el('span','Пинг'));const table=el('div',undefined,'roster');table.id='jolt-prepare-roster';panel.append(head,table);wrap.append(panel);}
   let row=actions(wrap);if(mode==='online'&&isHost()){const start=btn('Начать заезд',startPrepared,'primary');start.id='jolt-prepared-start';start.disabled=!allLoaded();row.append(start)}
   row.append(btn(mode==='online'&&!isHost()?'Выйти из комнаты':'Отменить и вернуться',mode==='online'&&!isHost()?()=>leaveToBrowser('Подключение отменено'):openNextLobby));prepareStatus();return;
 }
 wrap.append(el('h1',mode==='solo'?'Одиночная игра':'Сетевая комната'),el('p',mode==='solo'?'Настрой заезд перед стартом.':isHost()?'Выбери условия заезда. Можно стартовать и одному.':'Следующий заезд запустит организатор.'));
 const room=el('div',undefined,'room'),left=el('div',undefined,'panel'),right=el('div',undefined,'panel');room.append(left,right);wrap.append(room);
 left.append(el('h2','Настройки заезда'));left.classList.add('race-configuration');right.classList.add('room-sidebar');
 const editable=mode==='solo'||isHost(),f=el('div',undefined,'form');
 if(editable)f.append(visualPicker('Карта',routes,'route',busy||launching),visualPicker('Автомобиль',cars,'car',busy||launching),options('Физика',phy,'physics',busy||launching),options('Соперники (боты)',Array.from({length:8},(_,i)=>[String(i),i?String(i):'0 · без ботов']),'bots',busy||launching||!isRace()),options('Сложность',levels,'difficulty',busy||launching||!isRace()||!config.bots),options('Количество кругов',Array.from({length:10},(_,i)=>[String(i+1),String(i+1)]),'laps',busy||launching||!hasLaps()));
 else {f.append(visualPicker('Карта',routes,'route',true,true),visualPicker('Автомобиль',cars,'car',true,true));for(const [title,value] of [['Физика',nameFrom(phy,config.physics)],['Боты',isRace()?String(config.bots):'—'],['Сложность',nameFrom(levels,config.difficulty)],['Количество кругов',hasLaps()?String(config.laps):'—']]){const field=el('div',undefined,'readonly');field.append(el('span',title),el('strong',value));f.append(field)}}
 left.append(f);
 const a=actions(left);
 if(editable){let start=btn(mode==='online'?'Подготовить заезд':isRace()?'Начать заезд':'Начать свободную езду',()=>mode==='online'?hostLaunch():launch(config,'solo-'+Date.now()),'primary');start.id='jolt-room-start';start.disabled=!canStart();a.append(start)}
 else left.append(el('div',status().connectedCount?'Готов к старту · ждём организатора':'Подключаемся к хосту…','notice'));
 a.append(disableWhileBusy(btn('Назад',mode==='online'?()=>leaveToBrowser():goHome,'quiet')));
 if(!isRace())left.append(el('p','На этой карте свободная езда без ботов.'));
 if(mode==='online')networkBox(right);else{right.append(el('h2','Управление'),el('div','WASD / геймпад — вождение\nC / RB — камера\nR, G / X — возврат на маршрут\nEsc / Start — меню','notice'));actions(right).append(btn('Управление и звук',setSettings,'quiet'));statusLine(right,notice);}
}
function launch(cfg,id,players=[]){
 clearPrepare();window.JoltWorldEvents?.reset(id,mode==='online'?(isHost()?'host':'guest'):'none',data=>phase==='running'&&net()?.broadcast(data));
 window.JoltRemoteCars?.reset();slots=Array.isArray(players)?[...new Set(players.filter(x=>typeof x==='string'&&x!=='host'))].slice(0,4):[];departed.clear();rosterReady.clear();hostReady=false;
 config=clean(cfg);save();round=id;phase='prepare';window.JoltRadio?.setRoomRound?.(mode==='online'?id:null,isHost()?'host':'guest',data=>net()?.broadcast(data));localReady=false;raceRequested=false;ready.clear();remotes.clear();seqs.clear();localProgress=0;localFinish=null;netSeq=0;lastSentAt=0;finishShown=false;resetSpectator();standings=[];active=true;notice='Подготавливаем карту…';prepareSince=performance.now();setScreen('prepare');prepareTimer=setInterval(prepareStatus,1000);
 window.JoltRace.stop();window.JoltRace.setOptions?.({bots:isRace()&&!(mode==='online'&&isGuest())?config.bots:0,difficulty:config.difficulty,laps:hasLaps()?config.laps:1});
 if(window.JoltNative.enabled()!==(config.physics==='jolt'))document.querySelector('#jolt-native-mode')?.click();
 if(window.JoltVehicleSelect.current()!==config.car)window.JoltVehicleSelect.request(config.car);
 window.JoltRoute.request(config.route);
}
async function hostLaunch(){
 if(!isHost()||busy||launching)return;
 if(!canStart()){setStatus(peersCompatible()?'Дождись подключения всех участников':'Обновите игру до одинаковой версии');return}
 launching=true;const generation=++actionEpoch,signal=window.JoltSignal,room=signal?.state().room;
 notice='Готовим следующий заезд…';render();
 try{
   if(room){await signal.update(config);await signal.running(true);}
   if(generation!==actionEpoch||!isHost())return;
   const players=connected();const current=signal?.state().room;
   if(!peersCompatible()||current&&(signal.activeMembers?.()||current.members).length-1!==players.length){await signal.running(false);setStatus('Один из участников отключился. Проверь состав комнаты.');return}
   const id='r-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);
   net().broadcast({type:'prepare',protocol:ROOM_PROTOCOL,config,round:id,players});launch(config,id,players);
 }catch(e){if(generation===actionEpoch)setStatus(e.message||'Не удалось начать заезд')}
 finally{if(generation===actionEpoch){launching=false;if(screen!=='play')render()}}
}
async function openNextLobby(reason=''){
 if(launching||busy)return;
 if(mode==='online'&&!isHost())return;
 launching=true;const generation=++actionEpoch;
 try{
   if(mode==='online'){await window.JoltSignal?.running(false);if(generation!==actionEpoch)return;net().broadcast({type:'lobby',reason:typeof reason==='string'?reason:''});}
   resetRound();notice=typeof reason==='string'&&reason?reason:mode==='online'?'Комната снова открыта.':'Настрой следующий заезд.';setScreen('room');
 }catch(e){setStatus(e.message||'Не удалось вернуться в комнату')}
 finally{if(generation===actionEpoch){launching=false;render()}}
}
function restart(){if(launching||busy)return;if(mode==='online'){if(isHost())return hostLaunch();else setStatus('Новый заезд запустит организатор')}else return launch(config,'solo-'+Date.now())}
function begin(){if(phase!=='prepare')return;clearPrepare();phase='running';setScreen('play');window.JoltRadio?.startRoomRound?.()}
function startPrepared(){if(phase!=='prepare'||!allLoaded())return;net().broadcast({type:'go',round});begin()}
function tryGo(){if(mode==='online'&&isHost()&&phase==='prepare')syncPrepare()}
function afterRoute(route){
 if(phase!=='prepare'||localReady||route!==config.route||window.JoltRoute?.busy?.()||window.JoltVehicleSelect.current()!==config.car)return;
 if(isRace()&&!window.JoltRace.active()){if(!raceRequested){raceRequested=true;window.JoltRace.request()}return}
 localReady=true;notice='Трасса готова';if(mode==='solo'){begin();return}if(isGuest())net().broadcast({type:'ready',round});else tryGo();if(phase==='prepare'){notice='Ждём остальных участников…';prepareStatus();}
}
function routeFailed(message){
 if(phase!=='prepare')return;const msg='Не удалось подготовить заезд: '+String(message||'ошибка загрузки').slice(0,160);
 if(mode==='online'&&isHost()){openNextLobby(msg);return}
 if(mode==='online'&&isGuest())net().broadcast({type:'load-failed',round});
 resetRound();notice=msg;setScreen('room');
}
function netMessage(data,author){if(!data||typeof data!=='object')return;
 if(data.type==='radio-sync'){if(mode==='online'&&active&&data.round===round&&author==='host'&&isGuest())window.JoltRadio?.receiveRoomState?.(data,author);return;}
 if(data.type==='world-event'){if(mode==='online'&&phase==='running')window.JoltWorldEvents?.receive(data,author);return;}
 if(data.type==='lobby'&&author==='host'&&isGuest()){resetRound();notice=typeof data.reason==='string'&&data.reason?data.reason.slice(0,200):'Организатор вернулся в лобби';setScreen('room');return;}
 if(data.type==='compat'&&isHost()&&connected().includes(author)){peerVersions.set(author,typeof data.protocol==='string'?data.protocol.slice(0,60):'');if(screen==='room'&&!busy)render();return}
 if(data.type==='room'&&author==='host'&&isGuest()&&phase!=='running'){hostVersion=typeof data.protocol==='string'?data.protocol:'';net()?.broadcast({type:'compat',protocol:ROOM_PROTOCOL});config=clean(data.config);if(screen==='room')render()}
 if(data.type==='prepare'&&author==='host'&&isGuest()&&typeof data.round==='string'&&data.round!==round){
  if(data.protocol!==ROOM_PROTOCOL){leaveToBrowser('Версии игры различаются. Обновите страницу и подключитесь заново.');return}
  mode='online';launch(data.config,data.round,data.players)
 }
 if(data.type==='load-failed'&&isHost()&&phase==='prepare'&&data.round===round&&connected().includes(author)){openNextLobby('Не удалось загрузить карту у участника. Попробуй начать ещё раз.');return;}
 if(data.type==='ready'&&isHost()&&phase==='prepare'&&data.round===round&&slots.includes(author)&&!departed.has(author)&&connected().includes(author)){ready.add(author);syncPrepare()}
 if(data.type==='round-roster'&&author==='host'&&isGuest()&&data.round===round&&active){
  hostReady=!!data.loaded;rosterReady=new Set(Array.isArray(data.ready)?data.ready.filter(id=>slots.includes(id)):[]);
  if(Array.isArray(data.departed))for(const id of data.departed)if(slots.includes(id)&&id!==localId()){departed.add(id);remotes.delete(id);seqs.delete(id)}
  if(phase==='prepare')prepareStatus();
 }
 if(data.type==='go'&&author==='host'&&isGuest()&&data.round===round&&localReady)begin();
}
function validPose(p){return Array.isArray(p)&&p.length===5&&p.every(a=>Array.isArray(a)&&a.length===7&&a.every(Number.isFinite)&&Math.max(...a.slice(0,3).map(Math.abs))<100000&&Math.abs(Math.hypot(...a.slice(3))-1)<.25)}
function remoteState(data,author){if(mode!=='online'||!active||phase!=='running'||!roundParticipants().includes(author)||data?.round!==round||!Number.isInteger(data.seq)||data.seq<=(seqs.get(author)||-1)||!validPose(data.pose))return;seqs.set(author,data.seq);const now=performance.now();
 const update=(key,v,color,prog,finish)=>{const prev=remotes.get(key);remotes.set(key,{from:prev?.to||v,to:v,at:now,color,progress:Number.isFinite(prog)?prog:0,finish:Number.isFinite(finish)?finish:null,author})};
 update(author,data.pose,colors[Math.abs([...author].reduce((a,c)=>a+c.charCodeAt(0),0))%colors.length],data.progress,data.finish);
 if(author==='host'&&isGuest()&&Array.isArray(data.bots))for(const [i,b] of data.bots.slice(0,7).entries())if(validPose(b.pose))update('bot-'+i,b.pose,colors[i],b.progress,b.finish);
}
function mix(a,b,t){return a.map((old,i)=>{let next=b[i],sign=old.slice(3).reduce((sum,v,j)=>sum+v*next[j+3],0)<0?-1:1;let x=old.map((v,j)=>v+(next[j]*(j<3?1:sign)-v)*t),len=Math.hypot(...x.slice(3))||1;return x.map((v,j)=>j<3?v:v/len)})}
function remoteRacers(){if(mode!=='online'||!isHost()||phase!=='running')return[];const now=performance.now();return [...remotes].filter(([id,r])=>!id.startsWith('bot-')&&connected().includes(id)&&now-r.at<1000).map(([id,r])=>({id,pose:r.to,progress:r.progress,finish:r.finish}));}
function remotePoses(){if(mode!=='online'||!active||phase!=='running')return[];let now=performance.now(),out=[];for(const [id,r] of remotes){if(departed.has(id))continue;let t=Math.min(1,Math.max(0,(now-r.at)/85));if(Math.hypot(...r.to[0].slice(0,3).map((v,i)=>v-r.from[0][i]))>35)t=1;out.push({id,name:id.startsWith('bot-')?'Бот '+(+id.slice(4)+1):playerName(id),color:r.color,pose:mix(r.from,r.to,t),stale:now-r.at>3500,lastSeen:now-r.at})}return out}
function collectStandings(bots=[],now=performance.now()){
 const myName=mode==='online'?(window.JoltSignal?.state().user?.name||'Ты'):'Игрок';
 const networkRows=mode==='online'?[...remotes.entries()].filter(([id])=>!departed.has(id)).map(([id,r])=>({name:id.startsWith('bot-')?'Бот '+(+id.slice(4)+1):window.JoltSignal?.nameFor(id)||(id==='host'?'Организатор':'Игрок '+id.slice(-4)),progress:r.progress,finish:r.finish})):[];
 if(mode==='online')for(const id of roundParticipants())if(id!==localId()&&!remotes.has(id))networkRows.push({name:playerName(id),progress:0,finish:null});
 const ownBots=(mode==='solo'||isHost())?(bots||[]).map((b,i)=>({name:'Бот '+(i+1),progress:b.progress,finish:b.finish})):[];
 return [{name:myName,me:true,progress:localProgress,finish:localFinish},...networkRows,...ownBots].sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||b.progress-a.progress||a.name.localeCompare(b.name));
}
function finish(c){
 if(phase!=='running'||!active||finishShown||!isRace()||c?.playerFinish==null)return;
 localProgress=c.progress||0;localFinish=c.playerFinish;standings=collectStandings(c.cars);finishShown=true;setScreen(hasUnfinished()?'spectate':'finish');
}
function observeRace(bots=[],botFrames=[]){
 if(!finishShown||phase!=='running'||!active)return null;
 const now=performance.now();
 const local=(mode==='solo'||isHost())?botFrames.flatMap((f,i)=>{
   const b=bots[i],m=f?.body;if(!b||b.finish!=null||!m||m.length!==16)return[];
   return [{id:'bot-'+i,name:'Бот '+(i+1),x:Number(m[12]),y:Number(m[13]),z:Number(m[14]),yaw:Math.atan2(m[8],m[10]),stale:false}];
 }):[];
 const remote=mode==='online'?remotePoses().flatMap(r=>{
   const p=r.pose?.[0],info=remotes.get(r.id);if(!p||!info||info.finish!=null)return[];
   const [x,y,z,qx,qy,qz,qw]=p;return [{id:r.id,name:r.name,x,y,z,yaw:Math.atan2(2*(qx*qz+qw*qy),1-2*(qx*qx+qy*qy)),stale:r.stale}];
 }):[];
 spectatorRows=[...remote,...local].filter(r=>[r.x,r.y,r.z,r.yaw].every(Number.isFinite));
 const prev=spectatorId;if(!spectatorRows.some(r=>r.id===spectatorId))spectatorId=(spectatorRows.find(r=>!r.stale)||spectatorRows[0])?.id??null;
 if(now-lastResultRefresh>100||prev!==spectatorId){
  lastResultRefresh=now;standings=collectStandings(bots,now);
  if(screen==='finish'){displayRows(root.querySelector('#jolt-finish-rows'));const watch=root.querySelector('#jolt-watch-race');if(watch)watch.disabled=!hasUnfinished();}
  if(screen==='spectate'&&!hasUnfinished()){setScreen('finish');return null;}
 }
 if(screen==='spectate'&&(prev!==spectatorId||now-lastSpectatorUI>200)){lastSpectatorUI=now;refreshSpectatorUI();}
 return screen==='spectate'?spectatorRows.find(r=>r.id===spectatorId)||null:null;
}
function tickPose(pose,progress,finishTime,bots){
 if(mode!=='online'||!active||phase!=='running')return;let now=performance.now();localProgress=progress||0;localFinish=finishTime;if(now-lastSentAt<85)return;lastSentAt=now;const pack=a=>a.map(x=>Array.from(x,n=>+n.toFixed(5)));net().sendState({round,seq:++netSeq,pose:pack(pose),progress:localProgress,finish:localFinish,bots:isHost()?(bots||[]).map(b=>({...b,pose:pack(b.pose)})):undefined});
 standings=collectStandings(bots,now);document.documentElement.dataset.joltOnline=JSON.stringify({cars:standings.length,remote:remotes.size,round,progress:localProgress,finish:localFinish});
 online.textContent=(isRace()?'СЕТЕВОЙ ЗАЕЗД':'СВОБОДНАЯ ЕЗДА')+'\n'+standings.map((r,i)=>(isRace()?(i+1)+'. ':'')+r.name+(r.me?' · ты':'')+(r.finish!=null?' · '+formatTime(r.finish):'')+(Number.isFinite(window.JoltSocial?.pingForName?.(r.name))?' · '+Math.round(window.JoltSocial.pingForName(r.name))+' мс':'')).join('\n');
 if(screen==='finish')displayRows(root.querySelector('#jolt-finish-rows'));
 if(localFinish!=null&&!finishShown)finish({playerFinish:localFinish,progress:localProgress,cars:bots});
}
function gamepad(edges,nav){
 if(screen==='spectate'){if(edges[9]||edges[1])toggle();else if(edges[14])cycleSpectator(-1);else if(edges[15])cycleSpectator(1);return}
 if(screen==='play'){if(edges[9])toggle();return}if(edges[9]||edges[1]){toggle();return}
 let list=[...root.querySelectorAll('button:not(:disabled),select:not(:disabled),textarea:not([readonly]),input:not(:disabled):not([type=file])')].filter(e=>e.getAttribute('type')!=='hidden'&&!e.closest('[hidden]'));let n=nav>.55?1:nav<-.55?-1:0;let move=edges[12]?-1:edges[13]?1:n&&n!==navPrev?n:0;navPrev=n;if(move&&list.length){selected=(selected+move+list.length)%list.length;list[selected].focus()}if(!list.length)return;
 const e=list[selected%list.length],horizontal=edges[14]?-1:edges[15]?1:0;
 if(e.classList.contains('art-card')&&horizontal){const cards=list.filter(x=>x.dataset.picker===e.dataset.picker),i=cards.indexOf(e),next=cards[(i+horizontal+cards.length)%cards.length];if(next){selected=list.indexOf(next);next.focus();}return;}
 if(e.tagName==='SELECT'&&(horizontal||edges[0])){e.selectedIndex=(e.selectedIndex+(horizontal||1)+e.options.length)%e.options.length;e.dispatchEvent(new Event('change'));return}
 if(e.type==='range'&&horizontal){e.value=Math.max(+e.min,Math.min(+e.max,+e.value+horizontal*(+e.step||1)*5));e.dispatchEvent(new Event('input',{bubbles:true}));return}
 if(edges[0]){if(e.tagName==='BUTTON')e.click();else e.focus()}
}
window.addEventListener('keydown',e=>{
 if(e.target?.matches('textarea,input,select,[contenteditable=true]')||document.querySelector('dialog[open]'))return;
 if(e.code==='Escape'&&!e.repeat){e.stopImmediatePropagation();e.preventDefault();toggle();return}
 if(screen==='spectate'&&!e.repeat&&['ArrowLeft','ArrowRight','KeyA','KeyD'].includes(e.code)){e.stopImmediatePropagation();e.preventDefault();cycleSpectator(e.code==='ArrowLeft'||e.code==='KeyA'?-1:1);return}
 if(e.code==='KeyR'&&(screen==='play'||screen==='spectate')){e.stopImmediatePropagation();e.preventDefault();if(!e.repeat&&!finishShown)window.JoltRoute?.requestRestore();return}
 if(mode==='online'&&active&&['KeyF','KeyH','KeyP','KeyJ','KeyK','KeyT','KeyU'].includes(e.code)){e.stopImmediatePropagation();e.preventDefault()}
},true);
net()?.on('message',netMessage);net()?.on('state',remoteState);
net()?.on('status',state=>{
 document.documentElement.dataset.joltNet=JSON.stringify({role:state.role,connectedCount:state.connectedCount,state:state.state});
 const n=state.connectedCount||0,previous=connectedBefore,increased=n>previous;connectedBefore=n;
 if(state.role==='none'){peerVersions.clear();hostVersion=null;}
 else if(isHost()){const live=new Set(connected());for(const id of peerVersions.keys())if(!live.has(id))peerVersions.delete(id);}
 else if(increased&&isGuest())net()?.broadcast({type:'compat',protocol:ROOM_PROTOCOL});
 if(increased&&isHost()&&phase==='idle')syncRoom();
 if(mode==='online'&&(screen==='room'||screen==='connect')){
   setStatus(state.message||('Подключено: '+n));
   if(screen==='room'&&!busy)render();
 }
 if(mode==='online'&&active&&!isHost()&&previous>0&&n===0){leaveToBrowser('Связь с организатором потеряна. Войди снова, когда комната будет открыта.');return}
 if(mode==='online'&&active&&isHost())removeDepartedPeers();
 if(phase==='prepare'){if(mode==='online'&&n===0&&localReady&&!isHost()){notice='Связь потеряна. Вернись в список комнат.';prepareStatus()}else tryGo();}
});
window.JoltSignal?.on('rooms',()=>{if(mode==='online'&&screen==='connect'&&window.JoltSignal.state().user&&!window.JoltSignal.state().room&&!busy){const focused=document.activeElement?.dataset?.roomId,scroll=root.scrollTop;render();root.scrollTop=scroll;if(focused)Array.from(root.querySelectorAll('[data-room-id]')).find(x=>x.dataset.roomId===focused)?.focus({preventScroll:true});}});
window.JoltSignal?.on('roomsRefresh',updateRoomRefresh);
window.JoltSignal?.on('room',r=>{if(mode!=='online')return;if(!window.JoltSignal.state().host&&phase==='idle'&&hostVersion!==ROOM_PROTOCOL)config=clean({...r.config,laps:config.laps});if((screen==='room'||screen==='connect')&&!busy)render()});
window.JoltSignal?.on('roster',()=>{if(mode==='online'&&screen==='room'&&!busy)render();else if(screen==='prepare')prepareStatus()});
window.JoltSignal?.on('status',st=>{if(mode==='online'&&(screen==='room'||screen==='connect')){setStatus(st.notice);if(!st.user&&screen==='connect'&&!busy)render()}});
window.JoltSignal?.on('closed',message=>{if(mode==='online'){resetRound();notice=message;setScreen('connect')}});
function refreshRoster(){if(screen==='prepare'){prepareStatus();return}
 for(const node of root.querySelectorAll('.player-ping[data-member]'))if(node.dataset.member)node.textContent=pingForMember(node.dataset.member);
}
window.JoltLobby={toggle,refreshPrepare:prepareStatus,refreshRoster,backgroundActive:()=>mode==='online'&&active&&(phase==='prepare'||phase==='running'),paused:()=>screen!=='play'&&screen!=='prepare'&&screen!=='spectate'&&!(phase==='running'&&(mode==='online'||finishShown)),inputBlocked:()=>finishShown||screen!=='play'||!!document.hidden||!!window.JoltSocial?.isTyping?.(),finished:()=>finishShown,spectating:()=>screen==='spectate',observeRace,cycleSpectator,waiting:()=>phase==='prepare',afterRoute,routeFailed,restart,finish,remotePoses,remoteRacers,localId:()=>status().localId,host:isHost,tickPose,shouldSend:()=>mode==='online'&&phase==='running'&&performance.now()-lastSentAt>=85,online:()=>mode==='online'&&active,gamepad,settings:setSettings,screen:()=>screen,humanSlots:()=>mode==='online'?1+slots.length:1,slot:()=>isGuest()?Math.max(1,slots.indexOf(status().localId)+1):0};
setScreen('home');
})();
