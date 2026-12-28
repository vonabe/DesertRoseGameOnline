/* Three independent native Jolt vehicles with path-following race AI. */
(() => {
 'use strict';
 const colors=[[.025,.22,.85],[.95,.72,.035],[.82,.86,.89],[.72,.18,.12],[.2,.7,.35],[.62,.31,.76],[.08,.67,.72]],names=['Синий','Жёлтый','Белый','Красный','Зелёный','Фиолетовый','Бирюзовый'];
 let botCount=3,lapCount=1;
 let path=JoltTerrain,pts=path.points,N=pts.length,startIndex=path.start,open=false; const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),angle=a=>Math.atan2(Math.sin(a),Math.cos(a));
 let ctx=null,requested=false,lastUi=0;
 const trackHUD=document.createElement('div');trackHUD.id='jolt-track-checkpoints';trackHUD.setAttribute('aria-live','off');trackHUD.style="position:fixed;top:15px;left:50%;transform:translateX(-50%);z-index:6;display:none;padding:8px 18px;border:1px solid #ffffff38;border-radius:8px;background:#162129d9;color:#f2f5f6;font:600 13px system-ui;text-align:center;pointer-events:none;white-space:nowrap";document.body.append(trackHUD);
 const missedHUD=document.createElement('div');missedHUD.id='jolt-checkpoint-missed';missedHUD.setAttribute('role','status');missedHUD.setAttribute('aria-live','polite');missedHUD.style="position:fixed;top:58px;left:50%;transform:translateX(-50%);z-index:9;display:none;width:max-content;max-width:92vw;padding:10px 20px;border:1px solid #ffc16b;border-radius:9px;background:#402817ed;color:#ffe4b4;font:700 clamp(13px,1.35vw,17px) system-ui;text-align:center;pointer-events:none;box-shadow:0 6px 25px #0007";document.body.append(missedHUD);
 function missedCheckpoint(number,distance=0){if(!ctx)return;ctx.checkpointMissed=number||0;ctx.missedDistance=Math.max(0,Math.round(distance));}
 function missedHud(c){
   const on=!!c?.checkpointMissed&&c.playerFinish===null&&c.countdown<=0&&(!window.JoltLobby||window.JoltLobby.screen?.()==='play');
   missedHUD.style.display=on?'block':'none';
   const label=on?'⚠ ЧЕКПОИНТ '+c.checkpointMissed+' ПРОПУЩЕН · Вернитесь назад'+(c.missedDistance?' ('+c.missedDistance+' м)':''):'';
   if(missedHUD.textContent!==label)missedHUD.textContent=label;
   document.documentElement.dataset.joltMissedCheckpoint=on?String(c.checkpointMissed):'';
 }
 let gateOffsets=[];
 // Ordered gates cover the entire loop. Start/finish is the last gate of each lap.
 // Use centerline samples, with a maximum 9 m half-width (the edge of the safety fence).
 function makeTrackGates(n,winter=false){const count=winter?Math.max(32,Math.ceil(path.length/445)):16;return Array.from({length:count},(_,i)=>Math.round(n*(i+1)/count));}
 const totalLaps=c=>Math.max(1,Math.min(10,Number(c.laps)||1));
 function gateAt(passed){return Math.floor(passed/gateOffsets.length)*N+gateOffsets[passed%gateOffsets.length]}
 function trackRaceInfo(c){
   if(!c||c.desert||!gateOffsets.length)return null;
   const laps=totalLaps(c),passed=Math.max(0,c.checkpointsPassed||0),all=gateOffsets.length*laps,done=c.playerFinish!==null;
   const lap=done?laps:Math.min(laps,Math.floor(passed/gateOffsets.length)+1),checkpoint=done?gateOffsets.length:passed%gateOffsets.length;
   const target=done?null:gateAt(Math.min(all-1,passed));
   const i=target===null?null:indexAt(startIndex+target);
   const pos=i===null?null:pts[i],gate=i===null?null:{index:i,x:pos[0],z:pos[1],heading:path.heading(i),finish:(passed+1)%gateOffsets.length===0,last:passed+1===all};
   return {lap,laps,checkpoint,total:gateOffsets.length,finished:done,target:gate,percent:Math.max(0,Math.min(100,100*c.progress/(N*laps)))};
 }
 function trackResetState(state,progress=state.progress||0){state.trackCursor=progress;state.checkpointsPassed=0;state.trackPrev=null;state.restoreNeeded=false;state.trackOff=0;state.trackMiss=0;state.checkpointMissed=0;state.missedDistance=0;}
 function trackRecovery(state,rewind=0){if(!gateOffsets.length)return state.index;const passed=state.checkpointsPassed||0,lo=passed?gateAt(passed-1):Math.min(0,state.trackCursor||0),hi=gateAt(passed)-2,cursor=clamp((state.trackCursor??state.progress??0)-rewind,lo,Math.max(lo,hi));return indexAt(startIndex+cursor);}
 function trackRecovered(state,index){
   if(!state||!gateOffsets.length)return;
   const passed=state.checkpointsPassed||0,lo=passed?gateAt(passed-1):Math.min(0,state.trackCursor||0),hi=gateAt(passed)-1;
   const relative=(index-startIndex+N)%N,reference=state.trackCursor??state.progress??0;
   const cursor=clamp(relative+Math.round((reference-relative)/N)*N,lo,Math.max(lo,hi));
   state.index=indexAt(startIndex+cursor);state.trackCursor=cursor;if(state.playerFinish===null||state.finish===null)state.progress=cursor;state.trackPrev=null;state.restoreNeeded=false;state.trackOff=0;state.trackMiss=0;
 }
 function updateTrack(c,state,p,dt){
   if(!gateOffsets.length)return false;
   if(!Number.isFinite(state.trackCursor))trackResetState(state,state.progress||0);
   const passed=state.checkpointsPassed||0,total=gateOffsets.length*totalLaps(c);
   const cursor=state.trackCursor,prev=state.trackPrev;state.trackPrev={x:p.x,y:p.y,z:p.z};
   if(passed>=total){state.progress=N*totalLaps(c);return true;}
   const next=gateAt(passed),last=passed?gateAt(passed-1):Math.min(0,cursor),idx=indexAt(startIndex+next),point=pts[idx],dir=path.heading(idx);
   if(prev&&c.countdown<=0&&Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z)<=20){
     let crossed=false;
     if(c.winter){
       // Same proximity-based feel as the desert. A physical encounter with
       // the current ordered marker counts in either direction.
       const travel=Math.hypot(p.x-prev.x,p.z-prev.z),dx=p.x-prev.x,dz=p.z-prev.z,den=dx*dx+dz*dz;
       const t=den>.0001?clamp(((point[0]-prev.x)*dx+(point[1]-prev.z)*dz)/den,0,1):0;
       const x=prev.x+dx*t,z=prev.z+dz*t,y=prev.y+(p.y-prev.y)*t;
       crossed=travel>.015&&Math.hypot(x-point[0],z-point[1])<=21&&y>=path.height(x,z)-.35&&y<=path.height(x,z)+8;
     }else if(Math.abs(cursor-next)<=6){
       const from=(prev.x-point[0])*dir[0]+(prev.z-point[1])*dir[1],to=(p.x-point[0])*dir[0]+(p.z-point[1])*dir[1];
       if(from<-.00001&&to>=-.00001&&to>from){
         const t=clamp(-from/(to-from),0,1),x=prev.x+(p.x-prev.x)*t,z=prev.z+(p.z-prev.z)*t,y=prev.y+(p.y-prev.y)*t;
         const side=-(x-point[0])*dir[1]+(z-point[1])*dir[0],ground=path.height(x,z);
         crossed=Math.abs(side)<=8.7&&y>=ground-.1&&y<=ground+8;
       }
     }
     if(crossed){state.checkpointsPassed=passed+1;state.trackMiss=0;
       if(state===c){missedCheckpoint(0);if(c.winter){state.trackCursor=next;state.index=idx;}c.gateFlashUntil=c.time+1.45;checkpointSound();}}
   }
   const done=state.checkpointsPassed>=total,newPassed=state.checkpointsPassed||0,newLast=newPassed?gateAt(newPassed-1):last,newNext=done?N*totalLaps(c):gateAt(newPassed);
   state.progress=done?N*totalLaps(c):clamp(state.trackCursor,newLast,newNext-1);
   state.trackOff=p.off>(c.winter?65:18)?state.trackOff+dt:0;state.trackMiss=cursor>newNext+5&&!done?state.trackMiss+dt:0;
   // Race navigation warning only; never alters player physics or progress.
   if(state===c&&c.countdown<=0&&!done){if(state.trackMiss>.15)state.checkpointMissed=newPassed%gateOffsets.length+1;if(state.checkpointMissed){const target=pts[indexAt(startIndex+newNext)];state.missedDistance=Math.round(Math.hypot(p.x-target[0],p.z-target[1]));}}
   // Human drivers may explore the entire winter map. Missing a gate does not
   // advance progress or force a reset; bots and mountain racing keep recovery.
   if(c.winter&&state===c)state.restoreNeeded=false;
   else if((state.trackOff>.40||state.trackMiss>.5||p.y<path.height(p.x,p.z)-4)&&!done&&c.countdown<=0)state.restoreNeeded=true;
   return done;
 }
 function trackHud(c){
   const t=trackRaceInfo(c),playing=!window.JoltLobby||window.JoltLobby.screen?.()==='play';
   trackHUD.style.display=t&&playing&&c.countdown<=0?'block':'none';if(!t||!playing||c.countdown>0)return;
   let distance='';
   if(t.target){const p=c.player.GetPosition(),m=Math.round(Math.hypot(t.target.x-p.GetX(),t.target.z-p.GetZ()));distance=' · '+(t.target.finish?(t.target.last?'Финиш':'Следующий круг'):'КП '+(t.checkpoint+1))+' через '+m+' м';}
   const flash=c.time<(c.gateFlashUntil||0);trackHUD.style.borderColor=flash?'#96f1c4':'#ffffff38';trackHUD.style.color=flash?'#b9ffcf':'#f2f5f6';
   trackHUD.textContent=(c.winter?'❄ Морозная долина · ':'')+(flash?'✓ КП ПРОЙДЕН · ':'')+(t.finished?'ФИНИШ · ':'')+'Круг '+t.lap+'/'+t.laps+' · КП '+t.checkpoint+'/'+t.total+distance;
 }

 const lights=document.createElement("div");lights.setAttribute("role","status");lights.setAttribute("aria-live","polite");lights.style="position:fixed;left:50%;top:32%;transform:translate(-50%,-50%);z-index:18;pointer-events:none;display:none;text-align:center;color:#fff;text-shadow:0 4px 15px #000;";const digit=document.createElement("div");digit.style="font:900 clamp(54px,9vw,132px) system-ui;line-height:1;letter-spacing:1px;";const lamps=document.createElement("div");lamps.style="display:flex;justify-content:center;gap:12px;margin-top:12px";const dots=Array.from({length:3},()=>{const q=document.createElement("span");q.style="width:28px;height:28px;border-radius:50%;border:2px solid #fff9;background:#46352e;box-shadow:0 2px 6px #0008";lamps.append(q);return q});lights.append(digit,lamps);document.body.append(lights);let beepCtx=null,lastCount=null;
 function beep(go){const a=window.JoltAudio?.status();if(!a||a.muted||!a.volume)return;try{beepCtx=beepCtx||new (window.AudioContext||window.webkitAudioContext)();if(beepCtx.state!=="running")beepCtx.resume().catch(()=>{});const o=beepCtx.createOscillator(),g=beepCtx.createGain(),now=beepCtx.currentTime;o.type="sine";o.frequency.value=go?880:520;g.gain.setValueAtTime(.0001,now);g.gain.exponentialRampToValueAtTime(Math.max(.001,Math.min(.075,a.volume*.06)),now+.018);g.gain.exponentialRampToValueAtTime(.0001,now+(go?.24:.12));o.connect(g);g.connect(beepCtx.destination);o.start(now);o.stop(now+(go?.25:.13));}catch{}}
 function checkpointSound(){const a=window.JoltAudio?.status?.();if(!a||a.muted||!a.volume)return;try{
   beepCtx=beepCtx||new (window.AudioContext||window.webkitAudioContext)();if(beepCtx.state!=="running")beepCtx.resume().catch(()=>{});
   const now=beepCtx.currentTime,volume=Math.min(.13,a.volume*.10);
   // Short original confirmation earcon: two soft, bright bell-like tones.
   for(const [hz,delay,peak] of [[880,0,1],[1320,.075,.85],[1760,.075,.19]]){const o=beepCtx.createOscillator(),g=beepCtx.createGain(),t=now+delay;o.type=peak<.25?"sine":"triangle";o.frequency.value=hz;g.gain.setValueAtTime(.0001,t);g.gain.exponentialRampToValueAtTime(Math.max(.0002,volume*peak),t+.009);g.gain.exponentialRampToValueAtTime(.0001,t+.25);o.connect(g);g.connect(beepCtx.destination);o.start(t);o.stop(t+.26);}
 }catch{}}
 function countdownUI(c){const n=c.countdown>0?Math.ceil(c.countdown):c.time<.95?0:null;if(n===null){lights.style.display="none";lastCount=null;return;}if(n===lastCount)return;lastCount=n;lights.style.display="block";digit.textContent=n===0?"СТАРТ!":String(n);digit.style.color=n===0?"#a8ffae":"#ffe9b0";dots.forEach((q,i)=>{q.style.background=n===0?"#65ed97":i<4-n?"#ff674c":"#46352e";q.style.boxShadow=n===0?"0 0 18px #65ed97":i<4-n?"0 0 17px #ff674c":"none";});beep(n===0);document.documentElement.dataset.joltCountdown=String(n);}

 const results=document.createElement('section');results.style='position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:20;background:#142236f5;border:1px solid #e6aa55;border-radius:12px;padding:24px;width:min(420px,80vw);color:#fff;font:15px system-ui;display:none;box-shadow:0 12px 60px #0009';
 const resultTitle=document.createElement('h2'),resultRows=document.createElement('div'),restart=document.createElement('button');resultTitle.style='margin:0 0 15px;color:#ffd899';restart.textContent='Начать гонку заново';restart.style='width:100%;margin-top:16px;padding:12px;background:#d19748;border:0;border-radius:6px;color:#151c26;font:700 15px system-ui;cursor:pointer';restart.onclick=()=>{requested=true;results.style.display='none';restart.blur();document.querySelector('#canvas')?.focus();};results.append(resultTitle,resultRows,restart);document.body.append(results);
 function finishPlayer(penalty=0){const c=ctx;if(!c||c.playerFinish!==null)return;
   c.penalty=Math.max(0,Number(penalty)||0);c.playerFinish=c.time+c.penalty;c.progress=c.desert?N-1-startIndex:N*totalLaps(c);c.index=c.desert?N-1:startIndex;if(!c.desert)c.checkpointsPassed=gateOffsets.length*totalLaps(c);
   results.style.display=window.JoltLobby?"none":"block";renderResults(c);window.JoltLobby?.finish?.(c);
 }
 function renderResults(c){const rows=[{name:"Ты",time:c.playerFinish,progress:c.progress},...c.cars.map(a=>({name:names[a.k],time:a.finish,progress:a.progress}))];rows.sort((a,b)=>(a.time??Infinity)-(b.time??Infinity)||b.progress-a.progress);c.finishRank=rows.findIndex(a=>a.name==='Ты')+1;c.winner=rows[0].name;resultTitle.textContent=c.finishRank===1?"Победа!":"Финиш · "+c.finishRank+"/"+rows.length;resultRows.replaceChildren();const winner=document.createElement("div");winner.textContent="Победитель: "+c.winner;winner.style="font-weight:700;color:#ffd899;margin-bottom:12px";resultRows.append(winner);
 for(const [i,row] of rows.entries()){const item=document.createElement("div");item.style="display:flex;justify-content:space-between;border-top:1px solid #ffffff22;padding:9px 0";const a=document.createElement("span"),b=document.createElement("span");a.textContent=(row.time===null?"—":i+1)+". "+row.name;b.textContent=row.time===null?"На трассе":Math.floor(row.time/60)+":"+String(Math.floor(row.time%60)).padStart(2,"0")+"."+Math.floor((row.time%1)*10);item.append(a,b);resultRows.append(item)}
 if(c.penalty){const p=document.createElement("div");p.textContent="Штраф за восстановление: +"+c.penalty+" с";p.style="color:#ffcb86;margin-top:8px";resultRows.append(p)}
 }

 const panel=document.createElement('div');panel.id='race-panel';panel.style='position:fixed;right:13px;top:151px;width:205px;color:#dcf4ff;z-index:5;font:13px system-ui;';
 const button=document.createElement('button');button.textContent='Гонка · '+botCount+' соперников';button.style='width:100%;padding:12px;border:0;background:#163b4b;color:#9cf4ea;text-align:left;cursor:pointer;font:600 14px system-ui;border-radius:4px;';
 const difficulty=document.createElement('select');difficulty.setAttribute('aria-label','Сложность соперников');difficulty.style='width:100%;margin-top:5px;padding:8px;background:#102832;color:#b1e9e3;border:1px solid #3b5f6b;border-radius:4px;font:13px system-ui;';
 for(const [id,label] of [['easy','Новичок'],['sport','Спорт'],['pro','Профи']]){const opt=document.createElement('option');opt.value=id;opt.textContent=label;difficulty.append(opt)}
 difficulty.value='sport';difficulty.onchange=()=>{difficulty.blur();document.querySelector('#canvas')?.focus();};
 const skill={easy:{top:130,lat:1.00,brake:7,torque:700,assist:.16},sport:{top:192,lat:1.40,brake:9.8,torque:900,assist:.42},pro:{top:235,lat:1.72,brake:11.0,torque:980,assist:.49}};
 const info=document.createElement('div');info.style='display:none;margin-top:6px;padding:10px;background:#102832d9;border-radius:5px;font:600 14px system-ui;';panel.append(button,difficulty,info);document.body.append(panel);
 button.onclick=()=>{requested=true;button.blur();document.querySelector('#canvas')?.focus();};
 function indexAt(i){return open?clamp(i,0,N-1):(i%N+N)%N}
 function configure(desert,winter=false){
   open=false;path=winter?window.JoltWinter.course:desert?window.JoltDesert.course:JoltTerrain;
   pts=path.points;N=pts.length;startIndex=path.start;gateOffsets=desert?[]:makeTrackGates(N,winter);
 }
 function positionAt(index,lane=0){return path.offset(indexAt(index),lane,1.05)}
 function place(c,body,index,lane){const {jolt,bi}=c,p=positionAt(index,lane),t=path.heading(indexAt(index)),yaw=Math.atan2(t[0],t[1]),v=new jolt.Vec3(...p);
   const prior=positionAt(index-1,lane),ahead=positionAt(index+1,lane),pitch=c.desert?0:-Math.atan2(ahead[1]-prior[1],Math.hypot(ahead[0]-prior[0],ahead[2]-prior[2]));
   const cy=Math.cos(yaw/2),sy=Math.sin(yaw/2),cp=Math.cos(pitch/2),sp=Math.sin(pitch/2),q=new jolt.Quat(cy*sp,sy*cp,-sy*sp,cy*cp),zero=new jolt.Vec3(0,0,0);
   bi.SetPositionAndRotation(body.GetID(),v,q,jolt.EActivation_Activate);bi.SetLinearAndAngularVelocity(body.GetID(),zero,zero);jolt.destroy(v);jolt.destroy(q);jolt.destroy(zero);
 }
 function createCar(c,k,idx,lane){
   const {jolt,bi,system,player,tester}=c,point=positionAt(idx,lane),t=path.heading(indexAt(idx)),heading=Math.atan2(t[0],t[1]),pos=new jolt.Vec3(...point),rot=new jolt.Quat(0,Math.sin(heading/2),0,Math.cos(heading/2));
   const bcs=jolt.JoltNew.prototype.BodyCreationSettings__2(player.GetShape(),pos,rot,jolt.EMotionType_Dynamic,1);
   bcs.set_mOverrideMassProperties(jolt.EOverrideMassProperties_CalculateInertia);bcs.get_mMassPropertiesOverride().set_mMass(c.buggy?1020:1350);bcs.set_mLinearDamping(.009);bcs.set_mFriction(.8);
   const body=bi.CreateBody(bcs);bi.AddBody(body.GetID(),jolt.EActivation_Activate);jolt.destroy(bcs);jolt.destroy(pos);jolt.destroy(rot);
   const vs=new jolt.VehicleConstraintSettings(),cs=new jolt.WheeledVehicleControllerSettings(),wa=new jolt.ArrayWheelSettings(),wheels=[];
   vs.set_mMaxPitchRollAngle(Math.PI);
   for(let i=0;i<4;i++){const w=new jolt.WheelSettingsWV();w.get_mPosition().Set(...(c.buggy?window.JoltVehicleSelect.mount(i):[i%2?-0.91:.91,-.14,i<2?1.30:-1.30]));w.set_mRadius(c.buggy?.40:.36);w.set_mWidth(c.buggy?.30:.24);w.set_mSuspensionMinLength(c.buggy?.16:.18);w.set_mSuspensionMaxLength(c.buggy?.60:.48);w.get_mSuspensionSpring().set_mFrequency(c.buggy?1.85:2.1);w.get_mSuspensionSpring().set_mDamping(c.buggy?.95:.76);
     w.set_mMaxSteerAngle(i<2?.58:0);w.set_mMaxBrakeTorque(2100);w.set_mMaxHandBrakeTorque(i<2?0:4000);
     const lat=w.get_mLateralFriction();lat.Clear();lat.AddPoint(0,0);lat.AddPoint(4,i<2?2.10:1.75);lat.AddPoint(15,i<2?1.8:1.4);lat.AddPoint(35,1.05);lat.AddPoint(90,.85);
     const lon=w.get_mLongitudinalFriction();lon.Clear();lon.AddPoint(0,0);lon.AddPoint(.08,1.9);lon.AddPoint(.30,1.5);lon.AddPoint(1,1.2);lon.AddPoint(5,1.2);wa.push_back(w);wheels.push(w);
   }
   vs.set_mWheels(wa);vs.set_mController(cs);
   const diff=cs.get_mDifferentials();diff.resize(c.buggy?2:1);if(c.buggy){for(let axle=0;axle<2;axle++){const d=diff.at(axle);d.set_mLeftWheel(axle*2);d.set_mRightWheel(axle*2+1);d.set_mDifferentialRatio(5.35);d.set_mEngineTorqueRatio(axle===0?.45:.55);d.set_mLimitedSlipRatio?.(2.6);}cs.set_mDifferentialLimitedSlipRatio?.(2.6);}else{diff.at(0).set_mLeftWheel(2);diff.at(0).set_mRightWheel(3);diff.at(0).set_mDifferentialRatio(5.143);}
   const eng=cs.get_mEngine(),trans=cs.get_mTransmission();eng.set_mMinRPM(1000);eng.set_mMaxRPM(9200);eng.set_mMaxTorque(c.buggy?(c.winter&&c.difficulty==='easy'?385:455)+k*(c.winter?12:20):c.skill.torque*(c.winter&&c.difficulty==='easy'?.85:1)+k*(c.winter?20:35));trans.set_mShiftUpRPM(8650);trans.set_mShiftDownRPM(3900);trans.set_mClutchStrength(32);
   const gears=trans.get_mGearRatios();gears.clear();for(const r of [3.077,2.185,1.626,1.286,1.028,.839,.693])gears.push_back(r);
   const anti=vs.get_mAntiRollBars();anti.resize(2);for(let i=0;i<2;i++){const a=anti.at(i);a.set_mLeftWheel(i*2);a.set_mRightWheel(i*2+1);a.set_mStiffness(c.buggy?720:1000);}
   const vehicle=new jolt.VehicleConstraint(body,vs);vehicle.AddRef();vehicle.SetVehicleCollisionTester(tester);system.AddConstraint(vehicle);system.AddStepListener__1(vehicle);
   const controller=jolt.wrapPointer(jolt.getPointer(vehicle.GetController()),jolt.WheeledVehicleController);
   const terrainFriction=c.winter?window.JoltWinter.attachFriction(jolt,vehicle):c.desert&&window.JoltDesertLOD?.useHeightField?window.JoltDesertFriction.attach(jolt,vehicle):null;
   return {body,vehicle,controller,terrainFriction,vs,cs,wa,wheels,k,lane,passLane:lane,index:indexAt(idx),progress:idx-startIndex,steer:0,gas:0,brake:1,stuck:0,recovery:0,finish:null,peak:0,prevX:point[0],prevZ:point[2]};
 }
 function stop(){requested=false;window.JoltBoostPads?.clear();window.JoltRadio?.setCountdown(false);lights.style.display="none";lastCount=null;
   results.style.display="none";info.style.display='none';trackHUD.style.display="none";missedHud(null);if(!ctx)return;const c=ctx;ctx=null;
   for(const a of c.cars){try{c.system.RemoveStepListener__1(a.vehicle);c.system.RemoveConstraint(a.vehicle);if(a.terrainFriction)c.jolt.destroy(a.terrainFriction);a.vehicle.Release();const id=a.body.GetID();c.bi.RemoveBody(id);c.bi.DestroyBody(id);}catch(e){console.warn('Race cleanup',e)}}
   try{c.jolt.destroy(c.right);c.jolt.destroy(c.up);c.jolt.destroy(c.forward);c.jolt.destroy(c.force);}catch(e){}
   info.style.display='none';button.textContent='Гонка · '+botCount+' соперников';
 }
 function start(jolt,systemPtr,biPtr,playerPtr,testerPtr,desert=false,winter=false){
   stop();configure(desert,winter);window.JoltBoostPads?.configure(path,winter?"winter":desert?"desert":"mountain");lastUi=0;
   const c={jolt,system:jolt.wrapPointer(systemPtr,jolt.PhysicsSystem),bi:jolt.wrapPointer(biPtr,jolt.BodyInterface),player:jolt.wrapPointer(playerPtr,jolt.Body),tester:testerPtr,cars:[],skill:{...skill[difficulty.value]},difficulty:difficulty.value,countdown:3,time:0,tick:0,index:startIndex,progress:0,playerFinish:null,right:new jolt.Vec3(0,1,0),up:new jolt.Vec3(1,0,0),forward:new jolt.Vec3(0,0,1),force:new jolt.Vec3(0,0,0)};
   ctx=c;c.desert=desert;c.winter=winter;c.laps=desert?1:lapCount;c.buggy=window.JoltVehicleSelect.current()==="buggy";if(desert){c.skill.top=Math.min(c.skill.top,152);c.skill.lat*=.8;c.skill.assist*=.55;}if(winter){c.skill.top=Math.min(c.skill.top,c.difficulty==='easy'?118:c.difficulty==='pro'?172:156);c.skill.lat*=.60;c.skill.brake*=.68;c.skill.assist*=.45;}
   // Shared deterministic grid: a different slot for every real player, then bots.
   // Fixed desert front index provides room for four rows without wrapping through the finish.
   const grid=slot=>({index:(desert?Math.max(startIndex,6):startIndex)-2*Math.floor(slot/3),lane:[0,-1,1][slot%3]*(desert?5:3.4)});
   try{const slot=window.JoltLobby?.slot()||0,start=grid(slot),humans=Math.max(1,Math.min(5,window.JoltLobby?.humanSlots?.()||1));
     place(c,c.player,start.index,start.lane);c.index=indexAt(start.index);c.progress=start.index-startIndex;if(!desert)trackResetState(c,c.progress);
     for(let k=0;k<botCount;k++){const a=grid(humans+k);const racer=createCar(c,k,a.index,a.lane);if(!desert)trackResetState(racer,racer.progress);c.cars.push(racer);}}
   catch(e){console.error('Race start',e);stop();info.style.display='block';info.textContent='Не удалось создать соперников';window.JoltLobby?.routeFailed?.('Не удалось подготовить заезд: '+(e?.message||String(e)));return false;}
   window.JoltRadio?.setCountdown(true);info.style.display='block';button.textContent='Перезапустить гонку';info.textContent='Старт через 3…';
   document.documentElement.dataset.joltRace=JSON.stringify({cars:c.cars.length,countdown:3,progress:0});return true;
 }
 function locate(body,state){
   const pos=body.GetPosition(),x=pos.GetX(),z=pos.GetZ();let best=1e9,delta=0;
   if(open){const idx=clamp(Math.round(z/10),0,N-1);state.index=idx;state.progress=Math.max(0,idx-startIndex);best=(x-pts[idx][0])**2+(z-pts[idx][1])**2;}
   else{
     for(let j=-5;j<=12;j++){const k=indexAt(state.index+j),a=pts[k],v=(x-a[0])**2+(z-a[1])**2;if(v<best){best=v;delta=j;}}
     if(!ctx?.desert&&!Number.isFinite(state.trackCursor))trackResetState(state,state.progress||0);
     if(ctx?.winter&&state===ctx&&best>4900){
       const g=window.JoltWinter.nearestIndex(x,z),d=window.JoltWinter.distance(x,z);delta=((g-state.index+N*2+Math.floor(N/2))%N)-Math.floor(N/2);
       if(d<600){state.index=g;state.trackCursor+=delta;}best=d*d;
     }else if(best<(ctx?.desert||ctx?.winter?4900:225)&&delta!==0){state.index=indexAt(state.index+delta);if(ctx?.desert)state.progress+=delta;else state.trackCursor+=delta;}
   }
   return{x,z,y:pos.GetY(),off:Math.sqrt(best)};
 }
 function cornerLimit(index,g){
   const ta=path.heading(indexAt(index-2)),tb=path.heading(indexAt(index+2)),delta=Math.abs(angle(Math.atan2(tb[0],tb[1])-Math.atan2(ta[0],ta[1])));
   let distance=0;for(let j=-2;j<2;j++){const v=pts[indexAt(index+j)],w=pts[indexAt(index+j+1)];distance+=Math.hypot(w[0]-v[0],w[1]-v[1])}
   if(delta<.035)return 350;return Math.sqrt(9.81*g*distance/delta)*3.6;
 }
 function plannedSpeed(c,a,index,speed){
   const g=c.skill.lat*(.94+a.k*.05),top=c.skill.top+5*(a.k-1),brake=c.skill.brake;
   let cap=top,d=0;
   for(let j=0;j<=19;j++){
     const idx=indexAt(index+j);
     if(j){const v=pts[indexAt(idx-1)],w=pts[idx];d+=Math.hypot(w[0]-v[0],w[1]-v[1]);}
     const ice=c.winter&&window.JoltWinter.surface(...pts[idx])==='ice',corner=Math.min(cornerLimit(idx,ice?g*.32:g),ice?(c.difficulty==='easy'?76:c.difficulty==='pro'?110:95):top),approach=Math.sqrt((corner/3.6)**2+2*(ice?brake*.48:brake)*Math.max(0,d-speed/3.6*.24))*3.6;
     cap=Math.min(cap,approach);
   }
   return Math.max(c.winter?26:45,cap);
 }
 function control(c,a,dt){
   if(a.finish!==null&&c.desert){a.gas=0;a.brake=1;a.controller.SetDriverInput(0,0,1,0);return;}
   const p=locate(a.body,a),vel=a.body.GetLinearVelocity(),speed=Math.hypot(vel.GetX(),vel.GetY(),vel.GetZ())*3.6;
   a.peak=Math.max(a.peak,speed);const finishProgress=c.desert?N-1-startIndex:N*totalLaps(c);
   if(a.finish===null&&(c.desert?a.progress>=finishProgress:updateTrack(c,a,p,dt))){a.progress=finishProgress;a.finish=c.time;a.finishCursor=a.trackCursor;}
   if(a.finish!==null&&c.desert){a.gas=0;a.brake=1;a.controller.SetDriverInput(0,0,1,0);return;}
   if(speed<7&&c.countdown<=0)a.stuck+=dt;else a.stuck=Math.max(0,a.stuck-dt*3);
   if(a.stuck>4.5||p.off>(c.desert||c.winter?70:18)||p.y<-3||a.restoreNeeded){
     const recoverIndex=c.desert?indexAt(a.index):a.finish===null?trackRecovery(a,2):a.index;
     // Recover in an alternate usable lane instead of repeatedly putting a stalled bot
     // in the same collision. Never award the next unpassed gate during recovery.
     const lane=c.desert?a.lane:[-2.8,0,2.8][(a.k+a.recovery+1)%3];
     place(c,a.body,recoverIndex,lane);if(!c.desert&&a.finish===null)trackRecovered(a,recoverIndex);
     // Clear stale wheel spin and high gear from the pre-recovery crash. On a slope
     // a stopped car trying to pull away in third gear can remain stationary forever.
     if(!c.desert){try{for(let i=0;i<4;i++)a.vehicle.GetWheel(i).SetAngularVelocity(0);const transmission=a.controller.GetTransmission(),engine=a.controller.GetEngine();transmission.Set(1,0);engine.SetCurrentRPM(engine.get_mMinRPM());}catch(e){console.warn('AI drivetrain recovery',e)}
       a.recoveredUntil=c.time+1.6;a.passLane=lane;a.gas=0;a.brake=0;a.steer=0;}
     a.stuck=0;a.recovery++;a.controller.SetDriverInput(0,0,c.desert?1:0,0);return;
   }
   // Lane offset eases towards the center in tight corners, giving room to pass.
   const near=a.index,t0=path.heading(near),t1=path.heading(indexAt(near+5)),bend=Math.abs(angle(Math.atan2(t1[0],t1[1])-Math.atan2(t0[0],t0[1])));
   const look=Math.round(clamp(2+speed/34,c.winter&&bend>.48?2:3,c.winter&&bend>.48?4:8)),target=path.offset(indexAt(near+look),a.passLane*Math.max(.35,1-bend),0);
   const f=a.body.GetRotation().MulVec3(c.forward),bearing=Math.atan2(target[0]-p.x,target[2]-p.z),current=Math.atan2(f.GetX(),f.GetZ()),err=angle(bearing-current);
   const desired=clamp(-err*1.75,-.78,.78);a.steer+=clamp(desired-a.steer,-.24,.24);a.targetYaw=clamp(err*2.7,-1.05,1.05);
   let targetSpeed=Math.max(c.winter?25:42,plannedSpeed(c,a,near,speed)-Math.abs(err)*43-Math.max(0,p.off-(c.desert?12:c.winter?5:3))*(c.desert?2:c.winter?5:10));
   if(a.padBoost>0&&Math.abs(err)<.28)targetSpeed+=28;if(a.finish!==null&&!c.desert)targetSpeed=Math.min(targetSpeed,65);
   // Brake before the next car if it occupies the same lane and is genuinely close.
   const ahead=[c.player,...c.cars.filter(r=>r!==a).map(r=>r.body)];let desiredLane=a.lane;
   for(const b of ahead){const pp=b.GetPosition(),dx=pp.GetX()-p.x,dz=pp.GetZ()-p.z,along=dx*f.GetX()+dz*f.GetZ(),side=dx*f.GetZ()-dz*f.GetX();if(along>0&&along<22&&Math.abs(side)<2.6){desiredLane=clamp(a.passLane+(side>=0?2.7:-2.7),c.desert?-12:c.winter?-5:-3.1,c.desert?12:c.winter?5:3.1);if(along<9&&Math.abs(side)<1.9)targetSpeed=Math.min(targetSpeed,Math.max(18,along*5));}}
   a.passLane+=(desiredLane-a.passLane)*.12;a.gas=clamp((targetSpeed-speed)/10,0,1);a.brake=clamp((speed-targetSpeed)/11,0,1);
   if(c.countdown>0){a.gas=0;a.brake=1;a.steer=0;}else if(c.time<(a.gameStumbleUntil||0)){a.gas*=.42;a.steer*=.65;}
   a.controller.SetDriverInput(a.gas,a.steer,a.brake,0);if(a.gas>.03)c.bi.ActivateBody(a.body.GetID());
 }
 // Arcade race equalizer: occasional purely game-rule setbacks for the first two
 // competitors only. Independent of aircraft, projectiles, damage, or physical blast simulation.
 function leaderOrder(c){
   const peers=window.JoltLobby?.remoteRacers?.()||[];
   return [{id:'player',body:c.player,progress:c.progress,finish:c.playerFinish},...c.cars.map(a=>({id:a.k,body:a.body,progress:a.progress,finish:a.finish,ai:a})),...peers.map(a=>({...a,remote:true}))]
     .sort((a,b)=>(a.finish??Infinity)-(b.finish??Infinity)||b.progress-a.progress||String(a.id).localeCompare(String(b.id)));
 }
 function shared(){return window.JoltWorldEvents;}
 function sceneAnchor(){
   const c=ctx;if(!c||c.countdown>0||c.playerFinish!==null)return null;
   const first=leaderOrder(c).slice(0,2).find(a=>a.finish===null&&a.body);if(!first)return null;
   const index=first.ai?.index??c.index,point=pts[indexAt(index)],dir=path.heading(indexAt(index)),v=first.body.GetLinearVelocity();
   if(!point||!dir)return null;return{x:point[0],z:point[1],y:path.height(point[0],point[1]),heading:Math.atan2(dir[0],dir[1]),speed:Math.hypot(v.GetX(),v.GetZ())*3.6};
 }
 function scheduleSetback(kind){
   const c=ctx;if(shared()?.guest()||!c||c.countdown>0||(c.playerFinish!==null&&!shared()?.host()))return false;
   if(c.eventQueue?.length||!leaderOrder(c).slice(0,2).some(a=>a.finish===null))return false;
   c.eventQueue=Array.from({length:kind==='scenery'?5:3},(_,i)=>({at:c.time+.18+i*(kind==='scenery'?1.0:1.55),kind}));return true;
 }
 function racerPosition(racer){
   if(racer.remote){const a=racer.pose?.[0];return a?{x:a[0],y:a[1],z:a[2],fx:2*(a[3]*a[5]+a[6]*a[4]),fz:1-2*(a[3]*a[3]+a[4]*a[4])}:null;}
   const b=racer.body;if(!b)return null;const p=b.GetPosition(),f=b.GetRotation().MulVec3(ctx.forward);
   return {x:p.GetX(),y:p.GetY(),z:p.GetZ(),fx:f.GetX(),fz:f.GetZ()};
 }
 // Abstract racing-game modifier: the machine which owns a physical body applies
 // the same existing local vehicle response. Remote clients never choose results.
 function applyModifier(c,racer,side,variant,kind=variant==='minor'?'incidental':'modifier'){
   if(racer.finish!==null||!racer.body)return false;
   const body=racer.body,idNumber=id=>typeof id?.GetIndexAndSequenceNumber==='function'?id.GetIndexAndSequenceNumber():id;
   if(racer.id!=='player'&&(body===c.player||idNumber(body.GetID())===idNumber(c.player.GetID())))return false;
   const vx=body.GetLinearVelocity(),a=body.GetAngularVelocity(),f=body.GetRotation().MulVec3(c.forward),fx=f.GetX(),fz=f.GetZ(),h=Math.hypot(fx,fz)||1,rx=fz/h,rz=-fx/h;
   const playerV=c.player.GetLinearVelocity(),before=[playerV.GetX(),playerV.GetY(),playerV.GetZ()];
   const strength=variant==='minor'?.38:1;
   const kick=new c.jolt.Vec3(vx.GetX()*(1-.24*strength)+rx*side*8.0*strength,Math.max(vx.GetY(),8.2*strength),vx.GetZ()*(1-.24*strength)+rz*side*8.0*strength);
   const wobble=new c.jolt.Vec3(a.GetX()+fx*side*.66*strength,a.GetY()+side*.58*strength,a.GetZ()+fz*side*.66*strength);
   if(typeof body.SetLinearVelocity==='function'&&typeof body.SetAngularVelocity==='function'){body.SetLinearVelocity(kick);body.SetAngularVelocity(wobble);}else c.bi.SetLinearAndAngularVelocity(body.GetID(),kick,wobble);
   c.bi.ActivateBody(body.GetID());c.jolt.destroy(kick);c.jolt.destroy(wobble);
   const v=c.player.GetLinearVelocity();const delta=Math.hypot(v.GetX()-before[0],v.GetY()-before[1],v.GetZ()-before[2]);
   c.eventAudit||=[];c.eventAudit.push({id:racer.id,playerDelta:+delta.toFixed(3),rank:leaderOrder(c).findIndex(a=>a.id===racer.id)+1,kind});c.eventAudit=c.eventAudit.slice(-20);document.documentElement.dataset.joltLeaderAudit=JSON.stringify(c.eventAudit);
   if(racer.ai)racer.ai.gameStumbleUntil=c.time+1.15;else c.playerStumbleUntil=c.time+1.4;
   return true;
 }
 function arcadeSetback(c,racer,hit,side,kind){
   if(racer.finish!==null)return false;
   if(racer.id==='player'&&kind!=='incidental'&&leaderOrder(c).findIndex(a=>a.id==='player')>=2)return false;
   const pos=racerPosition(racer);if(!pos)return false;
   const {x,z,fx,fz}=pos,h=Math.hypot(fx,fz)||1,rx=fz/h,rz=-fx/h,floor=window.JoltTerrain?.height(x,z)??pos.y-.5;
   // Staged visual marker for a racing-game event, not a ballistic calculation.
   const offset=hit?1.4:5.4+Math.random()*3;
   if(kind==='flyby')window.JoltSkyVFX?.raceRibbon?.(x,z,Math.atan2(fx,fz),side);
   if(kind!=='incidental'&&(hit||kind!=='flyby'))window.JoltSkyVFX?.raceBurst?.(x+side*rx*offset,floor+.09,z+side*rz*offset);
   if(!hit)return false;
   if(kind!=='incidental')c.lastSetbackMarker={x:x+side*rx*offset,y:floor+.09,z:z+side*rz*offset};
   const variant=kind==='incidental'?'minor':'normal';
   if(racer.remote)return !!shared()?.publish('race-modifier',{player:racer.id,side,variant});
   return applyModifier(c,racer,side,variant,kind);
 }
 shared()?.on('race-modifier',m=>{
   const c=ctx;if(!c||c.countdown>0||c.playerFinish!==null||!shared()?.guest()||m.player!==window.JoltLobby?.localId?.())return;
   applyModifier(c,{id:'player',body:c.player,finish:c.playerFinish},m.side,m.variant);
 });
 function runSetbacks(c,random=Math.random){
   if(shared()?.guest()||!c.eventQueue?.length||c.countdown>0||(c.playerFinish!==null&&!shared()?.host()))return;
   while(c.eventQueue.length&&c.eventQueue[0].at<=c.time){
     const event=c.eventQueue.shift(),order=leaderOrder(c),leaders=order.slice(0,2).filter(a=>a.finish===null);c.eventCooldown||={};c.eventHistory||=[];
     const nearby=new Set();for(let i=0;i<leaders.length;i++){const a=leaders[i],ready=(c.eventCooldown[a.id]??-100)<c.time,hit=ready&&random()<.58,side=random()<.5?-1:1;
       const applied=arcadeSetback(c,a,hit,side,event.kind);if(applied)c.eventCooldown[a.id]=c.time+1.6;
       c.eventHistory.push({at:+c.time.toFixed(2),rank:order.indexOf(a)+1,id:a.id,hit:applied,kind:event.kind});
       if(applied){const p=c.lastSetbackMarker;for(const b of order.slice(2)){if(b.finish!==null)continue;const q=racerPosition(b);if(p&&q&&Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)<4.2)nearby.add(b.id);}}
     }
     for(const b of order.slice(2))if(nearby.has(b.id)&&(c.eventCooldown[b.id]??-100)<c.time&&random()<.28){
       const applied=arcadeSetback(c,b,true,random()<.5?-1:1,'incidental');if(applied){c.eventCooldown[b.id]=c.time+1.6;c.eventHistory.push({at:+c.time.toFixed(2),rank:order.indexOf(b)+1,id:b.id,hit:true,kind:'incidental'});}
     }
     c.eventHistory=c.eventHistory.slice(-24);document.documentElement.dataset.joltLeaderEvents=JSON.stringify(c.eventHistory);
   }
 }
 function update(systemPtr,dt){
   const c=ctx;if(!c||joltPointer(c.system)!==systemPtr)return;
   if(c.countdown>0){c.countdown=Math.max(0,c.countdown-dt);if(c.countdown===0)window.JoltRadio?.setCountdown(false);}else c.time+=dt;countdownUI(c);
   if((c.tick++%8)===0){if(c.playerFinish===null){if(c.desert&&window.JoltDesert.raceProgress){const p=window.JoltDesert.raceProgress();c.index=p.index;c.progress=p.progress;}else{const pos=locate(c.player,c);if(updateTrack(c,c,pos,dt*8))finishPlayer(0);}}for(const a of c.cars)control(c,a,dt*8);runSetbacks(c);}
   // Same kind of mild arcade force/torque support as the player, applied to each actual body.
   if(c.countdown<=0)for(const a of c.cars){
     if(!a.body.IsActive()||c.time<(a.gameStumbleUntil||0))continue;
     const contacts=[0,1,2,3].filter(i=>a.vehicle.GetWheel(i).HasContact()).length;
     const p=a.body.GetPosition(),near=p.GetY()-path.height(p.GetX(),p.GetZ())<1.8;
     const bonus=window.JoltBoostPads?.step(a,p.GetX(),p.GetY(),p.GetZ(),contacts,dt,a.finish===null);a.padBoost=bonus?.left||0;
     if(bonus?.accel>0){const v=a.body.GetLinearVelocity(),speed=Math.hypot(v.GetX(),v.GetZ()),f=a.body.GetRotation().MulVec3(c.forward),amount=bonus.accel*(c.buggy?1020:1350)*clamp((60-speed)/8,0,1);c.force.Set(f.GetX()*amount,0,f.GetZ()*amount);a.body.AddForce(c.force);}
     if(contacts<2&&(!near||c.desert))continue;
     const v=a.body.GetLinearVelocity(),vx=v.GetX(),vz=v.GetZ(),speed=Math.hypot(vx,vz),f=a.body.GetRotation().MulVec3(c.forward),fx=f.GetX(),fz=f.GetZ(),fy=f.GetY();
     if(Math.abs(fy)<.35){
       if(a.gas>.15&&speed<45){const launch=!c.desert&&c.time<(a.recoveredUntil||0)&&speed<6?.23:0,f0=(c.desert?1350:c.buggy?1020:1350)*9.81*(c.skill.assist+launch)*a.gas*(1-speed/45);c.force.Set(fx*f0,0,fz*f0);a.body.AddForce(c.force);}
       if(speed>9&&contacts>=3){
         const yaw=a.body.GetAngularVelocity().GetY(),torque=clamp(((a.targetYaw||0)-yaw)*7200,-9400,9400);c.force.Set(0,torque,0);a.body.AddTorque(c.force);
         const slip=angle(Math.atan2(fx,fz)-Math.atan2(vx,vz)),lateral=clamp((a.targetYaw||0)*speed*.30+slip*speed*.50,-7.0,7.0)*1350;
         c.force.Set(vz/speed*lateral,0,-vx/speed*lateral);a.body.AddForce(c.force);
       }
       if(speed>10){const u=a.body.GetRotation().MulVec3(c.right),ux=u.GetX(),uy=u.GetY(),uz=u.GetZ();if(uy>.1){const q=1350*9.81*Math.min(1.55,.62*(speed/(150/3.6))**2);c.force.Set(-ux*q,-uy*q,-uz*q);a.body.AddForce(c.force);
       if(contacts<=3&&near){const av=a.body.GetAngularVelocity(),rate=av.GetX()*fx+av.GetY()*fy+av.GetZ()*fz,roll=ux*fz-uz*fx,excess=Math.sign(roll)*Math.max(0,Math.abs(roll)-.10),torque=clamp(excess*35000-rate*3800,-17500,17500);c.force.Set(fx*torque,fy*torque,fz*torque);a.body.AddTorque(c.force);}
       }}
     }
   }
   if(c.time-lastUi>.15||c.countdown>0&&c.tick%16===0){lastUi=c.time;trackHud(c);missedHud(c);if(c.playerFinish!==null)renderResults(c);const rank=c.finishRank||leaderOrder(c).findIndex(a=>a.id==='player')+1;
     info.innerHTML=c.countdown>0?'<span style="font-size:25px">'+Math.ceil(c.countdown)+'</span> · Готовься':(c.playerFinish!==null?'ФИНИШ · '+rank+'/'+(c.cars.length+1):'Позиция '+rank+'/'+(c.cars.length+1)+' · '+(c.desert?'рейд':'круг '+(trackRaceInfo(c)?.lap||1)+'/'+totalLaps(c)))+'<div style="font-weight:400;margin-top:5px">'+Math.min(100,Math.max(0,Math.round(c.desert&&path.meters?path.meters(startIndex+c.progress)/path.raceLength*100:c.progress/(N*totalLaps(c))*100)))+'% · '+(c.playerFinish??c.time).toFixed(1)+' с</div>';
     if(c.time<(c.playerStumbleUntil||0))info.innerHTML+='<div style="color:#ffbb70;margin-top:8px;font-weight:700">УДАР · потеря скорости</div>';
     if(c.desert&&c.countdown<=0&&c.playerFinish===null){const meter=p=>path.meters?path.meters(clamp(startIndex+p,0,N-1)):p*10,player=meter(c.progress);const standings=[...c.cars].sort((a,b)=>b.progress-a.progress).map(a=>{const gap=Math.round(meter(a.progress)-player);return '<span style="color:'+['#7faaff','#ffe36a','#f7f4e8','#ff786a','#82dfa3','#d6a5ff','#7fe5e5'][a.k]+'">'+names[a.k]+'</span> '+(Math.abs(gap)<5?'рядом':Math.abs(gap)+' м '+(gap>0?'впереди':'позади'));}).join('<br>');info.innerHTML+='<div style="font-size:12px;margin-top:8px;line-height:1.55;border-top:1px solid #ffffff25;padding-top:5px">'+standings+'</div>';}
     document.documentElement.dataset.joltRace=JSON.stringify({cars:c.cars.length,countdown:c.countdown,rank,time:c.time,progress:c.progress,laps:totalLaps(c),checkpoint:c.checkpointsPassed||0,playerFinish:c.playerFinish,rivals:c.cars.map(a=>({name:names[a.k],progress:a.progress,checkpoint:a.checkpointsPassed||0,peak:a.peak,gas:a.gas,brake:a.brake,recovery:a.recovery,finish:a.finish,contacts:[0,1,2,3].filter(i=>a.vehicle.GetWheel(i).HasContact()).length}))});
   }
 }
 function joltPointer(o){return o.ptr}
 function matrix(t){const a=[];for(let i=0;i<4;i++){const v=t.GetColumn4(i);for(let j=0;j<4;j++)a.push(v.GetComponent(j))}return a;}
 function transforms(){if(!ctx)return [];return ctx.cars.map(a=>({color:colors[a.k],body:matrix(a.body.GetWorldTransform()),wheels:[0,1,2,3].map(i=>matrix(a.vehicle.GetWheelWorldTransform(i,ctx.right,ctx.up)))}));}
 window.JoltRace={start,stop,checkpointSound,missedCheckpoint,setOptions(o){botCount=Math.max(0,Math.min(7,Math.floor(Number(o.bots)||0)));if(skill[o.difficulty])difficulty.value=o.difficulty;lapCount=Math.max(1,Math.min(10,Math.floor(Number(o.laps)||1)));},sceneAnchor,scheduleSetback,request(){requested=true;results.style.display="none";},update,transforms,finishPlayer,active:()=>!!ctx,waiting:()=>!!ctx&&(ctx.countdown>0||ctx.playerFinish!==null),take(){const v=requested;requested=false;return v},route(track,desert=false){const visible=track||desert;panel.style.top=desert?'488px':'151px';button.style.display=visible?'block':'none';difficulty.style.display=visible?'block':'none';if(!visible&&ctx)stop();},trackRecoveryIndex:()=>ctx&&!ctx.desert?(ctx.playerFinish!==null?ctx.index:trackRecovery(ctx)):null,trackRecovered(index){if(ctx&&!ctx.desert&&ctx.playerFinish===null)trackRecovered(ctx,index);},needsRestore:()=>!!ctx&&!ctx.desert&&!!ctx.restoreNeeded,progressInfo:()=>trackRaceInfo(ctx),checkpointTarget:()=>trackRaceInfo(ctx)?.target||null,context:()=>ctx};
})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('leader-event-test'))return;const b=document.createElement('button');b.textContent='Тест игрового препятствия';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';b.onclick=()=>window.JoltRace.scheduleSetback('test');document.body.append(b);})();
