(() => {
  'use strict';
  let ctx,master,limiter,snowAudio,snowUnavailable=false,starting=false,muted=false,paused=false,ready=false,error=null,lastFrame=null;
  let volume=65;try{const saved=localStorage.getItem('jolt-master-volume');if(saved!==null&&Number.isFinite(+saved))volume=Math.max(0,Math.min(100,+saved));}catch(e){}
  const level=()=>muted||paused||document.hidden?0:.70*volume/100;
  const panel=document.createElement('div');panel.id='jolt-volume';panel.style='position:fixed;left:13px;top:265px;width:210px;padding:8px 12px;border-radius:4px;background:rgba(15,27,42,.75);color:#e2f8ff;z-index:5;font:13px system-ui;';
  panel.innerHTML='<label for="jolt-master-volume" style="display:flex;justify-content:space-between;font-weight:600"><span>Громкость · M</span><span id="jolt-volume-label"></span></label><input id="jolt-master-volume" aria-label="Громкость игры" type="range" min="0" max="100" step="1" style="width:100%;margin:8px 0 2px;accent-color:#70d9f9">';
  document.body.append(panel);
  const slider=panel.querySelector('input'),label=panel.querySelector('#jolt-volume-label');slider.value=volume;
  const updateLabel=()=>{label.textContent=muted?'Выкл.':volume+'%';document.documentElement.dataset.joltVolume=JSON.stringify({volume,muted,paused,targetGain:level()});};
  updateLabel();
  slider.addEventListener('input',()=>{volume=+slider.value;try{localStorage.setItem('jolt-master-volume',volume)}catch(e){}updateLabel();if(master)smooth(master.gain,level(),.05);});
  slider.addEventListener('change',()=>{slider.blur();document.querySelector('#canvas')?.focus();});

  let airlinerVoice,jetVoice,dustPanner,dustBuffer,skyPanner,boomPanner,whooshBuffer,sparkBuffer,boomBuffer,burstBuffer,airlinerState=null;
  let collisionPanner,hitBuffer,scrapeBuffer,scrapeVoice,impactBus,hitUntil=0,scrapeUntil=0,scrapeStrength=0,hitCount=0,scrapeCount=0;
  let bank=[],buggyBank=[],tire=[],squeal=[],gravel=[],wheelStates=[],road,enginePanner,onFilter,offFilter,onGain,offGain,shiftPanner,popBuffer,whinePanner,whineGain,whineOsc,whineOvertone,whineHarmonic,presence,revCutGain,revCutOsc,revCutDepth;
  let drive={gear:0,brake:false,gas:false,clutch:1,shifting:false,maxRpm:9200}, previousGear=0,previousShifting=false,shiftUntil=0,events=0,prevSpeed=0;
  let lastThrottle=0,overrunUntil=0,previousRpm=1000,gearChangeAt=-10,gearFrom=0,gearTo=0,shiftFromRpm=1000,shiftToRpm=1000,shiftDetectedAt=-10,shiftPending=false;
  const history=[];
  const anchors=[1000,2977,4438,6040,7252],buggyAnchors=[850,1900,3200,4750,6500];
  const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
  function smooth(p,v,tc=.07){if(p)p.setTargetAtTime(v,ctx.currentTime,tc);}
  function position(p,x,y,z){if(p.positionX){smooth(p.positionX,x,.04);smooth(p.positionY,y,.04);smooth(p.positionZ,z,.04);}else p.setPosition(x,y,z);}
  function spatial(){const p=ctx.createPanner();p.panningModel='HRTF';p.distanceModel='inverse';p.refDistance=4;p.rolloffFactor=.40;p.maxDistance=140;p.connect(master);return p;}
  function voice(buf,dest){
    const source=ctx.createBufferSource(), gain=ctx.createGain(); source.buffer=buf;source.loop=true;gain.gain.value=0;source.connect(gain);gain.connect(dest);source.start();return{source,gain};
  }
  // Original engine sound: four-cylinder exhaust pressure pulses, combustion harmonics,
  // low mechanical rumble and filtered intake noise. No sampled Ferrari transposition.
  function buggyLoop(rpm){
    const fire=rpm/30,cycles=Math.max(24,Math.round(fire*.72)),len=Math.round(ctx.sampleRate*cycles/fire),buf=ctx.createBuffer(1,len,ctx.sampleRate),d=buf.getChannelData(0);
    let seed=8731+rpm,slow=0,mid=0,avg=0;
    for(let i=0;i<len;i++){
      const phase=i/len*cycles,frac=phase%1,t=i/ctx.sampleRate,rev=phase*.5;
      const pressure=.65*Math.exp(-frac*9.5)*Math.sin(Math.PI*frac*4.5)+.26*Math.sin(2*Math.PI*phase)+.15*Math.sin(4*Math.PI*phase+.3)+.09*Math.sin(6*Math.PI*phase+.6);
      const pulse=pressure*(.85+.15*Math.sin(2*Math.PI*rev)),mechanical=.10*Math.sin(2*Math.PI*rev)+.040*Math.sin(2*Math.PI*phase*4+.4)+.025*Math.sin(2*Math.PI*phase*7);
      seed=(Math.imul(seed,1664525)+1013904223)|0;const white=(seed>>>0)/2147483648-1;slow=.96*slow+.04*white;mid=.70*mid+.30*white;
      d[i]=(pulse+mechanical+.085*(mid-slow)+.055*slow)*(.70+.07*rpm/6500);
      avg+=d[i];
    }avg/=len;
    const seam=Math.min(128,len>>3);for(let i=0;i<seam;i++){const a=i/seam;d[i]=d[i]*a+d[len-seam+i]*(1-a);}
    for(let i=0;i<len;i++)d[i]-=avg;
    return buf;
  }
  // Rubber stick-slip: narrow, unstable resonances over a friction-noise bed.
  // Gravel is a separate rough broadband sound; no tyre squeal on sand.
  function skidLoop(kind){
    const len=Math.floor(ctx.sampleRate*1.6),buf=ctx.createBuffer(1,len,ctx.sampleRate),d=buf.getChannelData(0);let seed=kind==="rubber"?7109:3127,low=0,mid=0,phase=0,phase2=0,phase3=0;
    for(let i=0;i<len;i++){const t=i/ctx.sampleRate;seed=(Math.imul(seed,1664525)+1013904223)|0;const white=(seed>>>0)/2147483648-1;low=.982*low+.018*white;mid=.84*mid+.16*white;const grit=mid-low;
      if(kind==="rubber"){phase+=2*Math.PI*(740+85*Math.sin(t*21)+260*mid)/ctx.sampleRate;phase2+=2*Math.PI*(1140+130*Math.sin(t*16.5+2)+170*mid)/ctx.sampleRate;phase3+=2*Math.PI*(1570+180*Math.sin(t*25)+300*mid)/ctx.sampleRate;const rough=.53+.47*Math.sin(t*39+.8*Math.sin(t*9));d[i]=(.34*Math.sin(phase)+.25*Math.sin(phase2)+.13*Math.sin(phase3))*(.60+.40*rough)+grit*.43;}
      else {const grain=.55+.45*Math.sin(t*51+4*mid);d[i]=(grit*1.75+low*.6+white*.045)*grain;}
    }
    const seam=Math.floor(ctx.sampleRate*.022);for(let i=0;i<seam;i++){const a=i/seam;d[i]=d[i]*a+d[len-seam+i]*(1-a);}return buf;
  }
  // Original multi-engine turbine ambience. Seamless broadband jet roar plus fan harmonics.
  function airlinerLoop(jet=false){
    const len=Math.floor(ctx.sampleRate*3),buf=ctx.createBuffer(1,len,ctx.sampleRate),d=buf.getChannelData(0);let seed=5821,lo=0,mid=0,high=0,mean=0;
    for(let i=0;i<len;i++){const t=i/ctx.sampleRate;seed=(Math.imul(seed,1664525)+1013904223)|0;const white=(seed>>>0)/2147483648-1;lo=.986*lo+.014*white;mid=.88*mid+.12*white;high=.68*high+.32*white;
      const fan=.10*Math.sin(2*Math.PI*62*t+.2)+.066*Math.sin(2*Math.PI*91*t)+.039*Math.sin(2*Math.PI*124*t)+.019*Math.sin(2*Math.PI*182*t),flutter=.85+.15*Math.sin(2*Math.PI*6*t);
      d[i]=jet?(lo*1.9+(mid-lo)*2.1+(high-mid)*1.35+white*.12+fan*flutter*.55+.04*Math.sin(2*Math.PI*318*t+.4*Math.sin(2*Math.PI*5*t)))*.90:(lo*3.1+(mid-lo)*1.24+(high-mid)*.38+fan*flutter)*.80;mean+=d[i];}
    mean/=len;const seam=Math.floor(ctx.sampleRate*.06);for(let i=0;i<seam;i++){const a=i/seam;d[i]=d[i]*a+d[len-seam+i]*(1-a);}for(let i=0;i<len;i++)d[i]=clamp(d[i]-mean,-.94,.94);return buf;
  }
  function updateAircraft(){if(!ready||!airlinerVoice)return;const a=airlinerState;
    if(!a||paused||muted||document.hidden){window.JoltRadio?.effectLevel(0);smooth(airlinerVoice.gain.gain,0,.06);smooth(jetVoice?.gain.gain,0,.06);return;}
    const jet=a.type==='jet',voice=jet?jetVoice:airlinerVoice,other=jet?airlinerVoice:jetVoice;if(!voice)return;
    smooth(other?.gain.gain,0,.06);position(voice.panner,a.x,a.y,a.z);
    // Jet roar has more high-frequency turbulence and faster envelope; both use positional distance and Doppler.
    const gain=(jet?1.18:.83)*a.volume;window.JoltRadio?.effectLevel(clamp((gain-.12)*.85,0,.68));smooth(voice.gain.gain,gain,jet?.045:.08);smooth(voice.source.playbackRate,a.doppler||1,jet?.065:.10);
    document.documentElement.dataset.joltAirlinerAudio=JSON.stringify({type:a.type,gain:+gain.toFixed(3),doppler:+(a.doppler||1).toFixed(3),distance:+a.distance.toFixed(1),active:true});
  }
  function tireMix(w){
    if(!w||!w.contact||w.surface==="water")return{rubber:0,gravel:0,base:0,intensity:0};
    const lateral=Math.abs(w.side||0),spin=Math.abs(w.slip||0),slip=Math.hypot(lateral,spin*.85);
    // Slip velocity in m/s, rather than engine rpm or steering angle. A locked/slipping wheel sounds even at low vehicle speed.
    const intensity=clamp((slip-.65)/9,0,1),load=clamp(w.load??1,.12,1),amp=Math.pow(intensity,.72)*Math.sqrt(load);
    const paved=w.surface==="road",winter=w.surface==="snow"||w.surface==="ice";return{rubber:paved?amp*.22:0,gravel:paved||winter?0:amp*.21,base:paved?amp*.075:0,intensity};
  }
  async function begin(){
    if(ctx&&ctx.state==='suspended'){try{await ctx.resume()}catch(e){}}
    if(starting||ready)return;starting=true;
    try{
      const AC=window.AudioContext||window.webkitAudioContext;if(!AC)throw Error('Web Audio not supported');
      ctx=ctx||new AC();await ctx.resume();
      master=ctx.createGain();master.gain.value=level();
      limiter=ctx.createDynamicsCompressor();limiter.threshold.value=-19;limiter.knee.value=12;limiter.ratio.value=8;limiter.attack.value=.008;limiter.release.value=.16;master.connect(limiter);limiter.connect(ctx.destination);
      async function buffer(name){const path='assets/audio/'+name;if(window.JoltAssetCache?.matches(path))return ctx.decodeAudioData(await window.JoltAssetCache.get(path));const r=await fetch(path);if(!r.ok)throw Error('audio not found '+name);return ctx.decodeAudioData(await r.arrayBuffer());}
      const samples=await Promise.all(['ferrari-idle.wav','ferrari-2977.wav','ferrari-4438.wav','ferrari-6040.wav','ferrari-7252.wav','tire.wav','road.wav'].map(buffer));
      enginePanner=spatial();const bus=ctx.createGain();
      onFilter=ctx.createBiquadFilter();onFilter.type='lowpass';onFilter.frequency.value=6200;onFilter.Q.value=.5;
      offFilter=ctx.createBiquadFilter();offFilter.type='lowpass';offFilter.frequency.value=1400;offFilter.Q.value=.65;
      onGain=ctx.createGain();onGain.gain.value=0;offGain=ctx.createGain();offGain.gain.value=0;
      bus.connect(onFilter);onFilter.connect(onGain);presence=ctx.createBiquadFilter();presence.type="highshelf";presence.frequency.value=1300;presence.gain.value=0;onGain.connect(presence);revCutGain=ctx.createGain();revCutGain.gain.value=1;presence.connect(revCutGain);revCutGain.connect(enginePanner);revCutOsc=ctx.createOscillator();revCutOsc.type="square";revCutOsc.frequency.value=13;revCutDepth=ctx.createGain();revCutDepth.gain.value=0;revCutOsc.connect(revCutDepth);revCutDepth.connect(revCutGain.gain);revCutOsc.start();
      bus.connect(offFilter);offFilter.connect(offGain);offGain.connect(enginePanner);
      bank=samples.slice(0,5).map(s=>voice(s,bus));buggyBank=buggyAnchors.map(rpm=>voice(buggyLoop(rpm),bus));
      tire=[spatial(),spatial()].map(p=>({...voice(samples[5],p),panner:p}));
      const rubberBuffer=skidLoop("rubber"),gravelBuffer=skidLoop("gravel");
      squeal=tire.map(v=>voice(rubberBuffer,v.panner));gravel=tire.map(v=>voice(gravelBuffer,v.panner));
      road=voice(samples[6],master);
      dustPanner=spatial();dustPanner.refDistance=27;dustPanner.rolloffFactor=.27;
      // A designed cinematic texture: quick sharp crack, low thud and granular layer, no recording of real armament.
      dustBuffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.23),ctx.sampleRate);const dustData=dustBuffer.getChannelData(0);let gritty=0,slowDust=0;
      for(let i=0;i<dustData.length;i++){const t=i/ctx.sampleRate,n=Math.random()*2-1;gritty=.47*gritty+.53*n;slowDust=.94*slowDust+.06*n;
        dustData[i]=clamp((n*.88+gritty*.38)*Math.exp(-t*92)*Math.min(1,t*1500)+(slowDust*1.14+Math.sin(2*Math.PI*(96*t-100*t*t))*.53)*Math.exp(-t*24)+(gritty-slowDust)*.24*Math.exp(-t*17),-.95,.95);}

      skyPanner=spatial();skyPanner.refDistance=115;skyPanner.rolloffFactor=.40;skyPanner.maxDistance=1000;boomPanner=spatial();boomPanner.refDistance=40;boomPanner.rolloffFactor=.28;
      function cinematic(kind,duration){const b=ctx.createBuffer(1,Math.floor(ctx.sampleRate*duration),ctx.sampleRate),d=b.getChannelData(0);let lo=0,mid=0,grain=0;
        for(let i=0;i<d.length;i++){const t=i/ctx.sampleRate,n=Math.random()*2-1;lo=.986*lo+.014*n;mid=.84*mid+.16*n;grain=.45*grain+.55*n;
          if(kind==='whoosh'){const a=Math.min(1,t/.045)*Math.exp(-t*1.65),whistle=Math.sin(2*Math.PI*(350*t+115*t*t));d[i]=clamp(a*(lo*2.35+(mid-lo)*1.8+(grain-mid)*.70+whistle*.12),-.98,.98);}
          else if(kind==='boom'){const a=Math.exp(-t*5.7),thump=Math.sin(2*Math.PI*(64*t-17*t*t));d[i]=clamp(Math.min(1,t*900)*((lo*3.8+thump*.54)*a+(n*.65+grain*.42)*Math.exp(-t*34)+(mid-lo)*.77*Math.exp(-t*3.4)),-.98,.98);}
          else{const pulse=Math.max(0,Math.sin(t*53+.32*Math.sin(t*14))),fade=Math.min(1,t/.035)*Math.min(1,(duration-t)/.17);d[i]=clamp(fade*((n*.56+grain*.44)*pulse**4+(lo*2.5+.18*Math.sin(t*390))*pulse**1.4+(mid-lo)*.42),-.98,.98);}
        }return b;}
      whooshBuffer=cinematic('whoosh',1.8);
      // Original short theatrical spark-and-air sound, independent of the jet sound.
      sparkBuffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.55),ctx.sampleRate);const spark=sparkBuffer.getChannelData(0);let airy=0,sub=0;
      for(let i=0;i<spark.length;i++){const t=i/ctx.sampleRate,n=Math.random()*2-1;airy=.7*airy+.3*n;sub=.97*sub+.03*n;const click=Math.exp(-t*58)*Math.min(1,t*1200),tail=Math.exp(-t*6.8)*Math.min(1,t*55);spark[i]=clamp((n*.66+sub*.8)*click+(airy-sub)*.62*tail,-.92,.92);}boomBuffer=await buffer('cinematic-impact.wav');burstBuffer=cinematic('burst',2.45);
      const aircraftPanner=spatial();aircraftPanner.refDistance=120;aircraftPanner.rolloffFactor=.45;aircraftPanner.maxDistance=1200;airlinerVoice={...voice(airlinerLoop(),aircraftPanner),panner:aircraftPanner};jetVoice={...voice(airlinerLoop(true),aircraftPanner),panner:aircraftPanner};
      shiftPanner=spatial();
      // The gearbox has its own mechanically speed-linked tone, with different gear ratios.
      whinePanner=spatial();whineGain=ctx.createGain();whineGain.gain.value=0;whineGain.connect(whinePanner);
      whineOsc=ctx.createOscillator();whineOsc.type='sine';whineOsc.frequency.value=180;whineOsc.connect(whineGain);whineOsc.start();
      whineHarmonic=ctx.createGain();whineHarmonic.gain.value=.18;whineHarmonic.connect(whineGain);
      whineOvertone=ctx.createOscillator();whineOvertone.type='sine';whineOvertone.frequency.value=360;whineOvertone.connect(whineHarmonic);whineOvertone.start();
      // A restrained original exhaust/gear-transition transient, not a purported vehicle recording.
      popBuffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.20),ctx.sampleRate);
      const data=popBuffer.getChannelData(0);let n=0,seed=91;
      for(let i=0;i<data.length;i++){let t=i/ctx.sampleRate;seed=(seed*1664525+1013904223)>>>0;let noise=(seed/4294967296)*2-1;n=.64*n+.36*noise;data[i]=(n*.64+Math.sin(2*Math.PI*(150*t-230*t*t))*.30+Math.sin(2*Math.PI*1800*t)*Math.exp(-t*85)*.12)*Math.exp(-t*29)*Math.min(1,t*1200);}
      collisionPanner=spatial();collisionPanner.refDistance=8;collisionPanner.rolloffFactor=.20;
      impactBus=ctx.createGain();impactBus.gain.value=.13;impactBus.connect(master);
      hitBuffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*.36),ctx.sampleRate);
      scrapeBuffer=ctx.createBuffer(1,Math.floor(ctx.sampleRate*1.1),ctx.sampleRate);
      for(const [buf,scrape] of [[hitBuffer,false],[scrapeBuffer,true]]){const d=buf.getChannelData(0);let n=0,slow=0;for(let i=0;i<d.length;i++){
          const t=i/ctx.sampleRate,noise=Math.random()*2-1;n=.42*n+.58*noise;slow=.93*slow+.07*noise;
          if(scrape){const texture=(n-slow)*.62+Math.sin(2*Math.PI*(1240*t+2.5*Math.sin(t*31)))*.13+Math.sin(2*Math.PI*(2350*t+3*Math.sin(t*17)))*.10;d[i]=texture*(.78+.20*Math.sin(2*Math.PI*38*t))*Math.min(1,t*120)*Math.min(1,(1.1-t)*120)}
          else{const metal=(Math.sin(2*Math.PI*718*t)+.55*Math.sin(2*Math.PI*1133*t)+.4*Math.sin(2*Math.PI*1778*t))*Math.exp(-t*19);const thump=Math.sin(2*Math.PI*(112*t-105*t*t))*.55*Math.exp(-t*20);d[i]=clamp((slow*.85+n*.50+metal*.30)*Math.exp(-t*14)+thump,-1,1)*Math.min(1,t*1200);}
      }}
      scrapeVoice=voice(scrapeBuffer,collisionPanner);scrapeVoice.gain.connect(impactBus);
      ready=true;document.documentElement.dataset.joltAudio='running-ferrari-hrtf';
      if(lastFrame)apply(lastFrame);updateAircraft();
    }catch(e){error=String(e);document.documentElement.dataset.joltAudio='error: '+error;console.warn('Jolt spatial audio:',error);}finally{starting=false;}
  }
  function gesture(){if(!ready&&!error)begin();else if(ctx?.state==='suspended')ctx.resume().catch(()=>{});}
  window.addEventListener('pointerdown',gesture,{passive:true});window.addEventListener('keydown',gesture,{passive:true});
  function transient(volume,pitch){
    window.JoltNitro?.exhaustPop?.(Math.min(1,volume*4));
    if(!ready||muted||paused||document.hidden||!popBuffer)return;
    const source=ctx.createBufferSource(),gain=ctx.createGain(),filter=ctx.createBiquadFilter();source.buffer=popBuffer;source.playbackRate.value=pitch;filter.type='lowpass';filter.frequency.value=1800;gain.gain.value=volume;source.connect(filter);filter.connect(gain);gain.connect(shiftPanner);source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};source.start();
  }
  function apply(a){
    if(!ready||!ctx||paused||document.hidden)return;
    const [lx,ly,lz,fx,fy,fz,ux,uy,uz,ex,ey,ez,ax,ay,az,bx,by,bz,rpm,speed,slip,drift,gas,ground]=a;
    const listener=ctx.listener;position(listener,lx,ly,lz);
    if(listener.forwardX){smooth(listener.forwardX,fx,.04);smooth(listener.forwardY,fy,.04);smooth(listener.forwardZ,fz,.04);smooth(listener.upX,ux,.04);smooth(listener.upY,uy,.04);smooth(listener.upZ,uz,.04);}else listener.setOrientation(fx,fy,fz,ux,uy,uz);
    position(enginePanner,(ax+bx)/2,(ay+by)/2+.35,(az+bz)/2);position(shiftPanner,(ax+bx)/2,(ay+by)/2-.15,(az+bz)/2);position(whinePanner,(ax+bx)/2,(ay+by)/2,(az+bz)/2);position(tire[0].panner,ax,ay,az);position(tire[1].panner,bx,by,bz);
    const now=ctx.currentTime,buggy=window.JoltVehicleSelect?.current()==='buggy',engineAnchors=buggy?buggyAnchors:anchors,maxRpm=Math.max(4500,drive.maxRpm||9200);
    const load=drive.gas ? clamp(drive.clutch,.0,1) : 0;
    // Capture the engine speed immediately before the clutch opens, then use a short
    // audible rev drop/blip across the real gear-change event rather than steady buzz.
    if(drive.shifting&&!previousShifting&&previousGear>0){
      shiftPending=true;shiftFromRpm=previousRpm;gearFrom=previousGear;shiftDetectedAt=now;shiftUntil=now+.20;
    }
    if(drive.gear>0&&previousGear>0&&drive.gear!==previousGear){
      if(!shiftPending){shiftFromRpm=previousRpm;gearFrom=previousGear;shiftDetectedAt=now;}
      gearTo=drive.gear;gearChangeAt=now;shiftPending=false;
      const ratios=drive.ratios||[3.077,2.185,1.626,1.286,1.028,.839,.693];
      shiftToRpm=clamp(shiftFromRpm*(ratios[gearTo-1]||1)/(ratios[gearFrom-1]||1),950,maxRpm);
      shiftUntil=now+.25;++events;transient(.11,gearTo>gearFrom?1.15:.83);
    }
    const shifting=drive.shifting||now<shiftUntil;
    let r=clamp(rpm,650,16000);
    if(now-gearChangeAt<.25){
      const t=clamp((now-gearChangeAt)/.25,0,1);
      const drop=shiftFromRpm+(shiftToRpm-shiftFromRpm)*Math.min(1,t*3.3);
      // Converge smoothly to the *actual* measured RPM immediately after the shift.
      const k=clamp((t-.35)/.65,0,1);
      r=drop*(1-k)+r*k;
    }
    if(lastThrottle>.5&&!drive.gas&&rpm>3200&&speed>18){overrunUntil=now+.22;transient(.05,.9+clamp(rpm/9000,0,.4));}
    previousGear=drive.gear;previousShifting=drive.shifting;lastThrottle=drive.gas?1:0;
    const rpmNorm=clamp((r-1000)/(maxRpm-1000),0,1);
    // Equal-power crossfades between adjacent recordings. The recorded rpm anchors
    // are the actual measured values from the CC BY-SA source, not invented pitches.
    let low=0;while(low<engineAnchors.length-2&&r>engineAnchors[low+1])low++;
    const blend=clamp((r-engineAnchors[low])/(engineAnchors[low+1]-engineAnchors[low]),0,1);
    const weights=engineAnchors.map((_,i)=>i===low?Math.sqrt(1-blend):i===low+1?Math.sqrt(blend):0);
    const atLimiter=drive.gas&&rpm>=maxRpm*.985; smooth(revCutGain.gain,atLimiter?.72:1,.03);smooth(revCutDepth.gain,atLimiter?.28:0,.03);const limiterPulse=1;
    bank.forEach((v,i)=>{smooth(v.gain.gain,buggy?0:weights[i],.09);smooth(v.source.playbackRate,clamp(r/anchors[i],.55,1.7),.045);});
    buggyBank.forEach((v,i)=>{smooth(v.gain.gain,buggy?weights[i]*1.3:0,.09);smooth(v.source.playbackRate,clamp(r/buggyAnchors[i],.55,1.55),.045);});document.documentElement.dataset.joltAudio=buggy?"running-buggy-four-cylinder-synth":"running-ferrari-hrtf";
    const engineBase=(.12+.15*rpmNorm)*limiterPulse;
    const gasGain=(engineBase+.34*load+.16*rpmNorm*load)*(shifting?.18:1);
    const coastGain=(engineBase*.72+.10*(1-load)*rpmNorm)*(now<overrunUntil?1.15:1);
    const hitActive=now<hitUntil,scrapeActive=now<scrapeUntil;
    const collisionDuck=hitActive?.49:scrapeActive?.70:1;
    smooth(scrapeVoice?.gain.gain,scrapeActive?scrapeStrength*.25:0,scrapeActive?.025:.085);
    if(scrapeVoice)smooth(scrapeVoice.source.playbackRate,.85+scrapeStrength*.55,.08);
    smooth(onGain.gain,gasGain*Math.sqrt(load)*collisionDuck,hitActive?.015:shifting?.025:.08);
    smooth(offGain.gain,coastGain*Math.sqrt(1-load)*(shifting?.6:1)*collisionDuck,.045);
    smooth(onFilter.frequency,buggy?1050+rpmNorm*2600+load*850:1600+rpmNorm*9400+load*1300,.065);
    smooth(presence.gain,buggy?-2+rpmNorm*1.1:1+rpmNorm*4.5+load*1.5,.075);
    smooth(offFilter.frequency,buggy?500+rpmNorm*1200:650+rpmNorm*2600,.13);
    const decel=Math.max(0,prevSpeed-speed);prevSpeed=speed;
    const mixes=[0,1].map(side=>{const a=wheelStates[side],b=wheelStates[side+2];const m=tireMix(a),n=tireMix(b);const loud=m.intensity>=n.intensity?a:b;return {rubber:Math.max(m.rubber,n.rubber),gravel:Math.max(m.gravel,n.gravel),base:Math.max(m.base,n.base),intensity:Math.max(m.intensity,n.intensity),loud};});
    const skid=Math.max(...mixes.map(m=>m.rubber+m.gravel+m.base));
    tire.forEach((v,i)=>{const m=mixes[i];if(m.loud?.contact)position(v.panner,m.loud.x,m.loud.y+.12,m.loud.z);
      smooth(v.gain.gain,m.base,.065);smooth(v.source.playbackRate,.84+.20*m.intensity+i*.055,.09);
      smooth(squeal[i].gain.gain,m.rubber,m.rubber>.03?.045:.11);smooth(squeal[i].source.playbackRate,.79+.32*m.intensity+i*.04,.09);
      smooth(gravel[i].gain.gain,m.gravel,m.gravel>.03?.045:.09);smooth(gravel[i].source.playbackRate,.78+.55*m.intensity+i*.055,.08);
    });
    const ratio=drive.ratios?.[Math.max(0,drive.gear-1)]||1;
    const whineHz=clamp(100+(speed/3.6)*ratio*15,100,1500);
    const whineVolume=drive.gear>0&&speed>7?(.010+.020*load)*clamp(speed/60,0,1)*(shifting?.18:1):0;
    smooth(whineGain.gain,whineVolume*(buggy?.32:1),.07);smooth(whineOsc.frequency,whineHz,.05);smooth(whineOvertone.frequency,whineHz*2.03,.05);
    const winter=!!window.JoltWinter?.active;
    if(winter){
      // Do not spend memory or HRTF processing on four winter voices on other maps.
      if(!snowAudio&&!snowUnavailable&&window.JoltSnowAudio)try{snowAudio=window.JoltSnowAudio.create(ctx,master)}catch(e){snowUnavailable=true;console.warn('Winter tire audio:',e)}
      snowAudio?.update(wheelStates,speed);
    }else if(snowAudio){snowAudio.stop();snowAudio=null;}
    const rolling=(winter?0:clamp(speed/220,0,1)*.13)+(window.JoltNitro?.active()?.065:0);smooth(road.gain.gain,rolling,.16);smooth(road.source.playbackRate,.68+.85*clamp(speed/180,0,1),.14);
    smooth(master.gain,level(),.06);
    const info={context:ctx.state,panners:5,rpm,audioRpm:r,speed,gear:drive.gear,clutch:drive.clutch,shifting,events,load,whineHz,whineVolume,traction:window.joltPowertrain.traction(),slip,profile:buggy?"buggy-four-cylinder":"ferrari",anchors:[engineAnchors[low],engineAnchors[low+1]],sampleMix:weights.map(v=>+v.toFixed(2)),engineGain:+((gasGain*Math.sqrt(load)+coastGain*Math.sqrt(1-load))*collisionDuck).toFixed(3),tireGain:skid,tireMix:mixes.map(({rubber,gravel,base,intensity})=>({rubber,gravel,base,intensity})),muted,winterMix:winter?snowAudio?.status():null,hitCount,scrapeCount,hitActive,scrapeActive,scrapeGain:scrapeVoice?.gain.gain.value||0};
    document.documentElement.dataset.joltAudioFrame=JSON.stringify(info);
    history.push(info);if(history.length>180)history.shift();
    if(history.length%6===0||history.length===180)document.documentElement.dataset.joltAudioTrace=JSON.stringify(history.slice(-120));
    previousRpm=rpm;
  }
  function collision(e){
    if(!ready||muted||paused||document.hidden||!collisionPanner||!Number.isFinite(e.x+e.y+e.z))return;
    position(collisionPanner,e.x,e.y,e.z);
    const strength=clamp(e.strength,.12,1),now=ctx.currentTime;
    if(e.type==='scrape'){scrapeCount++;scrapeStrength=clamp(.32+.68*strength,0,1);scrapeUntil=now+.19;smooth(scrapeVoice.gain.gain,scrapeStrength*.25,.02);return;}
    hitCount++;hitUntil=now+.28;if(strength>.45)window.JoltRadio?.duckFor(.38*strength,.45);
    const src=ctx.createBufferSource(),gain=ctx.createGain();src.buffer=hitBuffer;src.playbackRate.value=.90+Math.random()*.20;
    gain.gain.value=.18+.34*strength;src.connect(gain);gain.connect(collisionPanner);gain.connect(impactBus);
    src.onended=()=>{src.disconnect();gain.disconnect()};src.start();
  }
  function skyAccent(kind,a){if(!ready||paused||muted||document.hidden)return;const b=kind==='sky-sparks'?sparkBuffer:kind==='sky-whoosh'?whooshBuffer:kind==='ground-burst'?boomBuffer:burstBuffer,p=kind==='sky-whoosh'||kind==='sky-sparks'?skyPanner:boomPanner;if(!b||!p)return;window.JoltRadio?.duckFor(.72,kind==='ground-burst'?1.5:kind==='sky-whoosh'?1.2:1.9);position(p,a.x,a.y,a.z);const src=ctx.createBufferSource(),gain=ctx.createGain();src.buffer=b;src.playbackRate.value=.95+Math.random()*.09;gain.gain.value=kind==='sky-sparks'?1.22:kind==='sky-whoosh'?.98:kind==='ground-burst'?1.65:.84;src.connect(gain);gain.connect(p);src.onended=()=>{src.disconnect();gain.disconnect();};src.start();document.documentElement.dataset.joltSkyAccent=JSON.stringify({kind,x:a.x,y:a.y,z:a.z});}
  function dustAccent(a){if(!ready||paused||muted||document.hidden||!dustBuffer)return;window.JoltRadio?.duckFor(.55,.65);position(dustPanner,a.x,a.y,a.z);const src=ctx.createBufferSource(),gain=ctx.createGain();src.buffer=dustBuffer;src.playbackRate.value=.88+Math.random()*.23;gain.gain.value=.58+Math.random()*.12;src.connect(gain);gain.connect(dustPanner);src.onended=()=>{src.disconnect();gain.disconnect();};src.start();}
  function silence(){if(!ctx)return;snowAudio?.silence();hitUntil=0;scrapeUntil=0;shiftUntil=0;overrunUntil=0;lastThrottle=0;previousGear=0;previousShifting=false;shiftPending=false;wheelStates=[];for(const v of [...bank,...buggyBank,...tire,...squeal,...gravel,road,scrapeVoice,airlinerVoice,jetVoice].filter(Boolean))smooth(v.gain.gain,0,.02);for(const n of [onGain,offGain,whineGain,revCutDepth].filter(Boolean))smooth(n.gain,0,.02);if(master)smooth(master.gain,0,.015);}
  document.addEventListener('visibilitychange',()=>{if(document.hidden)silence();updateLabel();});
  window.JoltAudio={collision,skyAccent,dustAccent,aircraft(a){airlinerState=a;if(!a)document.documentElement.dataset.joltAirlinerAudio=JSON.stringify({gain:0,active:false});updateAircraft();},setPaused(v){const next=!!v;if(next===paused)return;paused=next;if(paused)silence();updateLabel();},tireState(w){wheelStates=w||[]},tireMix,
    driveState(gear,brake,gas,clutch,shifting,maxRpm,ratios){drive={gear,brake:!!brake,gas:!!gas,clutch:clamp(clutch,0,1),shifting:!!shifting,maxRpm,ratios};},
    update(...a){lastFrame=a;if(a[24]&&!ready&&!starting&&!error)begin();apply(a);},
    setMuted(v){muted=!!v;window.JoltRadio?.setMuted(muted);updateLabel();if(master)smooth(master.gain,level(),.035);},
    stop(){snowAudio?.stop();snowAudio=null;snowUnavailable=false;[...bank,...buggyBank,...tire,...squeal,...gravel,road,scrapeVoice,airlinerVoice,jetVoice].filter(Boolean).forEach(n=>{try{n.source.stop()}catch(e){}});try{whineOsc?.stop();whineOvertone?.stop();revCutOsc?.stop()}catch(e){}bank=[];buggyBank=[];tire=[];squeal=[];gravel=[];road=null;ready=false;if(ctx)ctx.close().catch(()=>{});ctx=null;},
    status(){return{ready,context:ctx?.state||'uninitialized',error,muted,paused,gear:drive.gear,events,voices:bank.length,volume,master:master?.gain.value||0,hitCount,scrapeCount,scrapeActive:!!ctx&&ctx.currentTime<scrapeUntil};}
  };
})();
