/* Host-authoritative, round-scoped events for shared decorative scenes and
   abstract arcade race modifiers. The signaling service is not involved. */
(()=>{
'use strict';
let round='',role='none',sequence=0,received=0,send=null;
const handlers=new Map(),resets=new Set();
const finite=(n,min,max)=>typeof n==='number'&&Number.isFinite(n)&&n>=min&&n<=max;
const pos=p=>p&&finite(p.x,-100000,100000)&&finite(p.y,-10000,10000)&&finite(p.z,-100000,100000);
const xyz=p=>({x:p.x,y:p.y,z:p.z});
const side=n=>n===1||n===-1;
function decode(kind,p){
  if(!p||typeof p!=='object')return null;
  switch(kind){
    case 'air-frame':{
      if(!['rear','front','side'].includes(p.kind)||!['jet','jumbo'].includes(p.type)||!pos(p)||!finite(p.dx,-1,1)||!finite(p.dz,-1,1)||!finite(p.velocity,0,350)||!finite(p.t,0,40)||!finite(p.duration,0,40)||!finite(p.yaw,-360,360)||!finite(p.bank,-30,30))return null;
      return {...xyz(p),kind:p.kind,type:p.type,dx:p.dx,dz:p.dz,velocity:p.velocity,t:p.t,duration:p.duration,yaw:p.yaw,bank:p.bank};
    }
    case 'air-clear':return {};
    case 'dust-cues':{
      if(!Array.isArray(p.points)||p.points.length>48||p.points.some(q=>!pos(q)||!finite(q.delay,0,12))||!['air','race'].includes(p.style))return null;
      return {style:p.style,points:p.points.map(q=>({...xyz(q),delay:q.delay}))};
    }
    case 'light-group':{
      if(!pos(p)||!finite(p.dx,-1,1)||!finite(p.dz,-1,1)||!Number.isInteger(p.group)||p.group<0||p.group>2)return null;
      return {...xyz(p),dx:p.dx,dz:p.dz,group:p.group};
    }
    case 'scene-flash': return pos(p)?xyz(p):null;
    case 'scene-timeline':{
      if(!Array.isArray(p.points)||p.points.length>10||p.points.some(q=>!pos(q)||!finite(q.delay,0,12)||!finite(q.duration,.05,12)||!side(q.side)))return null;
      return {points:p.points.map(q=>({...xyz(q),delay:q.delay,duration:q.duration,side:q.side}))};
    }
    case 'race-modifier':{
      if(typeof p.player!=='string'||!(/^(host|[a-f0-9]{24})$/.test(p.player))||!side(p.side)||!['minor','normal'].includes(p.variant))return null;
      return {player:p.player,side:p.side,variant:p.variant};
    }
    default:return null;
  }
}
function reset(nextRound='',nextRole='none',transmit=null){
  round=typeof nextRound==='string'?nextRound:'';role=nextRole;send=typeof transmit==='function'?transmit:null;sequence=received=0;
  for(const fn of resets)try{fn()}catch(e){console.error('World reset',e)}
}
function on(kind,fn){if(!handlers.has(kind))handlers.set(kind,new Set());handlers.get(kind).add(fn);return()=>handlers.get(kind)?.delete(fn)}
function publish(kind,payload){
  if(role!=='host'||!round||!send)return false;
  const p=decode(kind,payload);if(p===null)return false;
  return !!send({type:'world-event',round,sequence:++sequence,kind,payload:p});
}
function receive(message,author){
  if(role!=='guest'||author!=='host'||!round||message?.type!=='world-event'||message.round!==round||!Number.isInteger(message.sequence)||message.sequence<=received)return false;
  const p=decode(message.kind,message.payload);if(p===null)return false;
  received=message.sequence;
  for(const fn of handlers.get(message.kind)||[])try{fn(p)}catch(e){console.error('World event',e)}
  return true;
}
window.JoltWorldEvents={reset,on,onReset(fn){resets.add(fn);return()=>resets.delete(fn)},publish,receive,guest:()=>role==='guest',host:()=>role==='host',stats:()=>({round,role,sent:sequence,received})};
})();
