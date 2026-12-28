/* One entry point for solo rooms and direct WebRTC rooms. The game keeps its own fixed-step simulation. */
(()=>{
'use strict';
const q=new URLSearchParams(location.search);
if([...q.keys()].some(k=>k.endsWith('-test')||k.endsWith('-audit')||k==='stability-audit'))return;
const routes=[['track','Горное кольцо · 2,1 км'],['desert','Пустыня · рейд 30 км'],['highway','Шоссе · свободная езда'],['yard','Полигон · свободная езда']];
const cars=[['buggy','Раллийный багги'],['ferrari','Ferrari 458']];
const levels=[['easy','Новичок'],['sport','Спорт'],['pro','Профи']];
const phy=[['sport','Спорт · помощники'],['jolt','Jolt']];
const configDefault={route:'desert',car:'buggy',bots:3,difficulty:'sport',physics:'sport'};
const clean=(x={})=>({route:routes.some(a=>a[0]===x.route)?x.route:configDefault.route,car:cars.some(a=>a[0]===x.car)?x.car:configDefault.car,bots:Math.max(0,Math.min(7,Number.isFinite(+x.bots)?Math.floor(+x.bots):3)),difficulty:levels.some(a=>a[0]===x.difficulty)?x.difficulty:'sport',physics:x.physics==='jolt'?'jolt':'sport'});
let config=configDefault;try{config=clean(JSON.parse(localStorage.getItem('jolt-room-settings')||'{}'))}catch{}
let slots=[];
let mode='solo',screen='home',active=false,round='',phase='idle',localReady=false,raceRequested=false,ready=new Set(),localProgress=0,localFinish=null,netSeq=0,lastSentAt=0,selected=0,navPrev=0,settings=false,connectedBefore=0;
const remotes=new Map(),seqs=new Map(),colors=[[.92,.31,.16],[.27,.83,.68],[.65,.42,.95],[.94,.76,.25]];
const root=document.createElement('section');root.id='jolt-lobby';root.setAttribute('role','dialog');root.setAttribute('aria-label','Главное меню игры');
const menu=document.createElement('button');menu.id='jolt-menu-btn';menu.textContent='☰  Меню';menu.onclick=()=>toggle();
const online=document.createElement('aside');online.id='jolt-online-hud';online.hidden=true;
document.body.append(root,menu,online);document.body.classList.add('jolt-clean');
const el=(tag,txt,cls)=>{let n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
const btn=(txt,fn,cls)=>{let b=el('button',txt,cls);b.type='button';b.onclick=fn;return b};
const options=(title,choices,key,disabled=false)=>{let l=el('label',title),s=el('select');s.setAttribute('aria-label',title);s.disabled=disabled;choices.forEach(([id,label])=>{let o=el('option',label);o.value=id;s.append(o)});s.value=String(config[key]);s.onchange=()=>{config=clean({...config,[key]:key==='bots'?Number(s.value):s.value});save();if(key==='route'||key==='bots')render();if(mode==='online'&&isHost())syncRoom()};l.append(s);if(key==='route')l.className='wide';return l};
const save=()=>{try{localStorage.setItem('jolt-room-settings',JSON.stringify(config))}catch{}};
const net=()=>window.JoltNet;const status=()=>net()?.status()||{role:'none',connectedCount:0,peers:[],state:'none'};
const isHost=()=>status().role==='host',isGuest=()=>status().role==='guest';
const connected=()=>status().peers?.filter(p=>p.connected).map(p=>p.id)||[];
const isRace=()=>['track','desert'].includes(config.route);
const showAudio=(paused)=>{window.JoltAudio?.setPaused(paused);window.JoltRadio?.setPaused(paused);};
function setScreen(s){screen=s;root.hidden=s==='play';menu.hidden=s!=='play';document.body.classList.toggle('jolt-online',mode==='online'&&active);document.documentElement.dataset.joltLobby=JSON.stringify({screen,mode,phase,config});online.hidden=!(mode==='online'&&active);showAudio(s!=='play');if(s==='play')document.querySelector('#canvas')?.focus();else render()}
function goHome(){window.JoltSignal?.close();net()?.close();active=false;mode='solo';phase='idle';remotes.clear();seqs.clear();window.JoltRace?.stop();setScreen('home')}
function toggle(){if(screen==='play'){settings=false;document.body.classList.remove('jolt-show-settings');setScreen('pause')}else if(screen==='pause')setScreen('play');else if(screen==='room'||screen==='connect'||screen==='prepare')goHome()}
let tokenText='',answerText='',notice='',busy=false,turnText='',turnConfigured=false;
function setStatus(text){notice=text;const n=root.querySelector('.connection');if(n)n.textContent=text}
function copy(s){if(!s){setStatus('Сначала создай код');return}if(!navigator.clipboard){setStatus('Выдели и скопируй код вручную');return}navigator.clipboard.writeText(s).then(()=>setStatus('Код скопирован')).catch(()=>{setStatus('Выдели и скопируй код вручную')})}
function editToken(field,assign){field.oninput=()=>assign(field.value);field.addEventListener('paste',e=>{const t=e.clipboardData?.getData('text/plain');if(t){e.preventDefault();field.value=t.trim();assign(field.value)}});return btn('Вставить из буфера',async()=>{try{field.value=(await navigator.clipboard.readText()).trim();assign(field.value);setStatus('Код вставлен')}catch{field.focus();setStatus('Вставь код через Ctrl+V')}})}
// The game input listener must never consume editing shortcuts inside a lobby form.
for(const type of ['keydown','keyup','keypress'])window.addEventListener(type,e=>{if(e.target?.matches?.('#jolt-lobby textarea, #jolt-lobby select, #jolt-lobby input'))e.stopImmediatePropagation()},true);
async function run(fn){if(busy)return;busy=true;setStatus('Устанавливаю соединение…');try{await fn()}catch(err){setStatus('Соединение: '+(err?.message||String(err)))}finally{busy=false}}
function syncRoom(){if(isHost()){net()?.broadcast({type:'room',config});window.JoltSignal?.update(config).catch(e=>setStatus(e.message))}}
function openRoom(t){mode=t;screen=t==='solo'?'room':'connect';tokenText=answerText=notice=turnText='';turnConfigured=false;render();showAudio(true)}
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
function networkBox(box){
 const sig=window.JoltSignal;if(!sig)return manualNetworkBox(box);
 const st=sig.state(),room=st.room;
 box.append(el('h2','Комнаты онлайн'));
 if(!st.user){
   box.append(el('p','Введи имя игрока, чтобы создать комнату или присоединиться к другой.'));
   const f=el('input');f.type='text';f.maxLength=24;f.value=username;f.placeholder='Твоё имя';f.setAttribute('aria-label','Имя игрока');f.style='display:block;width:100%;margin-bottom:12px;padding:12px;border:1px solid #53656e;border-radius:8px;background:#25343b;color:white;font:16px system-ui';f.oninput=()=>username=f.value;
   const enter=()=>run(async()=>{if(username.trim().length<2)throw Error('Введи имя от 2 символов');await sig.login(username.trim());try{localStorage.setItem('jolt-player-name',username.trim())}catch{};notice='Выбери комнату';render()});
   f.addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault();enter()}});box.append(f,btn('Продолжить',enter,'primary'));
 }else if(!room){
   box.append(el('p','Игрок: '+st.user.name),btn('Создать комнату',()=>run(async()=>{await sig.create(config);notice='Комната открыта. Другие игроки могут войти.';setScreen('room')}),'primary'));
   const list=el('div',undefined,'room-list');
   if(!st.rooms.length)list.append(el('p','Открытых комнат пока нет. Создай свою.'));
   for(const r of st.rooms){const item=el('div',undefined,'room-entry');item.style='display:flex;gap:12px;align-items:center;justify-content:space-between;border-top:1px solid #43515a;padding:12px 0';let info=el('div');info.append(el('strong',r.name),el('div',r.host.name+' · '+r.count+'/'+r.capacity+' · '+(routes.find(x=>x[0]===r.config.route)?.[1]||r.config.route)));info.lastChild.style='font-size:13px;color:#b4c1c7';let join=btn(r.running?'Заезд идёт':'Войти',()=>run(async()=>{const chosen=await sig.join(r.id);config=clean(chosen.config);setScreen('room')}));join.disabled=r.running||r.count>=r.capacity;item.append(info,join);list.append(item)}
   box.append(list,btn('Обновить список',()=>run(async()=>{await sig.refresh();render()})));
 }else{
   box.append(el('h2',room.name),el('p',room.members.length+'/'+room.capacity+' игроков · '+(st.host?'Ты организатор':'Организатор: '+room.host.name)));
   const list=el('div');
   for(const m of room.members){const line=el('div',m.name+(m.id===room.host.id?' · организатор':m.id===st.user.id?' · ты':''));line.style='padding:8px 0;border-top:1px solid #45535c';list.append(line)}
   box.append(list,el('div','P2P подключено: '+status().connectedCount+' · TURN используется автоматически при необходимости.','notice'));
   if(!st.host)box.append(el('p','Настройки гонки и старт выбирает организатор.'));
 }
 box.append(el('div',notice||st.notice||'Подключение без обмена кодами','connection'));
}
function render(){
 root.replaceChildren();let wrap=el('div',undefined,'shell');root.append(wrap);let brand=el('div',undefined,'brand');brand.append(el('span','JOLT DRIVE LAB'),el('small','RACING / 0.88'));wrap.append(brand);
 if(screen==='home'){wrap.append(el('h1','Выбери режим'),el('p','Свободная дорога. Твоя машина. Твои правила.'));const choices=el('div',undefined,'choices');
  for(const [id,title,sub,tag] of [['solo','Одиночная игра','Свободная езда или гонка против ботов.','ОФЛАЙН'],['online','Сетевая игра','Создай комнату или подключись к другу.','P2P / WEBRTC']]){let b=btn('',()=>openRoom(id),'mode');b.append(el('span',tag,'tag'),el('strong',title),el('span',sub));choices.append(b)}wrap.append(choices);return
 }
 if(screen==='pause'){wrap.classList.add('narrow');wrap.append(el('h1','Пауза'),el('p','Текущий заезд'));let a=el('div',undefined,'actions');a.append(btn('Продолжить',()=>setScreen('play'),'primary'),btn('Перезапустить заезд',()=>restart()),btn(mode==='online'&&isHost()?'Вернуться в лобби':'Настройки комнаты',()=>openNextLobby()),btn('Управление и звук',()=>{settings=true;document.body.classList.add('jolt-show-settings');setScreen('play')}),btn('Главное меню',goHome));wrap.append(a);return}
 if(screen==='prepare'){wrap.classList.add('narrow');wrap.append(el('h1','Подготовка заезда'),el('p',notice||'Загружаем трассу и автомобили…'),el('div','Участники готовы: '+(ready.size+(localReady?1:0)),'notice'),btn('Отменить и выйти',goHome));return}
 wrap.append(el('h1',mode==='solo'?'Одиночная комната':'Сетевая комната'),el('p',mode==='solo'?'Настрой заезд перед стартом.':'Сначала подключи участников, затем запускай общий заезд.'));
 const room=el('div',undefined,'room'),left=el('div',undefined,'panel'),right=el('div',undefined,'panel');room.append(left,right);wrap.append(room);
 left.append(el('h2','Настройки заезда'));let f=el('div',undefined,'form'),disable=mode==='online'&&!isHost();f.append(options('Карта',routes,'route',disable),options('Автомобиль',cars,'car',disable),options('Физика',phy,'physics',disable),options('Соперники (боты)',Array.from({length:8},(_,i)=>[String(i),i?String(i):'0 · без ботов']),'bots',disable||!isRace()),options('Сложность',levels,'difficulty',disable||!isRace()||!config.bots));left.append(f);
 const a=el('div',undefined,'actions');a.append(btn('Назад',active?()=>setScreen('pause'):goHome));let start=btn(active?'Перезапустить':'Начать заезд',()=>mode==='online'?hostLaunch():launch(config,'solo-'+Date.now()),'primary');start.id='jolt-room-start';start.disabled=disable||mode==='online'&&!!window.JoltSignal?.state().room&&(window.JoltSignal.state().room.members.length-1!==status().connectedCount);a.append(start);left.append(a);
 if(!isRace())left.append(el('p','На шоссе и полигоне доступны свободные заезды без ботов.'));
 if(mode==='online')networkBox(right);else{right.append(el('h2','Правила'),el('p','Выбирай любую из двух машин. Настройки сохраняются между запусками.'),el('div','WASD / геймпад — вождение\nC / RB — камера\nG / X — возврат на маршрут\nEsc / Start — меню','notice'));}
}
function launch(cfg,id,players=[]){
 slots=Array.isArray(players)?players.slice(0,4):[];
 config=clean(cfg);save();round=id;phase='prepare';localReady=false;raceRequested=false;ready.clear();remotes.clear();seqs.clear();localProgress=0;localFinish=null;netSeq=0;lastSentAt=0;active=true;notice='Подготавливаем карту…';setScreen('prepare');
 window.JoltRace.stop();window.JoltRace.setOptions?.({bots:isRace()&&!(mode==='online'&&isGuest())?config.bots:0,difficulty:config.difficulty});
 if(window.JoltNative.enabled()!==(config.physics==='jolt'))document.querySelector('#jolt-native-mode')?.click();
 if(window.JoltVehicleSelect.current()!==config.car)window.JoltVehicleSelect.request(config.car);
 window.JoltRoute.request(config.route);
}
async function hostLaunch(){if(!isHost())return;const signal=window.JoltSignal,room=signal?.state().room;if(room&&room.members.length-1!==status().connectedCount){setStatus('Дождись подключения всех участников');return}if(room)try{await signal.running(true)}catch(e){setStatus(e.message);return}const id='r-'+Date.now()+'-'+Math.random().toString(36).slice(2,8);const players=connected();net().broadcast({type:'prepare',config,round:id,players});launch(config,id,players)}
async function openNextLobby(){if(mode==='online'&&isHost()){try{await window.JoltSignal?.running(false)}catch(e){setStatus(e.message);return}net().broadcast({type:'lobby'});phase='idle';active=false;remotes.clear();seqs.clear();window.JoltRace?.stop()}setScreen('room')}
function restart(){if(mode==='online'){if(isHost())hostLaunch();else{setScreen('play');setStatus('Перезапуск выполняет организатор комнаты.')}}else launch(config,'solo-'+Date.now())}
function begin(){if(phase!=='prepare')return;phase='running';setScreen('play')}
function tryGo(){if(mode!=='online'||!isHost()||!localReady)return;const ids=connected();if(ids.every(id=>ready.has(id))){net().broadcast({type:'go',round});begin()}}
function afterRoute(route){
 if(phase!=='prepare'||localReady||route!==config.route||window.JoltVehicleSelect.current()!==config.car)return;
 if(isRace()&&!window.JoltRace.active()){if(!raceRequested){raceRequested=true;window.JoltRace.request()}return}
 localReady=true;notice='Трасса готова';if(mode==='solo'){begin();return}if(isGuest())net().broadcast({type:'ready',round});else tryGo();if(phase==='prepare'){notice='Ждём остальных участников…';render()}
}
function netMessage(data,author){if(!data||typeof data!=='object')return;
 if(data.type==='lobby'&&author==='host'&&isGuest()){phase='idle';active=false;remotes.clear();seqs.clear();window.JoltRace?.stop();setScreen('room');return;}
 if(data.type==='room'&&author==='host'&&isGuest()&&phase!=='running'){config=clean(data.config);if(screen==='room')render()}
 if(data.type==='prepare'&&author==='host'&&isGuest()&&typeof data.round==='string'){mode='online';launch(data.config,data.round,data.players)}
 if(data.type==='ready'&&isHost()&&phase==='prepare'&&data.round===round&&connected().includes(author)){ready.add(author);tryGo();if(phase==='prepare')render()}
 if(data.type==='go'&&author==='host'&&isGuest()&&data.round===round&&localReady)begin();
}
function validPose(p){return Array.isArray(p)&&p.length===5&&p.every(a=>Array.isArray(a)&&a.length===7&&a.every(Number.isFinite)&&Math.max(...a.slice(0,3).map(Math.abs))<100000&&Math.abs(Math.hypot(...a.slice(3))-1)<.25)}
function remoteState(data,author){if(mode!=='online'||!active||data?.round!==round||!Number.isInteger(data.seq)||data.seq<=(seqs.get(author)||-1)||!validPose(data.pose))return;seqs.set(author,data.seq);const now=performance.now();
 const update=(key,v,color,prog,finish)=>{const prev=remotes.get(key);remotes.set(key,{from:prev?.to||v,to:v,at:now,color,progress:Number.isFinite(prog)?prog:0,finish:Number.isFinite(finish)?finish:null,author})};
 update(author,data.pose,colors[Math.abs([...author].reduce((a,c)=>a+c.charCodeAt(0),0))%colors.length],data.progress,data.finish);
 if(author==='host'&&isGuest()&&Array.isArray(data.bots))for(const [i,b] of data.bots.slice(0,7).entries())if(validPose(b.pose))update('bot-'+i,b.pose,colors[i],b.progress,b.finish);
}
function mix(a,b,t){return a.map((old,i)=>{let next=b[i],sign=old.slice(3).reduce((sum,v,j)=>sum+v*next[j+3],0)<0?-1:1;let x=old.map((v,j)=>v+(next[j]*(j<3?1:sign)-v)*t),len=Math.hypot(...x.slice(3))||1;return x.map((v,j)=>j<3?v:v/len)})}
function remotePoses(){if(mode!=='online'||!active||phase!=='running')return[];let now=performance.now(),out=[];for(const [id,r] of remotes){if(now-r.at>3500)continue;let t=Math.min(1,Math.max(0,(now-r.at)/85));if(Math.hypot(...r.to[0].slice(0,3).map((v,i)=>v-r.from[0][i]))>35)t=1;out.push({id,color:r.color,pose:mix(r.from,r.to,t)})}return out}
function tickPose(pose,progress,finish,bots){if(mode!=='online'||!active||phase!=='running')return;let now=performance.now();localProgress=progress||0;localFinish=finish;if(now-lastSentAt<85)return;lastSentAt=now;const pack=a=>a.map(x=>Array.from(x,n=>+n.toFixed(5)));net().sendState({round,seq:++netSeq,pose:pack(pose),progress:localProgress,finish:localFinish,bots:isHost()?(bots||[]).map(b=>({...b,pose:pack(b.pose)})):undefined});
 const rows=[{name:window.JoltSignal?.state().user?.name||'Ты',progress:localProgress,finish:localFinish},...Array.from(remotes.entries()).filter(([,r])=>now-r.at<3500).map(([id,r])=>({name:id.startsWith('bot-')?'Бот '+(+id.slice(4)+1):window.JoltSignal?.nameFor(id)||(id==='host'?'Организатор':'Игрок '+id.slice(-4)),progress:r.progress,finish:r.finish})),...(isHost()?(bots||[]).map((b,i)=>({name:'Бот '+(i+1),progress:b.progress,finish:b.finish})):[])];rows.sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||b.progress-a.progress);document.documentElement.dataset.joltOnline=JSON.stringify({cars:rows.length,remote:remotes.size,round,progress:localProgress});online.textContent='СЕТЕВОЙ ЗАЕЗД\n'+rows.map((r,i)=>(i+1)+'. '+r.name+(r.finish!=null?' · финиш':'')).join('\n');
}
function gamepad(edges,nav){if(screen==='play'){if(edges[9])toggle();return}if(edges[9]||edges[1]){toggle();return}let list=[...root.querySelectorAll('button:not(:disabled),select:not(:disabled),textarea:not([readonly]),input:not(:disabled)')];let n=nav>.55?1:nav<-.55?-1:0;let move=edges[12]?-1:edges[13]?1:n&&n!==navPrev?n:0;navPrev=n;if(move&&list.length){selected=(selected+move+list.length)%list.length;list[selected].focus()}if(edges[0]&&list.length){let e=list[selected%list.length];if(e.tagName==='BUTTON')e.click();else if(e.tagName==='SELECT'){e.selectedIndex=(e.selectedIndex+1)%e.options.length;e.dispatchEvent(new Event('change'))}else e.focus()}}
document.addEventListener('keydown',e=>{if(e.code==='Escape'&&!e.repeat&&!e.target?.matches('textarea')){e.preventDefault();toggle()}});window.addEventListener('keydown',e=>{if(mode==='online'&&active&&['KeyF','KeyH','KeyP','KeyJ','KeyR','KeyT','KeyU'].includes(e.code)&&!e.target?.matches('textarea,input,select')){e.stopImmediatePropagation();e.preventDefault()}},true);
net()?.on('message',netMessage);net()?.on('state',remoteState);net()?.on('status',state=>{document.documentElement.dataset.joltNet=JSON.stringify({role:state.role,connectedCount:state.connectedCount,state:state.state});const n=state.connectedCount||0;const increased=n>connectedBefore;if(increased&&isHost())syncRoom();connectedBefore=n;if(mode==='online'&&(screen==='room'||screen==='connect')){setStatus(state.message||('Подключено: '+n));const start=root.querySelector('#jolt-room-start');if(start&&isHost())start.disabled=!!window.JoltSignal?.state().room&&(window.JoltSignal.state().room.members.length-1!==n);const count=root.querySelector('#jolt-connected-count');if(count)count.textContent='Подключено игроков: '+(1+n)+' из 5';const text=root.querySelector('.connection');if(text&&increased&&isHost()&&!busy){notice='Подключено гостей: '+n;render()}}if(phase==='prepare'){if(mode==='online'&&n===0&&localReady&&!isHost()){notice='Связь потеряна. Выйди и создай новое приглашение.';render()}else tryGo()}});
window.JoltSignal?.on('rooms',()=>{if(mode==='online'&&screen==='connect'&&window.JoltSignal.state().user)render()});
window.JoltSignal?.on('room',r=>{if(mode!=='online')return;if(!window.JoltSignal.state().host&&phase!=='running')config=clean(r.config);if(screen==='room'||screen==='connect')render()});
window.JoltSignal?.on('status',st=>{if(mode==='online'){setStatus(st.notice);if(!st.user&&screen==='connect')render()}});
window.JoltSignal?.on('closed',message=>{if(mode==='online'){active=false;phase='idle';remotes.clear();seqs.clear();window.JoltRace?.stop();notice=message;setScreen('connect')}});
window.JoltLobby={toggle,paused:()=>screen!=='play'&&screen!=='prepare'&&!(mode==='online'&&phase==='running'),inputBlocked:()=>screen!=='play',waiting:()=>phase==='prepare',afterRoute,restart,remotePoses,tickPose,shouldSend:()=>mode==='online'&&phase==='running'&&performance.now()-lastSentAt>=85,online:()=>mode==='online'&&active,gamepad,screen:()=>screen,slot:()=>isGuest()?Math.max(1,slots.indexOf(status().localId)+1):0};
setScreen('home');
})();
