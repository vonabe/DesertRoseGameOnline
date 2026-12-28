/* Original procedural snow compression, granular tire crunch and ice rasp.
 * Shares the game's Web Audio context, volume, limiter, listener and lifecycle.
 * No audio samples, music or third-party recordings are used. */
(function(root){
 'use strict';
 const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n)), smoothstep=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
 function noiseLoop(rate,kind){
   const n=Math.floor(rate*4.2),raw=new Float32Array(n);let seed=kind==='ice'?451298:817241;
   const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296;
   let low=0,mid=0,high=0,air=0,envelope=0,click=0,thump=0,next=0,phase=0,mean=0;
   const d0=Math.exp(-1/(rate*(kind==='ice'?.033:.019))),d1=Math.exp(-1/(rate*.0024)),d2=Math.exp(-1/(rate*.014));
   for(let i=0;i<n;i++){
     const w=2*rand()-1,t=i/rate;
     // Each randomly spaced granular event is a tiny fractured snow crust or ice scrape.
     // The low compression band and irregular high-frequency grains do not share pitch.
     if(i>=next){const a=Math.pow(rand(),1.7);envelope=.24+.76*a;click=.12+.88*rand();thump=.15+.85*rand();next=i+Math.floor(rate*(kind==='ice'?.006+rand()*.04:.003+rand()*.025));}
     envelope*=d0;click*=d1;thump*=d2;
     low+=(w-low)*Math.min(1,2*Math.PI*180/rate);mid+=(w-mid)*Math.min(1,2*Math.PI*570/rate);high+=(w-high)*Math.min(1,2*Math.PI*2200/rate);air+=(w-air)*Math.min(1,2*Math.PI*4200/rate);
     phase+=2*Math.PI*(720+90*Math.sin(t*7.7)+70*mid)/rate;
     const soft=low*1.35+(mid-low)*.75,crunch=(high-mid)*1.25+(air-high)*.48;
     const snowTread=.87+.13*Math.cos(2*Math.PI*(21.7*t+.20*Math.sin(t*1.9)));
     const iceTick=(.15+.85*envelope)*((high-mid)*.95+(air-high)*.82)+click*(w-high)*.28;
     let v=kind==='ice'?(.18*soft+.65*iceTick+.18*envelope*Math.sin(phase)+.12*(air-high)):(soft*(.58+.22*thump)+crunch*(.30+1.12*envelope)+click*.30*(w-air))*snowTread;
     raw[i]=v;mean+=v;
   }
   mean/=n;
   // Circular seam blends a short overlapping texture; normalize by the RMS without clipping.
   const seam=Math.floor(rate*.045),out=raw.slice(seam);for(let i=0;i<seam;i++){const t=(i+1)/seam,f=t*t*(3-2*t);out[out.length-seam+i]=raw[n-seam+i]*(1-f)+raw[i]*f;}
   let power=0,peak=0;for(let i=0;i<out.length;i++){out[i]-=mean;power+=out[i]*out[i];peak=Math.max(peak,Math.abs(out[i]));}
   const gain=Math.min(.205/Math.sqrt(power/out.length),.94/peak);for(let i=0;i<out.length;i++)out[i]*=gain;
   return out;
 }
 function mix(wheels,speed){
   const s=Math.max(0,Number(speed)||0),rolling=smoothstep(.35,24,s)*(.74+.26*smoothstep(50,150,s));
   return [0,1].map(side=>{
     const res={snow:{gain:0,rate:.7,pos:null,count:0,score:-1},ice:{gain:0,rate:.7,pos:null,count:0,score:-1}};
     for(const i of [side,side+2]){const wheel=wheels?.[i];if(!wheel?.contact||!res[wheel.surface])continue;
       const kind=wheel.surface,a=res[kind],load=Math.sqrt(clamp(wheel.load??1,.12,1)),slip=smoothstep(.35,kind==='ice'?7:11,Math.hypot(wheel.side||0,.88*(wheel.slip??wheel.spin??0)));
       const score=rolling*.7+slip;const contribution=load*(kind==='snow'?.34*rolling+.20*slip:.25*rolling+.67*slip);
       a.gain+=contribution*.58;a.count++;a.rate=Math.max(a.rate,kind==='snow'?.70+.80*smoothstep(3,130,s)+.12*slip:.76+.57*smoothstep(3,150,s)+.20*slip);
       if(score>a.score){a.score=score;a.pos=[wheel.x,wheel.y+.1,wheel.z];}
     }
     return res;
   });
 }
 function create(ctx,bus){
   const setup=(kind,slot)=>{const data=noiseLoop(ctx.sampleRate,kind),buf=ctx.createBuffer(1,data.length,ctx.sampleRate);buf.getChannelData(0).set(data);
     return Array.from({length:2},(_,side)=>{const source=ctx.createBufferSource(),gain=ctx.createGain(),panner=ctx.createPanner();source.buffer=buf;source.loop=true;gain.gain.value=0;
       panner.panningModel='HRTF';panner.distanceModel='inverse';panner.refDistance=4;panner.rolloffFactor=.37;panner.maxDistance=140;source.connect(gain);gain.connect(panner);panner.connect(bus);source.start(0,(slot*1.2+side*1.87)%buf.duration);return{source,gain,panner};});};
   const voices={snow:setup('snow',0),ice:setup('ice',1)},set=(p,v,t=.08)=>p.setTargetAtTime(v,ctx.currentTime,t);
   function position(p,v){if(!v?.every(Number.isFinite))return;if(p.positionX){set(p.positionX,v[0],.04);set(p.positionY,v[1],.04);set(p.positionZ,v[2],.04);}else p.setPosition(...v)}
   let stopped=false,last=null;
   return {
     update(wheels,speed){if(stopped)return;last=mix(wheels,speed);for(const kind of ['snow','ice'])voices[kind].forEach((v,i)=>{const a=last[i][kind];set(v.gain.gain,a.gain,a.gain>.02?.08:.04);set(v.source.playbackRate,a.rate+(i*.034),.10);position(v.panner,a.pos)});return last;},
     silence(){if(stopped)return;for(const list of Object.values(voices))for(const v of list)set(v.gain.gain,0,.02);last=null;},
     stop(){if(stopped)return;stopped=true;for(const list of Object.values(voices))for(const v of list){try{v.source.stop();v.source.disconnect();v.gain.disconnect();v.panner.disconnect()}catch(e){}}last=null;},
     status(){return last;}
   };
 }
 root.JoltSnowAudio={create,mix,noiseLoop};
})(typeof window==='undefined'?globalThis:window);
