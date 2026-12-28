/* Automatic lobby discovery / signaling. Only session metadata and SDP cross HTTPS.
 * Motion and control data still use the existing WebRTC data channels. */
(()=>{
'use strict';
const endpoint='https://game-signal.yasno.forum',net=()=>window.JoltNet;
let session=null,room=null,turn=null,rooms=[],cursor=0,timer=0,epoch=0,working=false,lastRooms=0,notice='',offerQueue=Promise.resolve(),peerIds=new Map(),peerNames=new Map();
const listeners=new Map();
function emit(type,data){for(const fn of listeners.get(type)||[])try{fn(data)}catch(e){console.error('Room callback',e)}}
const state=()=>({user:session?.user||null,room,rooms,host:!!room&&room.host.id===session?.user.id,notice});
function report(text){if(typeof text==='string')notice=text;emit('status',state())}
async function api(path,data,key=session?.token){
 const options={method:data===undefined?'GET':'POST',headers:{...(data===undefined?{}:{'Content-Type':'application/json'}),...(key?{Authorization:'Bearer '+key}:{})},cache:'no-store',...(data===undefined?{}:{body:JSON.stringify(data)})};
 const ac=new AbortController(),timeout=setTimeout(()=>ac.abort(),10000);options.signal=ac.signal;
 try{const response=await fetch(endpoint+path,options),x=await response.json();if(!response.ok)throw Error(x.error||'HTTP '+response.status);return x}
 catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('Сигнальный сервер недоступен. Проверь подключение.');throw e}finally{clearTimeout(timeout)}
}
function isHost(){return room?.host?.id===session?.user?.id}
function nameFor(id){if(id==='host')return room?.host?.name||'Организатор';return peerNames.get(id)||'Игрок '+String(id).slice(-4)}
function sendNames(){if(isHost())net()?.broadcast({type:'names',names:Object.fromEntries(peerNames)})}
function readOfferId(token){try{return JSON.parse(atob(token.slice(6).replace(/-/g,'+').replace(/_/g,'/'))).id}catch{return null}}
async function process(e){
 if(!session)return;
 if(e.type==='room'){if(!room||room.id===e.room.id){room=e.room;emit('room',room);report()};return}
 if(e.type==='closed'){room=null;turn=null;peerNames.clear();peerIds.clear();net()?.close();emit('closed',e.message||'Комната закрыта');report('Комната закрыта');return}
 if(e.type==='join'&&isHost()){
  const current=epoch,member=e.member;
  offerQueue=offerQueue.then(async()=>{if(current!==epoch||!isHost()||peerIds.has(member.id))return;let token=await net().createOffer({shareTurn:false});if(current!==epoch||!isHost())return;const peer=readOfferId(token);if(peer){peerIds.set(member.id,peer);peerNames.set(peer,member.name)}await api('/v1/signal',{to:member.id,kind:'offer',token});report('Подключается '+member.name)}).catch(e=>{report(e.message);});return
 }
 if(e.type==='leave'&&isHost()){const peer=peerIds.get(e.member.id);if(peer){net()?.disconnect(peer);peerIds.delete(e.member.id);peerNames.delete(peer);sendNames()}return}
 if(e.type==='signal'){
  if(e.kind==='offer'&&!isHost()&&room?.host?.id===e.from.id){
   const current=epoch;try{const answer=await net().acceptOffer(e.token,turn);if(current!==epoch||!session)return;await api('/v1/signal',{to:e.from.id,kind:'answer',token:answer});report('Соединяемся с '+e.from.name)}catch(e){report(e.message)}return;
  }
  if(e.kind==='answer'&&isHost()&&peerIds.has(e.from.id)){try{await net().acceptAnswer(e.token);sendNames();report('Соединяемся с '+e.from.name)}catch(e){report(e.message)}}
 }
}
async function refresh(){if(!session)return;const x=await api('/v1/rooms');let changed=JSON.stringify(rooms)!==JSON.stringify(x.rooms);rooms=x.rooms;if(changed)emit('rooms',rooms);return rooms}
async function poll(generation){if(generation!==epoch||!session)return;if(working){timer=setTimeout(()=>poll(generation),300);return}working=true;try{
 const data=await api('/v1/events?after='+cursor);if(generation!==epoch)return;
 for(const e of data.events){if(generation!==epoch)return;if(e.seq<=cursor)continue;cursor=e.seq;await process(e)}
 if(!room&&Date.now()-lastRooms>3000){lastRooms=Date.now();await refresh()}
 }catch(e){if(generation===epoch)report(e.message)}finally{working=false;if(generation===epoch&&session)timer=setTimeout(()=>poll(generation),1200)}}
async function login(name){if(session)return state();const x=await api('/v1/session',{name},null);session=x;cursor=0;lastRooms=0;room=null;epoch++;report('Подключено к серверу комнат');await refresh();timer=setTimeout(()=>poll(epoch),0);return state()}
async function create(config){if(!session)throw Error('Сначала введи имя');const x=await api('/v1/rooms',{name:'Комната '+session.user.name,config});room=x.room;turn=x.turn;peerNames.clear();peerIds.clear();net().host();net().configureTurn(turn);report('Комната открыта');emit('room',room);return room}
async function join(id){if(!session)throw Error('Сначала введи имя');const x=await api('/v1/rooms/'+encodeURIComponent(id)+'/join',{});room=x.room;turn=x.turn;peerIds.clear();peerNames.clear();report('Ожидаем соединение с организатором');emit('room',room);return room}
let updateSeq=0;
async function update(config){if(!isHost())return;const seq=++updateSeq,x=await api('/v1/rooms/'+room.id+'/update',{config});if(seq===updateSeq&&room?.id===x.room.id){room=x.room;report()}}
async function running(value){if(!isHost())return;const x=await api('/v1/rooms/'+room.id+'/state',{running:!!value});room=x.room;report()}
async function close(){const old=session;if(!old)return;epoch++;clearTimeout(timer);session=null;room=null;turn=null;rooms=[];cursor=0;peerNames.clear();peerIds.clear();notice='';net()?.close();try{await api('/v1/leave',{},old.token)}catch{}}
net()?.on('status',s=>{if(session&&room&&s.connectedCount>0){if(isHost())sendNames();report('Игроки подключены: '+(s.connectedCount+1))}});
net()?.on('message',(data,author)=>{if(data?.type!=='names'||author!=='host'||!data.names||isHost())return;for(const [id,n] of Object.entries(data.names).slice(0,4))if(/^[a-f0-9]{24}$/.test(id)&&typeof n==='string')peerNames.set(id,n.slice(0,24))});
window.addEventListener('pagehide',()=>{if(!session)return;fetch(endpoint+'/v1/leave',{method:'POST',keepalive:true,headers:{Authorization:'Bearer '+session.token,'Content-Type':'application/json'},body:'{}'}).catch(()=>{})});
window.JoltSignal={state,login,create,join,refresh,update,running,close,nameFor,on(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);return()=>listeners.get(type)?.delete(fn)}};
})();
