/* Jolt Drive Lab: manual, serverless WebRTC rooms. The room host relays data;
   invitation/answer tokens must be exchanged privately out-of-band. */
(() => {
 'use strict';
 const VERSION=1, PREFIX='JOLT1.', MAX_GUESTS=4, MAX_TOKEN=48000, MAX_CONTROL=32768, MAX_STATE=12000;
 const ICE_GATHER_MS=10000, STUN={urls:'stun:stun.l.google.com:19302'};
 const listeners=new Map(), peers=new Map();
 let role='none',localId=null,notice='',sequence=0,turn=null;
 const TURN_HOST='45.144.51.153:3478';
 // TURN passwords are intentionally short-lived and only shared with participants through the room invitation.
 function cleanTurn(obj){if(obj==null)return null;if(!obj||typeof obj!=='object'||typeof obj.username!=='string'||typeof obj.credential!=='string'||!/^\d{10}:[A-Za-z0-9._-]{1,80}$/.test(obj.username)||!(/^[A-Za-z0-9+/=]{20,128}$/.test(obj.credential))||+obj.username.split(':')[0]<=Date.now()/1000)throw new Error('Вставьте действующие временные данные TURN с ICE-сервера');return {urls:['turn:'+TURN_HOST+'?transport=udp','turn:'+TURN_HOST+'?transport=tcp'],username:obj.username,credential:obj.credential};}
 function configureTurn(raw){if(role!=='host'||peers.size)throw new Error('Укажите TURN до создания приглашений');turn=raw?cleanTurn(typeof raw==='string'?JSON.parse(raw):raw):null;report(turn?'TURN настроен на 45.144.51.153':'Только прямой WebRTC без TURN');return !!turn;}
 const connected=p=>p?.control?.readyState==='open';
 const events=['status','message','state'];
 function on(event,fn){if(!events.includes(event)||typeof fn!=='function')throw new Error('Unknown network event');if(!listeners.has(event))listeners.set(event,new Set());listeners.get(event).add(fn);return()=>listeners.get(event)?.delete(fn);}
 function emit(event,...args){for(const fn of [...(listeners.get(event)||[])])try{fn(...args);}catch(e){console.error('JoltNet callback',e);}}
 function status(){
   const list=[...peers.values()].map(p=>({id:p.id,connected:connected(p),state:p.pc.connectionState||p.pc.iceConnectionState||'new',stateChannel:p.state?.readyState==='open'}));
   const connectedCount=list.filter(p=>p.connected).length;
   return {role,localId,connectedCount,pendingCount:list.length-connectedCount,peers:list,state:role==='none'?'idle':connectedCount?'connected':list.length?'connecting':role==='host'?'waiting':'disconnected',message:notice,maxGuests:MAX_GUESTS};
 }
 function report(message){if(typeof message==='string')notice=message;emit('status',status());}
 function drop(id,p,message){if(peers.get(id)!==p)return;peers.delete(id);clearTimeout(p.disconnectTimer);try{p.control?.close();p.state?.close();p.pc.close();}catch(e){}report(message);}
 function close(){const old=[...peers.values()];peers.clear();role='none';localId=null;notice='';turn=null;sequence++;for(const p of old){clearTimeout(p.disconnectTimer);try{p.control?.close();p.state?.close();p.pc.close();}catch(e){}}report();}
 function host(){close();role='host';localId='host';report('Комната создана. Создайте приглашение.');return status();}
 function supported(){if(typeof RTCPeerConnection==='undefined')throw new Error('WebRTC не поддерживается этим браузером');}
 function makeId(){const bytes=new Uint8Array(12);crypto.getRandomValues(bytes);return Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');}
 const validId=id=>typeof id==='string'&&/^[a-f0-9]{24}$/.test(id);
 function encode(type,id,description,shareTurn=true){
   if(description?.type!==type||typeof description.sdp!=='string')throw new Error('Не удалось собрать WebRTC-описание');
   if(!/^a=candidate:/m.test(description.sdp))throw new Error('Браузер не предоставил ни одного сетевого кандидата ICE. Попробуй обычный Chrome/Firefox; возможно, потребуется TURN.');
   const data=JSON.stringify({v:VERSION,t:type,id,sdp:description.sdp,...(type==='offer'&&turn&&shareTurn?{turn}:{})});
   return PREFIX+btoa(data).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
 }
 function decode(token,type){try{
   const t=String(token??'').trim();if(t.length>MAX_TOKEN||!t.startsWith(PREFIX))throw 0;
   const obj=JSON.parse(atob(t.slice(PREFIX.length).replace(/-/g,'+').replace(/_/g,'/')));
   if(obj?.v!==VERSION||obj.t!==type||!validId(obj.id)||typeof obj.sdp!=='string'||obj.sdp.length<16||obj.sdp.length>30000||!obj.sdp.startsWith('v=0'))throw 0;
   if(type==='offer'&&obj.turn)obj.turn=cleanTurn(obj.turn);return obj;
 }catch(e){throw new Error(type==='offer'?'Неверный код приглашения':'Неверный код ответа');}}
 function gather(pc){return new Promise(resolve=>{
   if(pc.iceGatheringState==='complete'){resolve();return;}
   let timer;
   const finish=()=>{clearTimeout(timer);pc.removeEventListener('icegatheringstatechange',check);resolve();};
   const check=()=>{if(pc.iceGatheringState==='complete'||pc.signalingState==='closed')finish();};
   pc.addEventListener('icegatheringstatechange',check);timer=setTimeout(finish,ICE_GATHER_MS);check();
 });}
 function send(p,kind,data,origin){
   const dc=kind==='state'?(p.state?.readyState==='open'?p.state:p.control):p.control;
   if(dc?.readyState!=='open'||dc.bufferedAmount>(kind==='state'?65536:262144))return false;
   try{const raw=JSON.stringify({v:VERSION,k:kind,from:origin,d:data});
     if(raw.length>(kind==='state'?MAX_STATE:MAX_CONTROL))return false;
     dc.send(raw);return true;
   }catch(e){return false;}
 }
 function outgoing(kind,data){
   if(role==='none')return false;
   let sent=false;for(const p of peers.values())if(send(p,kind,data,localId))sent=true;return sent;
 }
 function incoming(p,dc,ev){
   if(peers.get(p.id)!==p||typeof ev.data!=='string')return;
   if(ev.data.length>MAX_CONTROL)return;
   let m;try{m=JSON.parse(ev.data);}catch(e){return;}
   if(m?.v!==VERSION||!['message','state'].includes(m.k)||!Object.hasOwn(m,'d'))return;
   if(m.k==='state'&&ev.data.length>MAX_STATE)return;
   if(dc===p.state&&m.k!=='state')return;
   const from=role==='host'?p.id:m.from;
   if(from!=='host'&&!validId(from))return;
   if(from===localId)return;
   // Guests cannot claim another sender's identity: the host replaces it.
   emit(m.k,m.d,from);
   if(role==='host')for(const q of peers.values())if(q!==p)send(q,m.k,m.d,from);
 }
 function wire(p,dc,kind){
   if(!dc||!['control','state'].includes(kind))return;
   const previous=p[kind];if(previous&&previous!==dc){try{dc.close();}catch(e){}return;}
   p[kind]=dc;
   dc.binaryType='arraybuffer';
   dc.onmessage=ev=>incoming(p,dc,ev);
   dc.onopen=()=>{if(peers.get(p.id)===p)report(kind==='control'?'Игрок подключён':null);};
   dc.onclose=()=>{if(kind==='control')drop(p.id,p,'Соединение с игроком закрыто');else if(peers.get(p.id)===p)report();};
   dc.onerror=()=>{if(peers.get(p.id)===p)report('Ошибка канала данных');};
 }
 function peer(id,initiator){
   supported();const pc=new RTCPeerConnection({iceServers:turn?[STUN,{urls:'stun:'+TURN_HOST},turn]:[STUN],iceCandidatePoolSize:0});
   const p={id,pc,control:null,state:null,disconnectTimer:null,iceErrors:new Set()};peers.set(id,p);
   // Keep diagnostic codes, not candidate addresses, SDP or temporary credentials.
   pc.onicecandidateerror=e=>{const protocol=String(e.url||'').split(':')[0];const code=Number(e.errorCode);if(['stun','turn','turns'].includes(protocol)&&Number.isInteger(code)&&p.iceErrors.size<8)p.iceErrors.add(protocol+' '+code);};
   const change=()=>{
     if(peers.get(id)!==p)return;
     const c=pc.connectionState,ice=pc.iceConnectionState;
     if(c==='failed'||ice==='failed'||c==='closed'){drop(id,p,'Не удалось установить прямое соединение. Возможно, потребуется TURN или другая сеть.');return;}
     if(c==='disconnected'||ice==='disconnected'){
       if(!p.disconnectTimer)p.disconnectTimer=setTimeout(()=>drop(id,p,'Соединение потеряно'),10000);
     }else{clearTimeout(p.disconnectTimer);p.disconnectTimer=null;}
     report();
   };
   pc.onconnectionstatechange=change;pc.oniceconnectionstatechange=change;
   if(initiator){
     wire(p,pc.createDataChannel('jolt-control',{ordered:true}),'control');
     try{wire(p,pc.createDataChannel('jolt-state',{ordered:false,maxRetransmits:0}),'state');}catch(e){/* reliable fallback */}
   }else pc.ondatachannel=e=>{
     if(e.channel.label==='jolt-control')wire(p,e.channel,'control');
     else if(e.channel.label==='jolt-state')wire(p,e.channel,'state');
     else e.channel.close();
   };
   return p;
 }
 function encodePeer(type,id,p,shareTurn=true){
   try{return encode(type,id,p.pc.localDescription,shareTurn)}
   catch(e){if(!/^a=candidate:/m.test(p.pc.localDescription?.sdp||'')&&p.iceErrors?.size)throw new Error(e.message+' ICE: '+[...p.iceErrors].join(', ')+'.');throw e}
 }
 function verifyCurrent(id,p,seq){if(sequence!==seq||peers.get(id)!==p)throw new Error('Комната уже закрыта');}
 async function createOffer(options={}){
   supported();if(role!=='host')throw new Error('Сначала создайте комнату');
   if(peers.size>=MAX_GUESTS)throw new Error('В комнате уже максимум игроков/приглашений');
   const id=makeId(),seq=sequence;let p;
   try{p=peer(id,true);report('Создание приглашения…');await p.pc.setLocalDescription(await p.pc.createOffer());await gather(p.pc);verifyCurrent(id,p,seq);const token=encodePeer('offer',id,p,options.shareTurn!==false);report('Приглашение готово. Отправьте его участнику и вставьте ответ.');return token;}
   catch(e){if(p)drop(id,p,'Приглашение не создано');throw e;}
 }
 async function acceptOffer(token,ownTurn=null){
   supported();const offer=decode(token,'offer');close();role='guest';localId=offer.id;turn=ownTurn?cleanTurn(ownTurn):(offer.turn||null);const seq=sequence;let p;
   try{p=peer('host',false);report('Подготовка ответа…');await p.pc.setRemoteDescription({type:'offer',sdp:offer.sdp});await p.pc.setLocalDescription(await p.pc.createAnswer());await gather(p.pc);verifyCurrent('host',p,seq);const answer=encodePeer('answer',offer.id,p);report('Ответ готов. Отправьте его организатору комнаты.');return answer;}
   catch(e){if(p)drop('host',p,'Не удалось подготовить ответ');if(seq===sequence)close();throw e;}
 }
 async function acceptAnswer(token){
   if(role!=='host')throw new Error('Ответ принимает организатор комнаты');
   const answer=decode(token,'answer'),p=peers.get(answer.id);
   if(!p||p.pc.signalingState!=='have-local-offer')throw new Error('Приглашение не найдено или уже использовано');
   report('Установка прямого соединения…');await p.pc.setRemoteDescription({type:'answer',sdp:answer.sdp});return status();
 }
 window.JoltNet={host,configureTurn,disconnect(id){if(role==='host'&&peers.has(id))drop(id,peers.get(id),'Игрок вышел');},createOffer,acceptOffer,acceptAnswer,on,broadcast:data=>outgoing('message',data),sendState:data=>outgoing('state',data),close,status};
})();
