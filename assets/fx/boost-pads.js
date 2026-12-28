/* Deterministic 3-D boost pads; per-racer charge, no velocity teleport. */
(()=>{
'use strict';
const clamp=(v,l,h)=>Math.max(l,Math.min(h,v));
let pads=[],states=new WeakMap(),playerBoost=0,audio=null;
function configure(path,kind){
 pads=[];states=new WeakMap();playerBoost=0;
 if(!path?.points||path.points.length<20)return;
 const pts=path.points,N=pts.length,open=kind==='desert',idx=i=>open?clamp(i,0,N-1):(i%N+N)%N,arc=[0],range=open?N-1-path.start:N;
 for(let i=1;i<=range;i++){const a=pts[idx(path.start+i-1)],b=pts[idx(path.start+i)];arc.push(arc.at(-1)+Math.hypot(a[0]-b[0],a[1]-b[1]));}
 const length=arc.at(-1),spacing=kind==='mountain'?360:kind==='desert'?1100:900,first=kind==='mountain'?135:260;
 for(let target=first;target<length-130;target+=spacing){
   let i=arc.findIndex(s=>s>=target),best=null,score=Infinity;
   for(let q=Math.max(3,i-15);q<=Math.min(range-4,i+15);q++){
     const n=idx(path.start+q),p=pts[n],a=path.heading(idx(n-2)),b=path.heading(idx(n+2)),turn=Math.abs(Math.atan2(a[0]*b[1]-a[1]*b[0],a[0]*b[0]+a[1]*b[1]));
     if(kind==='winter'&&(window.JoltWinter.surface(...p)==='ice'||window.JoltWinter.jumps.some(j=>Math.min(Math.abs(n-j.index),N-Math.abs(n-j.index))<13)))continue;
     const v=turn*6+Math.abs(arc[q]-target)*.009;
     if(v<score){score=v;best={n,q};}
   }
   if(!best)continue;
   const lane=([0,-3.0,3.0])[pads.length%3],p=path.offset(best.n,lane),h=path.heading(best.n),x=p[0],z=p[2],y=path.height(x,z);
   const id=pads.length,yaw=Math.atan2(h[0],h[1])*180/Math.PI;
   const part=(type,side,along,angle=0)=>{const xx=x+h[1]*side+h[0]*along,zz=z-h[0]*side+h[1]*along,hh=path.height(xx,zz);
      const hand=(s,t)=>path.height(xx+h[1]*s+h[0]*t,zz-h[0]*s+h[1]*t);
      return{type,x:xx,y:hh,z:zz,yaw:yaw+angle,pitch:-Math.atan2(hand(0,1)-hand(0,-1),2)*180/Math.PI,roll:Math.atan2(hand(1,0)-hand(-1,0),2)*180/Math.PI};};
   const parts=[];for(const f of [-2.4,0,2.4])parts.push(part('base',0,f));
   for(const f of [-2.7,0,2.7]){parts.push(part('arrow',-1.08,f,52),part('arrow',1.08,f,-52));}
   for(const side of [-2.25,2.25])for(const f of [-2.4,0,2.4])parts.push(part('rail',side,f));
   pads.push({id,x,y,z,h,yaw,parts,halfWidth:2.55,halfLength:4.15,meters:arc[best.q]});
 }
}
function clear(){pads=[];states=new WeakMap();playerBoost=0;}
function step(key,x,y,z,contacts,dt,enabled=true,player=false){
 if(!key||!enabled){if(player)playerBoost=0;return{accel:0,trigger:false};}
 let s=states.get(key);if(!s){s={left:0,now:0,last:new Map(),inside:-1};states.set(key,s)}
 s.now+=dt;s.left=Math.max(0,s.left-dt);let trigger=false,found=-1;
 if(contacts>=2)for(const p of pads){
   const dx=x-p.x,dz=z-p.z;if(Math.abs(dx)>7||Math.abs(dz)>7||Math.abs(y-p.y)>2.7)continue;
   const along=dx*p.h[0]+dz*p.h[1],side=dx*p.h[1]-dz*p.h[0];
   if(Math.abs(along)>p.halfLength||Math.abs(side)>p.halfWidth)continue;
   found=p.id;
   if(s.inside!==p.id&&(s.last.get(p.id)??-Infinity)+15<s.now){s.left=1.85;s.last.set(p.id,s.now);trigger=true;}
   break;
 }
 s.inside=found;
 const accel=contacts>=2?s.left>0?6.0*Math.min(1,s.left/.35):0:0;
 if(player){playerBoost=s.left;if(trigger){cue();window.JoltNitro?.padRecharge?.();}}
 return{accel,trigger,left:s.left};
}
function cue(){const a=window.JoltAudio?.status?.();if(!a||a.muted||!a.volume)return;try{audio=audio||new (window.AudioContext||window.webkitAudioContext)();if(audio.state!=='running')audio.resume().catch(()=>{});for(const [f,d] of [[420,0],[680,.045],[1100,.09]]){const o=audio.createOscillator(),g=audio.createGain(),t=audio.currentTime+d;o.type='sine';o.frequency.value=f;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.min(.10,a.volume*.09),t+.02);g.gain.exponentialRampToValueAtTime(.0001,t+.22);o.connect(g);g.connect(audio.destination);o.start(t);o.stop(t+.23)}}catch{}}
window.JoltBoostPads={configure,clear,step,pads:()=>pads,playerActive:()=>playerBoost>0,playerBoost:()=>playerBoost};
})();
