/* Vehicle profiles. All dimensions SI; mounts match the scanned vehicle mesh. */
(()=>{
 const override={massKg:1020,wheelRadius:.40,engineTorqueNm:490,boostTorqueMultiplier:1.28,serviceBrakeTorque:1700,handbrakeTorque:2400,maxSteerRadians:.61,steeringResponse:8.5,highSpeedSteerReduction:.018,frontPeakLateralGrip:1.95,rearPeakLateralGrip:1.85,rearPeakDriveGrip:1.9,rearSpinningGrip:1.2,rearSlidingGrip:.90,centerOfMassOffsetY:-.30,suspensionFrequencyHz:1.75,suspensionDamping:.88,antiRollStiffness:950,recoveryTorqueNm:20000};
 let current='ferrari',pending=null;
 const nav=document.createElement('nav');nav.setAttribute('aria-label','Выбор автомобиля');nav.style='position:fixed;top:61px;left:50%;transform:translateX(-50%);z-index:6;display:flex;gap:4px;padding:4px;background:#14253bdf;border:1px solid #ffffff25;border-radius:7px;color:white;font:13px system-ui';
 const buttons={};for(const [id,label] of [['ferrari','Ferrari 458'],['buggy','Раллийный багги']]){const b=document.createElement('button');b.textContent=label;b.style='border:0;border-radius:4px;background:transparent;color:inherit;padding:6px 12px;cursor:pointer;font:600 13px system-ui';b.title='Смена автомобиля перезапускает текущий заезд';b.onclick=()=>{if(current===id)return;nav.dataset.loading='1';b.textContent='Подготовка…';b.blur();document.querySelector('#canvas')?.focus();if(window.JoltLobby?.backgroundActive?.())pending=id;else requestAnimationFrame(()=>requestAnimationFrame(()=>{pending=id}));};buttons[id]=b;nav.append(b)}
 document.body.append(nav);
 function set(id){current=id;delete nav.dataset.loading;for(const [k,b] of Object.entries(buttons)){b.textContent=k==='buggy'?'Раллийный багги':'Ferrari 458';b.style.background=k===id?'#3775ab':'transparent';b.setAttribute('aria-pressed',String(k===id))}document.documentElement.dataset.joltVehicle=id;}
 set(current);
 window.JoltVehicleSelect={current:()=>current,request(id){buttons[id]?.click()},set,take(){const v=pending;pending=null;return v},reset(){set(current)},profile:override,apply(c){for(const [k,v] of Object.entries(override))c['$'+k]=v;c.$buggy=true;if(c.$buggyImproved!==false){c.$buggyImproved=true;c.$engineTorqueNm=c.$buggyRevLegacy?540:500;c.$suspensionFrequencyHz=c.$buggyRollLegacy?1.85:2.05;c.$suspensionDamping=c.$buggyRollLegacy?.95:1.10;c.$antiRollStiffness=c.$buggyRollLegacy?720:1800;if(!c.$buggyRollLegacy)c.$centerOfMassOffsetY=-.40;}return c},scale(i){return .40/(i<2?.33:.378)},mount(i){return [(i%2?-1:1)*(i<2?.80:.82),-.10,i<2?1.28:-1.24]}};
})();
(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('buggy-test'))return;
 const b=document.createElement('button');b.textContent='Тест динамики багги';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);
 let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltBuggyTest={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltBuggyTest=JSON.stringify(o);b.textContent='Тест завершён';}};
})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('sand-test'))return;
 const b=document.createElement('button');b.textContent='Тест боковой посадки';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);
 let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltSandTest={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltSandTest=JSON.stringify(o);b.textContent='Тест завершён';}};
})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('crawl-test'))return;
 const b=document.createElement('button');b.textContent='Тест подъёмов';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);
 let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltCrawlTest={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltCrawlTest=JSON.stringify(o);b.textContent='Тест завершён';}};
})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('rev-test'))return;
 const b=document.createElement('button');b.textContent='Тест оборотов после посадки';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);
 let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltRevTest={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltRevTest=JSON.stringify(o);b.textContent='Тест завершён';}};
})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('stall-test'))return;
 const b=document.createElement('button');b.textContent='Тест длинного приземления';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);
 let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltStallTest={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltStallTest=JSON.stringify(o);b.textContent='Тест завершён';}};
})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('roll-test'))return;
 const b=document.createElement('button');b.textContent='Тест крена багги';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);
 let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltRollTest={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltRollTest=JSON.stringify(o);b.textContent='Тест завершён';}};
})();

// Gear selection uses vehicle speed on the ground, never free/locked wheel RPM.
window.JoltBuggyGear=(()=>{
 const buggy={ratios:[3.65,2.38,1.65,1.25,1.01,.83,.69],final:5.35,up:6150,down:2700,clutchTime:.20};
 function rpm(speed,gear,radius=.4,profile=buggy){return Math.abs(speed)*60/(2*Math.PI*radius)*profile.final*(profile.ratios[gear-1]||profile.ratios[0])}
 function demand(speed,current,throttle,ground,radius=.4,profile=buggy){
   if(!ground)return current||1;
   if(speed< -1.5&&throttle<=0)return -1;
   if(speed< -1.5&&throttle>0)return 1;
   if(Math.abs(speed)<1.5&&throttle<-.1)return -1;
   if(current===-1&&speed<0&&throttle===0)return -1;
   if(current<1)current=1;
   let gear=current;
   while(gear<profile.ratios.length&&rpm(speed,gear,radius,profile)>profile.up)gear++;
   while(gear>1&&rpm(speed,gear,radius,profile)<profile.down&&rpm(speed,gear-1,radius,profile)<profile.up-450)gear--;
   return gear;
 }
 function state(prev,{speed,gas,contacts,actual,radius=.4,profile=buggy,idleClutch=true,brake=0,engineRpm=Infinity,idleRpm=850,brakeClutch=true,airDrive=null,reverseRecovery=false}){
   const grounded=contacts>=2;
   let gear=prev?.gear??actual,clutch=prev?.clutch??1;
   if(!grounded){
     if(airDrive&&gear>0){const error=(Math.abs(speed)-airDrive.wheelSpeed)/Math.max(4,Math.abs(speed));
       // Feed a limited amount of real engine torque into free wheels; no forced wheel RPM.
       const request=Math.max(0,Math.min(1,(error-.015)*3.2));
       return {gear,clutch:request>0?.25+.25*request:0,gas:airDrive.throttle*request*.70};
     }
     return {gear:gear||1,clutch:0,gas:Math.min(Math.max(0,gas),.12)};
   }
   const next=reverseRecovery&&gas<-.12?-1:demand(speed,gear,gas,true,radius,profile);
   if(next!==gear)clutch=0;
   // At a stop, disengage the clutch rather than dragging driven wheels with idle RPM.
   // Engage normally as soon as the driver asks for torque; retain engine braking at speed.
   const noTorque=Math.abs(gas)<.025;
   const nearStop=Math.abs(speed)<.85&&noTorque;
   const antiStall=brakeClutch&&brake>.08&&noTorque&&(Math.abs(speed)<1.25||
     (rpm(speed,Math.max(1,next),radius,profile)<idleRpm*2.7&&(engineRpm<idleRpm*1.6||clutch<.15)));
   if(idleClutch&&(nearStop||antiStall))clutch=Math.max(0,clutch-1/(120*.08));
   else clutch=Math.min(1,clutch+1/Math.max(1,120*profile.clutchTime));
   return {gear:next,clutch,gas:gas*(.45+.55*clutch)};
 }
 return {rpm,demand,state};
})();
(()=>{
 if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('gear-test'))return;
 const b=document.createElement('button');b.textContent='Тест коробки';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);
 let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltGearTest={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltGearTest=JSON.stringify(o);b.textContent='Тест завершён';}};
})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('terrain-drive-test'))return;
 const b=document.createElement('button');b.textContent='Тест рельефа и подвески';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);
 let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltTerrainDriveTest={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltTerrainDriveTest=JSON.stringify(o);b.textContent='Тест завершён';}};
})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('vehicle-audit'))return;const b=document.createElement('button');b.textContent='Тест обеих машин';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltVehicleAudit={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltVehicleAudit=JSON.stringify(o);b.textContent='Тест завершён';}};})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('brake-audit'))return;const b=document.createElement('button');b.textContent='Тест торможения';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltBrakeAudit={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltBrakeAudit=JSON.stringify(o);b.textContent='Тест завершён';}};})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('recovery-audit'))return;const b=document.createElement('button');b.textContent='Тест восстановления и заноса';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltRecoveryAudit={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltRecoveryAudit=JSON.stringify(o);b.textContent='Тест завершён';}};})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('landing-audit'))return;const b=document.createElement('button');b.textContent='Тест приземления';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltLandingAudit={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltLandingAudit=JSON.stringify(o);b.textContent='Тест завершён';}};})();

(()=>{if(window.JoltDev?.enabled===false||!new URLSearchParams(location.search).has('stability-audit'))return;const b=document.createElement('button');b.textContent='Тест устойчивости багги';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';document.body.append(b);let requested=false;b.onclick=()=>{requested=true;b.textContent='Тест выполняется…';};window.JoltStabilityAudit={take(){const q=requested;requested=false;return q},result(o){document.documentElement.dataset.joltStabilityAudit=JSON.stringify(o);b.textContent='Тест завершён';}};})();
