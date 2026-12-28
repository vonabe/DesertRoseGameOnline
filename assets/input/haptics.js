/* Controller feedback follows measured wheel slip and contact recovery. No physical force is changed. */
(()=>{
 'use strict';
 const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
 const smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u);};
 let enabled=true;try{enabled=localStorage.getItem('jolt-haptics')!=='off'}catch(e){}
 let actuator=null,padIndex=null,playing=false,failed=false,lastSent=-Infinity,priorityUntil=0,level=0,airTicks=0,fall=0,previousContacts=null,lastKind='idle';
 const report=(kind,strong=0,weak=0)=>{lastKind=kind;document.documentElement.dataset.joltHaptics=JSON.stringify({enabled,supported:!!actuator&&!failed,kind,strong:+strong.toFixed(3),weak:+weak.toFixed(3)});};
 function cancel(){if(playing&&actuator){try{
   if(typeof actuator.reset==='function')Promise.resolve(actuator.reset()).catch(()=>{});
   else if(typeof actuator.playEffect==='function')Promise.resolve(actuator.playEffect('dual-rumble',{duration:0,startDelay:0,strongMagnitude:0,weakMagnitude:0})).catch(()=>{});
   else if(typeof actuator.pulse==='function')Promise.resolve(actuator.pulse(0,0)).catch(()=>{});
 }catch(e){}}playing=false;level=0;lastSent=-Infinity;priorityUntil=0;}
 function resetMotion(){airTicks=0;fall=0;previousContacts=null;}
 function setPad(p){
   const next=p?.vibrationActuator||p?.hapticActuators?.[0]||null,index=p?.index??null;
   if(index!==padIndex||!next&&actuator){cancel();resetMotion();failed=false;padIndex=index;actuator=next;report('idle');}
   else actuator=next;
   if(!enabled&&playing)cancel();
 }
 function active(){return enabled&&!!actuator&&!failed;}
 function send(kind,strong,weak,duration){
   if(!active())return false;
   strong=clamp(strong,0,.60);weak=clamp(weak,0,.60);duration=clamp(duration,0,200);
   try{
    let job;
    if(typeof actuator.playEffect==='function'&&(!actuator.effects||Array.from(actuator.effects).includes('dual-rumble')))job=actuator.playEffect('dual-rumble',{duration,startDelay:0,strongMagnitude:strong,weakMagnitude:weak});
    else if(typeof actuator.pulse==='function')job=actuator.pulse(Math.max(strong,weak),duration);
    else{failed=true;report('unsupported');return false;}
    const current=actuator;
    Promise.resolve(job).catch(()=>{if(current===actuator){failed=true;playing=false;report('unavailable');}});
    playing=strong>0||weak>0;lastSent=performance.now();report(kind,strong,weak);return true;
   }catch(e){failed=true;report('unavailable');return false;}
 }
 function impact(speed){
   if(!active()||!(speed>1.3))return;
   const hit=smooth(1.3,10,speed);
   // Stronger, low-frequency short impact; it takes priority over tyre texture.
   if(send('landing',.16+.42*hit,.10+.22*hit,Math.round(80+100*hit)))priorityUntil=performance.now()+150+70*hit;
 }
 function collision(speed){
   if(!active()||!(speed>1.5))return;
   const hit=smooth(1.5,15,speed),now=performance.now();
   if(lastKind==='collision'&&now<priorityUntil)return;
   // Direct chassis impact, distinct from continuous tyre scrub.
   if(send('collision',.22+.38*hit,.20+.25*hit,Math.round(75+105*hit)))priorityUntil=now+180+60*hit;
 }
 function physics(contacts,vy){
   if(!active()){resetMotion();return;}
   if(contacts===0){if(previousContacts!==0&&lastKind==='slip'){cancel();report('idle');}airTicks++;fall=Math.max(fall,-vy);}
   else if(previousContacts===0&&airTicks>=6){impact(fall);airTicks=0;fall=0;}
   else{airTicks=0;fall=0;}
   previousContacts=contacts;
 }
 function tire(wheels,speed,dt,_gas=0,_load=0,aircraft=0){
   if(!active())return;
   const now=performance.now(),ground=wheels.filter(w=>w?.contact);
   if(now<priorityUntil)return;
   let severity=0,loose=0;
   for(const w of ground){
     const f=smooth(2.8,11,Math.abs(w.side||0)),s=smooth(4.0,15,Math.max(0,w.spin||0));
     severity+=Math.max(f,s*.80);if(w.surface==='sand'||w.surface==='gravel')loose++;
   }
   const next=ground.length>=2?clamp(severity/ground.length*1.20):0,elapsed=Math.min(.1,Math.max(0,dt||.05));
   level+=(next-level)*(1-Math.exp(-elapsed*(next>level?8:15)));
   const flyby=clamp(aircraft);
   if(flyby>.055&&now-lastSent>=110){send('aircraft',Math.max(.25*flyby,level*.12),Math.max(.09*flyby,level*.21),145);return;}
   if(flyby>.055)return;
   if(level<.075&&next===0){if(playing)cancel();if(lastKind!=='idle')report('idle');return;}
   if(level<.075||now-lastSent<110)return;
   const sand=loose/Math.max(1,ground.length);
   // Do not rumble during straight-line engine load. Only real, meaningful wheel slip.
   send('slip',level*(.10+.07*sand),level*(.33-.08*sand),125);
 }
 function setEnabled(on){enabled=!!on;if(!enabled)cancel();try{localStorage.setItem('jolt-haptics',enabled?'on':'off')}catch(e){}report('idle');return enabled;}
 window.JoltHaptics={setPad,active,physics,tire,collision,resetMotion,stop:cancel,enabled:()=>enabled,setEnabled};
 document.addEventListener?.('visibilitychange',()=>{if(document.hidden)setPad(null)});
 window.addEventListener?.('blur',()=>setPad(null));
 report('idle');
})();
