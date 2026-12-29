/* Automatic lobby discovery / signaling. Only session metadata and SDP cross HTTPS.
 * Motion and control data still use the existing WebRTC data channels. */
(()=>{
'use strict';
const endpoint='https://game-signal.yasno.forum',net=()=>window.JoltNet;
let session=null,room=null,turn=null,rooms=[],cursor=0,timer=0,epoch=0,working=false,roomsTimer=0,roomsJob=null,roomsUpdatedAt=0,notice='',joinTimer=0,offerQueue=Promise.resolve(),peerIds=new Map(),peerNames=new Map(),everConnected=new Set(),disconnectedMembers=new Set(),remoteConnections=new Map();
const listeners=new Map();
function emit(type,data){for(const fn of listeners.get(type)||[])try{fn(data)}catch(e){console.error('Room callback',e)}}
const state=()=>({user:session?.user||null,room,rooms,roomsUpdatedAt,host:!!room&&room.host.id===session?.user.id,notice});
function report(text){if(typeof text==='string')notice=text;emit('status',state())}
async function api(path,data,key=session?.token){
 const options={method:data===undefined?'GET':'POST',headers:{...(data===undefined?{}:{'Content-Type':'application/json'}),...(key?{Authorization:'Bearer '+key}:{})},cache:'no-store',...(data===undefined?{}:{body:JSON.stringify(data)})};
 const ac=new AbortController(),timeout=setTimeout(()=>ac.abort(),10000);options.signal=ac.signal;
 try{const response=await fetch(endpoint+path,options),x=await response.json();if(!response.ok)throw Error(x.error||'HTTP '+response.status);return x}
 catch(e){if(e.name==='AbortError'||e instanceof TypeError)throw Error('Сигнальный сервер недоступен. Проверь подключение.');throw e}finally{clearTimeout(timeout)}
}
function isHost(){return room?.host?.id===session?.user?.id}
function clearJoinTimer(){clearTimeout(joinTimer);joinTimer=0}
async function failJoin(message,generation=epoch){
 if(generation!==epoch||!session||!room||isHost())return;
 // An unsuccessful ICE negotiation must not leave a phantom member blocking the organizer.
 await leaveRoom();if(epoch!==generation+1||!session||room)return;report(message);emit('closed',message);
}
function nameFor(id){if(id==='host')return room?.host?.name||'Организатор';return peerNames.get(id)||'Игрок '+String(id).slice(-4)}
function peerForMember(id){
 if(id===session?.user?.id)return net()?.status?.().localId??null;
 if(id===room?.host?.id)return 'host';
 return peerIds.get(id)||null;
}
function activeMembers(){return room?.members?.filter(m=>!disconnectedMembers.has(m.id))||[]}
function clearPeers(){peerNames.clear();peerIds.clear();everConnected.clear();disconnectedMembers.clear();remoteConnections.clear()}
function sendNames(){if(isHost()){
 const peers=net()?.status?.().peers||[];
 const states={};
 for(const [id,peer] of peerIds){let p=peers.find(x=>x.id===peer);states[id]=disconnectedMembers.has(id)?'disconnected':p?.connected?'ready':'waiting';}
 net()?.broadcast({type:'names',names:Object.fromEntries(peerNames),members:Object.fromEntries(peerIds),connections:states})
}}
function readOfferId(token){try{return JSON.parse(atob(token.slice(6).replace(/-/g,'+').replace(/_/g,'/'))).id}catch{return null}}
async function process(e){
 if(!session)return;
 if(e.type==='room'){if(room&&room.id===e.room.id){room=e.room;emit('room',room);report()};return}
 if(e.type==='closed'){if(!room)return;clearJoinTimer();room=null;turn=null;clearPeers();net()?.close();startRoomsRefresh();refresh().catch(()=>{});emit('closed',e.message||'Комната закрыта');report('Комната закрыта');return}
 if(e.type==='join'&&isHost()){
  const current=epoch,member=e.member;
  offerQueue=offerQueue.then(async()=>{if(current!==epoch||!isHost()||peerIds.has(member.id))return;let token=await net().createOffer({shareTurn:false});if(current!==epoch||!isHost())return;const peer=readOfferId(token);if(peer){peerIds.set(member.id,peer);peerNames.set(peer,member.name)}await api('/v1/signal',{to:member.id,kind:'offer',token});report('Подключается '+member.name)}).catch(e=>{report(e.message);});return
 }
 if(e.type==='leave'&&isHost()){const peer=peerIds.get(e.member.id);if(peer){net()?.disconnect(peer);peerIds.delete(e.member.id);peerNames.delete(peer);everConnected.delete(peer);disconnectedMembers.delete(e.member.id);sendNames()}return}
 if(e.type==='signal'){
  if(e.kind==='offer'&&!isHost()&&room?.host?.id===e.from.id){
   const current=epoch;try{const answer=await net().acceptOffer(e.token,turn);if(current!==epoch||!session)return;await api('/v1/signal',{to:e.from.id,kind:'answer',token:answer});report('Соединяемся с '+e.from.name)}catch(e){await failJoin(e.message,current)}return;
  }
  if(e.kind==='answer'&&isHost()&&peerIds.has(e.from.id)){try{await net().acceptAnswer(e.token);sendNames();report('Соединяемся с '+e.from.name)}catch(e){report(e.message)}}
 }
}
// Discover rooms on a dedicated three-second cadence. Event signaling keeps its
// original cadence; an in-flight list request is shared with manual refresh.
const ROOM_REFRESH_MS=3000;
function stopRoomsRefresh(){clearInterval(roomsTimer);roomsTimer=0;}
function startRoomsRefresh(){stopRoomsRefresh();if(!session||room)return;const generation=epoch;
 roomsTimer=setInterval(()=>{if(generation!==epoch||!session||room){stopRoomsRefresh();return;}refresh().catch(e=>{if(generation===epoch&&!room)report(e.message)});},ROOM_REFRESH_MS);
}
function refresh(){if(!session)return Promise.resolve([]);const generation=epoch,owner=session;
 if(roomsJob?.generation===generation)return roomsJob.promise;
 const promise=api('/v1/rooms',undefined,owner.token).then(x=>{if(generation!==epoch||session!==owner)return rooms;
   const next=Array.isArray(x.rooms)?x.rooms:[],changed=JSON.stringify(rooms)!==JSON.stringify(next);rooms=next;roomsUpdatedAt=Date.now();
   if(changed)emit('rooms',rooms);emit('roomsRefresh',roomsUpdatedAt);return rooms;
 }).finally(()=>{if(roomsJob?.promise===promise)roomsJob=null});
 roomsJob={generation,promise};return promise;
}
async function poll(generation){if(generation!==epoch||!session)return;if(working){timer=setTimeout(()=>poll(generation),300);return}working=true;try{
 const data=await api('/v1/events?after='+cursor);if(generation!==epoch)return;
 for(const e of data.events){if(generation!==epoch)return;if(e.seq<=cursor)continue;cursor=e.seq;await process(e)}

 }catch(e){if(generation===epoch)report(e.message)}finally{working=false;if(generation===epoch&&session)timer=setTimeout(()=>poll(generation),1200)}}
async function login(name){if(session)return state();const x=await api('/v1/session',{name},null);session=x;cursor=0;roomsUpdatedAt=0;room=null;epoch++;report('Подключено к серверу комнат');try{await refresh()}catch(e){report(e.message)}startRoomsRefresh();timer=setTimeout(()=>poll(epoch),0);return state()}
async function create(config){if(!session)throw Error('Сначала введи имя');const x=await api('/v1/rooms',{name:'Комната '+session.user.name,config});room=x.room;stopRoomsRefresh();turn=x.turn;clearPeers();net().host();net().configureTurn(turn);report('Комната открыта');emit('room',room);return room}
async function join(id){if(!session)throw Error('Сначала введи имя');const x=await api('/v1/rooms/'+encodeURIComponent(id)+'/join',{});room=x.room;stopRoomsRefresh();turn=x.turn;clearPeers();report('Ожидаем соединение с организатором');emit('room',room);clearJoinTimer();const generation=epoch;joinTimer=setTimeout(()=>{if(net()?.status?.().connectedCount>0)return;failJoin('Не удалось подключиться к организатору за 45 секунд. Можно попробовать ещё раз.',generation)},45000);return room}
let updateSeq=0,updateTail=Promise.resolve();
async function update(config){
 if(!isHost())return;const seq=++updateSeq,id=room.id,generation=epoch;
 const task=updateTail.catch(()=>{}).then(async()=>{if(generation!==epoch||room?.id!==id||!isHost())return;const x=await api('/v1/rooms/'+id+'/update',{config});if(generation===epoch&&seq===updateSeq&&room?.id===x.room.id){room=x.room;report()}});updateTail=task;return task;
}
async function running(value){if(!isHost())return;const x=await api('/v1/rooms/'+room.id+'/state',{running:!!value});room=x.room;report()}
async function leaveRoom(){
 const old=session;clearJoinTimer();if(!old)return;const generation=++epoch;clearTimeout(timer);stopRoomsRefresh();room=null;turn=null;clearPeers();notice='';net()?.close();
 try{
   await api('/v1/leave',{},old.token);
   // Ignore queued notifications from the previous room, but retain the authenticated nickname.
   const x=await api('/v1/events?after='+cursor,undefined,old.token);
   if(generation!==epoch||session!==old)return;cursor=Math.max(cursor,Number(x.seq)||0);await refresh();
 }catch(e){if(generation===epoch)report(e.message)}
 finally{if(generation===epoch&&session===old){startRoomsRefresh();timer=setTimeout(()=>poll(generation),0)}}
}
function connectionFor(id){
 if(!room)return 'waiting';
 if(id===session?.user?.id)return 'self';
 if(isHost()){if(disconnectedMembers.has(id))return 'disconnected';const peer=peerIds.get(id);return peer&&net()?.status?.().peers?.some(p=>p.id===peer&&p.connected)?'ready':'waiting';}
 if(id===room.host.id)return net()?.status?.().connectedCount>0?'ready':'waiting';
 return remoteConnections.get(id)||'unknown';
}
async function close(){const old=session;clearJoinTimer();if(!old)return;epoch++;clearTimeout(timer);stopRoomsRefresh();session=null;room=null;turn=null;rooms=[];roomsUpdatedAt=0;cursor=0;clearPeers();notice='';net()?.close();try{await api('/v1/leave',{},old.token)}catch{}}
net()?.on('status',s=>{
 if(!session||!room)return;
 if(isHost()){
  const peers=s.peers||[],present=new Set(peers.map(p=>p.id));
  for(const p of peers)if(p.connected)everConnected.add(p.id);
  for(const [id,peer] of peerIds)if(everConnected.has(peer)&&!present.has(peer))disconnectedMembers.add(id);
  sendNames();
 }else if(s.connectedCount>0)clearJoinTimer();
 if(s.connectedCount>0)report('Игроки подключены: '+(s.connectedCount+1))
});
net()?.on('message',(data,author)=>{
 if(data?.type!=='names'||author!=='host'||!data.names||isHost())return;
 peerNames.clear();peerIds.clear();remoteConnections.clear();
 for(const [id,n] of Object.entries(data.names).slice(0,4))if(/^[a-f0-9]{24}$/.test(id)&&typeof n==='string')peerNames.set(id,n.slice(0,24));
 for(const [member,peer] of Object.entries(data.members||{}).slice(0,4))if(/^[a-f0-9]{24}$/.test(member)&&peerNames.has(peer))peerIds.set(member,peer);
 for(const [member,c] of Object.entries(data.connections||{}).slice(0,4))if(peerIds.has(member)&&['ready','waiting','disconnected'].includes(c))remoteConnections.set(member,c);
 emit('roster',state());
});
window.addEventListener('pagehide',()=>{if(!session)return;fetch(endpoint+'/v1/leave',{method:'POST',keepalive:true,headers:{Authorization:'Bearer '+session.token,'Content-Type':'application/json'},body:'{}'}).catch(()=>{})});
window.JoltSignal={state,login,create,join,refresh,update,running,leaveRoom,connectionFor,peerForMember,activeMembers,close,nameFor,on(type,fn){if(!listeners.has(type))listeners.set(type,new Set());listeners.get(type).add(fn);return()=>listeners.get(type)?.delete(fn)}};
})();
