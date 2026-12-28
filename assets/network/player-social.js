/* Room chat and application-level round-trip latency over the reliable control
 * channel. Chat has one authoritative room sequence (assigned by the host).
 * Latency means RTT to the room host, not RTT between arbitrary guests. */
(() => {
'use strict';
const net=window.JoltNet, sig=window.JoltSignal;
if(!net||!window.JoltLobby)return;
const TYPE='room-social-v1', HOST='host', MAX_CHAT=280, MAX_HISTORY=80, PING_PERIOD=2500, STALE=10000;
const validId=id=>id===HOST||typeof id==='string'&&/^[a-f0-9]{24}$/.test(id);
const cleanText=(text,max=MAX_CHAT)=>typeof text==='string'?text.replace(/[\u0000-\u001f\u007f-\u009f\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim().slice(0,max):'';
const cleanName=(s)=>cleanText(s,24)||'Игрок';
const state=()=>net.status()||{role:'none',peers:[]};
const members=()=>sig?.state()?.room?.members||[];
const self=()=>state().localId;
const host=()=>state().role==='host';
const now=()=>performance.now();
const connectedPeers=()=>new Set((state().peers||[]).filter(p=>p.connected&&validId(p.id)).map(p=>p.id));
const send=(kind,data={})=>net.broadcast({type:TYPE,kind,...data});
let identity='',seq=0,seen=0,pingToken=0,lastProbe=0,lastSharedPing=0,dirtyPing=false,unread=0,open=false,typing=false;
let history=[],limits=new Map(),pings=new Map(),pending=new Map(),localLimit=[];
function roomKey(){const s=sig?.state(),n=state();return s?.room?.id?'room:'+s.room.id:n.role==='none'?'':'manual:'+n.role+':'+n.localId;}
function reset(){seq=seen=pingToken=unread=0;lastProbe=lastSharedPing=0;dirtyPing=false;open=false;typing=false;history=[];limits.clear();pings.clear();pending.clear();localLimit=[];if(input){input.value='';input.blur();}renderMessages();}
function ensureRoom(){const key=roomKey();if(key!==identity){identity=key;reset();}return !!key;}
function localName(){return cleanName(sig?.state()?.user?.name||(host()?'Организатор':'Игрок '+String(self()||'').slice(-4)));}
function nameForPeer(id){if(id===self())return localName();return cleanName(sig?.nameFor?.(id)||(id===HOST?'Организатор':'Игрок '+String(id).slice(-4)));}
function allowed(list,t){while(list.length&&t-list[0]>=5000)list.shift();if(list.length>=5)return false;list.push(t);return true;}
function addMessage(msg){
 if(!Number.isInteger(msg.seq)||msg.seq<=seen||!validId(msg.peer))return;
 const text=cleanText(msg.text),name=cleanName(msg.name);if(!text)return;
 seen=msg.seq;history.push({seq:msg.seq,peer:msg.peer,name,text});if(history.length>MAX_HISTORY)history.shift();
 if(!open)unread++;renderMessages();renderVisibility();
}
function acceptChat(peer,text){
 if(!host()||!validId(peer)||peer!==HOST&&!connectedPeers().has(peer))return;
 const value=cleanText(text);if(!value)return;
 const rate=limits.get(peer)||[];limits.set(peer,rate);if(!allowed(rate,now()))return;
 const message={seq:++seq,peer,name:nameForPeer(peer),text:value};
 addMessage(message);send('chat-line',message);
}
function post(text){
 if(!ensureRoom()||!state().localId)return false;
 const value=cleanText(text);if(!value)return false;
 if(host()){const before=seq;acceptChat(HOST,value);return seq>before;}
 if(!connectedPeers().has(HOST)||!allowed(localLimit,now()))return false;
 return !!send('chat-send',{text:value});
}
function pingValue(id){if(id===HOST)return host()||connectedPeers().has(HOST)?0:null;const p=pings.get(id);return p&&now()-p.at<STALE?p.ms:null;}
function peerForMember(member){
 const s=sig?.state(),mapped=sig?.peerForMember?.(member.id);
 if(validId(mapped))return mapped;
 if(member.id===s?.user?.id)return self();
 if(member.id===s?.room?.host?.id)return HOST;
 const ownName=cleanName(member.name),candidates=[...(state().peers||[]).map(p=>p.id),...pings.keys()].filter(validId);
 const matches=[...new Set(candidates)].filter(id=>id!==HOST&&nameForPeer(id)===ownName);
 return matches.length===1?matches[0]:null;
}
function pingForMember(id){const m=members().find(m=>m.id===id);return m?pingValue(peerForMember(m)):null;}
function pingForName(name){
 const m=members().filter(m=>cleanName(m.name)===cleanName(name));if(m.length===1)return pingForMember(m[0].id);if(m.length>1)return null;
 const ids=[...new Set([self(),HOST,...pings.keys(),...connectedPeers()])].filter(validId);
 const match=ids.filter(id=>nameForPeer(id)===cleanName(name));return match.length===1?pingValue(match[0]):null;
}
function pingRows(){const ms=members();if(ms.length){return ms.map(m=>({name:cleanName(m.name),host:m.id===sig?.state()?.room?.host?.id,me:m.id===sig?.state()?.user?.id,ms:pingValue(peerForMember(m))}));}
 const ids=[...new Set([self(),...(host()?[]:[HOST]),...pings.keys(),...connectedPeers()])].filter(validId);
 return ids.map(id=>({name:nameForPeer(id),host:id===HOST,me:self()===id,ms:pingValue(id)}));}
function pingSnapshot(){if(!host())return;
 const values={};for(const id of connectedPeers()){const ms=pingValue(id);if(ms!==null)values[id]=ms;}
 send('ping-list',{values});lastSharedPing=now();dirtyPing=false;
}
function probe(){if(!host()||!ensureRoom())return;const t=now(),peers=connectedPeers();
 for(const id of pings.keys())if(!peers.has(id))pings.delete(id);
 for(const id of pending.keys())if(!peers.has(id))pending.delete(id);
 for(const id of limits.keys())if(id!==HOST&&!peers.has(id))limits.delete(id);
 const nonce=++pingToken;for(const id of peers)pending.set(id,{nonce,at:t});
 if(peers.size)send('ping',{nonce});
 pingSnapshot();lastProbe=t;
}
function receive(data,author){
 if(!ensureRoom()||data?.type!==TYPE||!validId(author))return;
 if(host()){
   if(!connectedPeers().has(author))return;
   if(data.kind==='chat-send')acceptChat(author,data.text);
   else if(data.kind==='pong'){const p=pending.get(author);if(p&&p.nonce===data.nonce){pending.delete(author);const ms=Math.round(now()-p.at);if(ms>=0&&ms<STALE){pings.set(author,{ms,at:now()});dirtyPing=true;renderPing();}}}
 }else if(author===HOST){
   // Guests never accept a guest-authored chat line, ping list or probe, even
   // when the host's transport transparently relays the original request.
   if(data.kind==='chat-line')addMessage(data);
   else if(data.kind==='ping'&&Number.isSafeInteger(data.nonce)&&data.nonce>0)send('pong',{nonce:data.nonce});
   else if(data.kind==='ping-list'&&data.values&&typeof data.values==='object'){
     const next=new Map();for(const [id,ms] of Object.entries(data.values).slice(0,4)){if(id!==HOST&&validId(id)&&Number.isInteger(ms)&&ms>=0&&ms<STALE)next.set(id,{ms,at:now()});}pings=next;renderPing();
   }
 }
}
const create=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n};
const root=create('aside');root.id='jolt-social';root.hidden=true;root.setAttribute('aria-label','Чат комнаты и пинг');
const toggle=create('button','social-toggle','Чат');toggle.type='button';toggle.setAttribute('aria-expanded','false');
const panel=create('section','social-panel');panel.hidden=true;
const head=create('div','social-head'),title=create('strong','','Чат комнаты'),close=create('button','social-close','×');close.type='button';close.setAttribute('aria-label','Свернуть чат');head.append(title,close);
const pingTitle=create('div','social-caption','Пинг до хоста, мс');const pingBox=create('div','social-pings');
const messages=create('div','social-messages');messages.setAttribute('role','log');messages.setAttribute('aria-live','polite');
const form=create('form','social-form');
const input=create('input');input.type='text';input.maxLength=MAX_CHAT;input.placeholder='Сообщение…';input.setAttribute('aria-label','Сообщение чата');input.autocomplete='off';
const submit=create('button','','Отпр.');submit.type='submit';submit.setAttribute('aria-label','Отправить сообщение');
const problem=create('div','social-problem');problem.setAttribute('role','status');
form.append(input,submit);panel.append(head,pingTitle,pingBox,messages,form,problem);root.append(toggle,panel);document.body.append(root);
function visible(){const screen=window.JoltLobby?.screen?.();return ensureRoom()&&['room','prepare','play','pause','finish','spectate'].includes(screen)&&state().role!=='none';}
function renderVisibility(){
 const show=visible();root.hidden=!show;panel.hidden=!open;toggle.hidden=open;toggle.setAttribute('aria-expanded',String(open));toggle.textContent='Чат'+(unread?' · '+Math.min(99,unread):'');
 if(!show&&typing)input.blur();
}
function renderMessages(){
 messages.replaceChildren();if(!history.length)messages.append(create('div','social-empty','Здесь появятся сообщения игроков.'));
 for(const m of history){const row=create('div','social-line'),label=create('strong','',m.name+(m.peer===self()?' · ты':'')),content=create('span','',m.text);row.append(label,content);messages.append(row);}
 messages.scrollTop=messages.scrollHeight;
}
function renderPing(){
 pingBox.replaceChildren();for(const p of pingRows()){
   const row=create('div','social-player'),label=create('span','',p.name+(p.me?' · ты':'')+(p.host?' · хост':'')),value=create('strong','social-ms',p.ms==null?'—':String(p.ms));
   if(p.ms!=null)value.classList.add(p.ms<=100?'good':p.ms<=200?'mid':'bad');row.append(label,value);pingBox.append(row);
 }
}
function show(value,focus=false){open=!!value;problem.textContent='';if(open){unread=0;renderMessages();renderPing();}else{input.blur();typing=false;}renderVisibility();if(open&&focus&&!root.hidden)input.focus();else if(!open&&['play','spectate'].includes(window.JoltLobby?.screen?.()))document.querySelector('#canvas')?.focus();}
toggle.onclick=()=>show(true,true);close.onclick=()=>show(false);
form.addEventListener('submit',e=>{e.preventDefault();const v=cleanText(input.value);if(!v)return;if(post(v)){input.value='';problem.textContent='';}else problem.textContent='Сообщение не отправлено. Проверь соединение или подожди.';input.focus();});
input.addEventListener('focus',()=>{typing=true});input.addEventListener('blur',()=>{typing=false});
window.addEventListener('keydown',e=>{
 if(root.contains(e.target)){
   if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();show(false);return;}
   if(e.target===input&&e.code==='Enter'){e.preventDefault();e.stopImmediatePropagation();form.requestSubmit();return;}
   e.stopImmediatePropagation();return;
 }
 if(!e.repeat&&e.code==='Enter'&&['play','spectate'].includes(window.JoltLobby?.screen?.())&&visible()&&!e.target?.matches?.('input,textarea,select,[contenteditable]')){e.preventDefault();e.stopImmediatePropagation();show(true,true);}
},true);
window.addEventListener('keypress',e=>{if(root.contains(e.target))e.stopImmediatePropagation();},true);
net.on('message',receive);
net.on('status',()=>{ensureRoom();renderVisibility();renderPing();});
sig?.on?.('room',()=>{ensureRoom();renderVisibility();renderPing();});
sig?.on?.('closed',()=>{ensureRoom();renderVisibility();});
function refresh(){
 ensureRoom();renderVisibility();if(!root.hidden){renderPing();window.JoltLobby?.refreshRoster?.();}if(identity&&host()&&(now()-lastProbe>=PING_PERIOD||lastProbe===0))probe();else if(identity&&host()&&dirtyPing&&now()-lastSharedPing>=250)pingSnapshot();
}
setInterval(refresh,500);
window.JoltSocial={refresh,post,pingForMember,pingForName,pingForPeer:pingValue,isTyping:()=>typing,pingRows,openChat:()=>show(true,true)};
refresh();
})();
