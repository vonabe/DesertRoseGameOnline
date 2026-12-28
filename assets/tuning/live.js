/* Private-site tuning feed. Pure data, no executable commands. Last valid revision wins. */
(() => {
 'use strict';
 const bounds={
 massKg:[750,2300],engineTorqueNm:[200,1600],boostTorqueMultiplier:[1,2.5],centerOfMassOffsetY:[-.6,.15],wheelRadius:[.25,.48],
 suspensionFrequencyHz:[1,5],suspensionDamping:[.2,1.5],antiRollStiffness:[0,5000],maxSteerRadians:[.2,.85],steeringResponse:[2,30],
 highSpeedSteerReduction:[0,.05],roadSteeringAssistG:[0,.8],roadYawAssistNm:[0,16000],frontPeakLateralGrip:[.5,2.6],rearPeakLateralGrip:[.4,2.5],rearSlidingGrip:[.15,1.4],
 handbrakeRearGrip:[.1,1],driftRearGrip:[.15,1.2],driftHoldAngleDegrees:[8,55],driftHoldTorqueNm:[0,14000],driftYawAssistNm:[0,12000],
 driftYawTarget:[.4,3],handbrakeBlendSeconds:[.05,.6],powerYawAssistNm:[0,10000],rearPeakDriveGrip:[.35,2.2],rearSpinningGrip:[.15,1.4],
 burnoutRearLongitudinalGrip:[.05,.9],burnoutRearLateralGrip:[.1,1],donutYawAssistNm:[0,24000],donutPivotAssistN:[0,10000],donutYawTarget:[.5,4],
 donutForwardSpeed:[0,4],donutBrake:[0,.7],donutPivotResponse:[0,5],serviceBrakeTorque:[500,6000],handbrakeTorque:[500,9000],
 recoveryTorqueNm:[0,40000],aerialRollTorqueNm:[0,8000],aerialPitchTorqueNm:[0,9000]
 };
 const dynamicPower=new Set(['tractionControl','launchAssistG','launchOversteer','brakeOversteer','nitroForceG','nitroDuration','nitroRegen','nitroFov','downforceG150','steeringG','dragArea','maxSpeed','highSpeedDriftAngle','highSpeedDriftAssist','stabilityAssist','driftThrottleAssistG','powerOversteer','handbrakeDecelG','driftTurnG','driftRecoveryStrength','loadTransfer','powerExitSlip','fastPowerOversteer','rolloverProtection','donutDynamics','donutMobility','nativeFrontGrip','nativeRackSensitivity','nativeABS','nativeESC','nativeDownforce']);
 const rebuildVehicle=new Set(['massKg','centerOfMassOffsetY','wheelRadius','suspensionFrequencyHz','suspensionDamping','antiRollStiffness']);
 const badge=document.createElement('button');badge.id='jolt-live-status';badge.type='button';badge.style='position:fixed;left:13px;top:335px;min-width:234px;border:1px solid #5da9a455;border-radius:4px;padding:8px 10px;background:#102832d9;color:#91e8d5;z-index:5;font:600 12px system-ui;cursor:pointer;text-align:left;';
 badge.title='Автоматически подхватывает новые параметры. Нажмите, чтобы приостановить или возобновить.';
 badge.textContent='LIVE · подключение';if(window.JoltDev?.enabled!==false)document.body.append(badge);
 let enabled=true,active=null,lastObject=null,lastRevision=-1,fetching=false,retry=0;
 let testArmed=false;
 if(window.JoltDev?.enabled!==false&&new URLSearchParams(location.search).has('live-test')){
   const test=document.createElement('button');test.textContent='Тест: сменить настройки через 5 с';
   test.style='position:fixed;top:147px;right:13px;z-index:6;background:#163748;color:white;border:0;padding:12px;cursor:pointer';document.body.append(test);
   test.onclick=()=>{test.disabled=true;test.textContent='Изменение через 5 с';setTimeout(()=>{testArmed=true;poll()},5000)};
 }

 function setBadge(text){badge.textContent=text;badge.setAttribute('aria-pressed',String(enabled));}
 badge.onclick=()=>{badge.blur();document.querySelector('#canvas')?.focus();enabled=!enabled;setBadge(enabled?'LIVE · подключение':'LIVE · пауза');if(enabled){lastObject=null;poll();}};
 const clean=(data)=>{if(!data||typeof data!=='object'||!Number.isInteger(data.revision)||data.revision<1)return null;
   const vehicle={};for(const [key,value] of Object.entries(data.vehicle||{})){const limit=bounds[key];if(limit&&typeof value==='number'&&Number.isFinite(value))vehicle[key]=Math.max(limit[0],Math.min(limit[1],value))}
   const powertrain={};for(const [key,value] of Object.entries(data.powertrain||{}))if(typeof value==='number'&&Number.isFinite(value))powertrain[key]=value;
   return {revision:data.revision,note:typeof data.note==='string'?data.note.slice(0,120):'',vehicle,powertrain};
 };
 async function poll(){if(!enabled||fetching||document.hidden||window.JoltDev?.enabled===false&&active)return;fetching=true;
   try{const res=await fetch('assets/tuning/'+(testArmed?'live-test.json':'live.json')+'?poll='+Math.floor(Date.now()/3000),{cache:'no-store'});if(!res.ok)throw Error('HTTP '+res.status);const next=clean(await res.json());if(!next)throw Error('invalid tuning file');retry=0;if(!active||next.revision>active.revision){active=next;setBadge('LIVE · настройки '+next.revision+'…');}}
   catch(e){if(++retry>=3)setBadge('LIVE · нет связи, едем дальше');}
   finally{fetching=false}
 }
 setInterval(poll,3000);poll();
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)poll()});
 window.JoltLive={
   take(p){if(!enabled||!active||lastObject===p&&lastRevision===active.revision)return null;return active},
   rebuildVehicle,rebuildPower:key=>!dynamicPower.has(key),
   applied(p,revision,info){lastObject=p;lastRevision=revision;setBadge('LIVE · '+revision+(info.rebuilt?' · рестарт авто':' · на ходу'));badge.title=(active?.note||'')+' • нажмите для паузы';document.documentElement.dataset.joltLive=JSON.stringify({revision,...info});},
   failed(p,revision,error){lastObject=p;lastRevision=revision;setBadge('LIVE · ошибка параметров');console.error('Live tuning',error)}
 };
})();
