/* Browser bridge for the recovered v0.10 TeaVM build. Simulation remains Jolt. */
(() => {
  const fields = [
    ['maxRpm','Отсечка, об/мин',4500,14000,100,9200],
    ['minRpm','Холостые обороты',500,2000,50,1000],
    ['shiftUp','Переключение вверх, об/мин',3000,13500,100,8650],
    ['shiftDown','Переключение вниз, об/мин',1000,8000,100,3900],
    ['switchTime','Время переключения, с',.03,.8,.01,.12],
    ['clutchTime','Отпускание сцепления, с',.03,.6,.01,.09],
    ['shiftLatency','Пауза между передачами, с',.01,.8,.01,.15],
    ['clutchStrength','Момент сцепления',3,50,1,32],
    ['tractionControl','Контроль пробуксовки',0,1,.05,.90],
    ['launchAssistG','Аркадная помощь разгону, g',0,.65,.025,.50],
    ['launchOversteer','Лёгкий занос при старте',0,1,.05,.70],
    ['brakeOversteer','Снос при торможении в повороте',0,1,.05,.62],
    ['nitroForceG','Импульс нитро, g',0,1.3,.05,.55],
    ['nitroDuration','Запас нитро, с',2,14,.5,6],
    ['nitroRegen','Восстановление нитро, доля/с',.05,.5,.01,.17],
    ['nitroFov','Расширение камеры при нитро',0,15,1,7],
    ['downforceG150','Прижимная сила при 150 км/ч, g',0,1.3,.05,.62],
    ['steeringG','Аркадный лимит поворота, g',.8,3.8,.10,2.75],
    ['highSpeedDriftAngle','Угол заноса на скорости, градусы',8,50,1,17.2],
    ['highSpeedDriftAssist','Стабилизация заноса на скорости',0,1.5,.05,1],
    ['stabilityAssist','Выравнивание на прямой',0,1,.05,.34],
    ['driftThrottleAssistG','Тяга в управляемом заносе, g',0,.5,.025,.18],
    ['driftTurnG','Острота траектории в заносе, g',0,1.2,.05,.70],
    ['driftRecoveryStrength','Скорость выравнивания после заноса',0,1.3,.05,1],
    ['loadTransfer','Перенос веса при газе и тормозе',0,1.5,.05,.85],
    ['powerExitSlip','Срыв задней оси при подгазовке',0,1.5,.05,.65],
    ['fastPowerOversteer','Силовой занос на высокой скорости',0,1.5,.05,1.15],
    ['powerOversteer','Силовой занос от газа',0,1,.05,.65],
    ['handbrakeDecelG','Дополнительное торможение ручником, g',0,.95,.025,.34],
    ['rolloverProtection','Защита при отрыве колёс и ударе',0,1.5,.05,1],
    ['donutDynamics','Динамика вращения пончика',0,1.5,.05,1],
    ['donutMobility','Свобода перемещения пончика',0,1,.05,.70],
    ['nativeFrontGrip','Jolt: боковое сцепление передних шин',1.0,2.2,.05,1.95],
    ['nativeRackSensitivity','Jolt: ограничение руля на скорости',.01,.05,.001,.025],
    ['nativeABS','Jolt: антиблокировка тормозов',0,1,.05,.90],
    ['nativeESC','Jolt: антизанос через тормоза',0,1.3,.05,.85],
    ['nativeDownforce','Jolt: прижим при 150 км/ч, g',0,.8,.025,.40],
    ['finalDrive','Главная пара',2,7,.01,5.143],
    ['gear1','1 передача',1.2,5,.01,3.077],
    ['gear2','2 передача',.8,4,.01,2.185],
    ['gear3','3 передача',.6,3,.01,1.626],
    ['gear4','4 передача',.4,2.5,.01,1.286],
    ['gear5','5 передача',.35,2,.01,1.028],
    ['gear6','6 передача',.3,1.7,.01,.839],
    ['gear7','7 передача',.25,1.5,.01,.693],
    ['reverse','Задняя передача',1,5,.01,2.791],
    ['dragArea','Аэродинамика CdA, м²',0,2,.01,.68],
    ['linearDamping','Сопротивление качению (damping)',0,.10,.001,.009],
    ['maxSpeed','Ограничение тяги, км/ч',80,600,5,350]
  ];
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const clean=(v)=>Object.fromEntries(fields.map(([key,label,lo,hi,step,d])=>[key,clamp(Number.isFinite(Number(v[key]))?Number(v[key]):d,lo,hi)]));
  let defaults=clean({}), active={...defaults}, pending=false;
  const dialog=document.createElement('dialog');
  dialog.id='powertrain-dialog';
  const style=document.createElement('style');style.textContent=`
    #powertrain-open{position:fixed;top:94px;right:13px;width:205px;border:0;padding:13px;text-align:left;background:#102b38;color:#8ef3e9;z-index:5;font:16px system-ui;cursor:pointer}
    #powertrain-dialog{border:1px solid #33475b;background:#111b29;color:#e3eff7;border-radius:12px;padding:24px;width:min(920px,92vw);max-height:88vh;overflow:auto;box-shadow:0 12px 50px #000b;font:15px system-ui;}
    #powertrain-dialog::backdrop{background:#050a12db}
    #powertrain-dialog h2{margin:0 0 7px;font-size:26px;font-weight:600}
    #powertrain-dialog p{color:#9baebd;margin:0 0 16px}
    #powertrain-fields{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
    #powertrain-fields label{padding:10px 12px;background:#1a293a;border-radius:6px;display:grid;gap:6px}
    #powertrain-fields input{width:100%;box-sizing:border-box;font:16px system-ui;padding:7px;border:1px solid #3c5267;border-radius:4px;background:#101b28;color:#94f0e2}
    #powertrain-actions{display:flex;gap:10px;justify-content:flex-end;margin-top:18px;flex-wrap:wrap}
    #powertrain-actions button{border:0;border-radius:5px;padding:12px 16px;background:#2c455d;color:#eef6fa;font:15px system-ui;cursor:pointer}
    #powertrain-actions button:last-child{background:#3ac0b4;color:#082025;font-weight:600}
    #gear-preview{font-variant-numeric:tabular-nums;margin:12px 0!important;}
    @media(max-width:680px){#powertrain-fields{grid-template-columns:repeat(2,minmax(0,1fr))}}
  `;document.head.append(style);
  dialog.innerHTML='<h2>Двигатель и трансмиссия</h2><p>Реальные передаточные числа Jolt. Изменения применяются при пересоздании автомобиля.</p><div id="powertrain-fields"></div><p id="gear-preview"></p><div id="powertrain-actions"><button id="pt-close">Назад</button><button id="pt-reset">Сбросить</button><button id="pt-apply">Применить и выехать</button></div>';
  if(window.JoltDev?.enabled!==false)document.body.append(dialog);
  const fieldsBox=dialog.querySelector('#powertrain-fields'), inputs={};
  for(const [key,label,lo,hi,step] of fields){const l=document.createElement('label');l.textContent=label;const n=document.createElement('input');n.type='number';n.min=lo;n.max=hi;n.step=step;n.addEventListener('input',preview);inputs[key]=n;l.append(n);fieldsBox.append(l);}
  const read=()=>clean(Object.fromEntries(Object.entries(inputs).map(([k,n])=>[k,n.value])));
  function preview(){const a=read();const top=Array.from({length:7},(_,i)=>Math.round(a.maxRpm/60*2*Math.PI*.36*3.6/(a.finalDrive*a['gear'+(i+1)])));dialog.querySelector('#gear-preview').textContent='Расчёт при отсечке: '+top.map((v,i)=>(i+1)+': '+v).join('  ·  ')+' км/ч. Реальная скорость зависит от тяги и сопротивления.';}
  function fill(a){for(const [k,n] of Object.entries(inputs))n.value=a[k];preview();}
  const btn=document.createElement('button');btn.id='powertrain-open';btn.textContent='Двигатель и коробка';btn.addEventListener('click',()=>{if(window.JoltDev?.enabled===false)return;fill(active);dialog.showModal()});if(window.JoltDev?.enabled!==false)document.body.append(btn);
  dialog.querySelector('#pt-close').onclick=()=>dialog.close();dialog.querySelector('#pt-reset').onclick=()=>fill(defaults);
  dialog.querySelector('#pt-apply').onclick=()=>{const c=read();c.shiftUp=clamp(c.shiftUp,c.minRpm+500,c.maxRpm-100);c.shiftDown=clamp(c.shiftDown,c.minRpm+100,c.shiftUp-500);for(let i=2;i<=7;i++){const k='gear'+i;c[k]=Math.min(c[k],c['gear'+(i-1)]-.025)}active=c;pending=true;dialog.close();document.querySelector('canvas')?.focus();};
  const ready=fetch('assets/tuning/powertrain.json',{cache:'no-store'}).then(r=>r.ok?r.json():{}).then(c=>{defaults=clean(c);active={...defaults};}).catch(e=>console.warn('Powertrain defaults:',e));
  function setup(jolt,settingsPointer){
    const settings=jolt.wrapPointer(settingsPointer,jolt.WheeledVehicleControllerSettings);
    const engine=settings.get_mEngine(),trans=settings.get_mTransmission(),diff=settings.get_mDifferentials().at(0);
    const c=active;engine.set_mMinRPM(c.minRpm);engine.set_mMaxRPM(c.maxRpm);
    trans.set_mShiftUpRPM(c.shiftUp);trans.set_mShiftDownRPM(c.shiftDown);
    trans.set_mSwitchTime(c.switchTime);trans.set_mClutchReleaseTime(c.clutchTime);trans.set_mSwitchLatency(c.shiftLatency);trans.set_mClutchStrength(c.clutchStrength);
    const gears=trans.get_mGearRatios();gears.clear();for(let i=1;i<=7;i++)gears.push_back(c['gear'+i]);
    const reverse=trans.get_mReverseGearRatios();reverse.clear();reverse.push_back(-c.reverse);
    diff.set_mDifferentialRatio(c.finalDrive);
    document.documentElement.dataset.joltPowertrain=JSON.stringify({maxRpm:engine.get_mMaxRPM(),shiftUp:trans.get_mShiftUpRPM(),finalDrive:diff.get_mDifferentialRatio(),gears:gears.size(),ratios:Array.from({length:gears.size()},(_,i)=>gears.at(i))});
  }
  let traction=1;
  function limit(gas,speed,slip,steer,drifting,burnout,handbrake,contacts){
    if(gas<=0||drifting||burnout||handbrake>.1||contacts<3||active.tractionControl<=0){traction=1;return gas>0?gas*clamp((active.maxSpeed-speed)/12,0,1):gas;}
    // Progressive TC for straight-line acceleration: keep a modest tire slip instead
    // of letting the driven wheels run at redline in every gear.
    const allowed=6+speed*.07;
    const excess=Math.max(0,slip-allowed);
    const target=Math.max(.26,1/(1+excess*.065*active.tractionControl));
    traction+=(target-traction)*(target<traction?.18:.10);
    return gas*traction*clamp((active.maxSpeed-speed)/12,0,1);
  }
  function applyLive(values){
    const c=clean({...active,...values});c.shiftUp=clamp(c.shiftUp,c.minRpm+500,c.maxRpm-100);c.shiftDown=clamp(c.shiftDown,c.minRpm+100,c.shiftUp-500);
    for(let i=2;i<=7;i++){const k='gear'+i;c[k]=Math.min(c[k],c['gear'+(i-1)]-.025)}
    const changed=Object.keys(c).filter(k=>c[k]!==active[k]);active=c;return changed;
  }
  window.joltPowertrain={ready,setup,applyLive,highSpeedDriftAngle:()=>active.highSpeedDriftAngle,highSpeedDriftAssist:()=>active.highSpeedDriftAssist,stabilityAssist:()=>active.stabilityAssist,driftThrottleAssistG:()=>active.driftThrottleAssistG,driftTurnG:()=>active.driftTurnG,driftRecoveryStrength:()=>active.driftRecoveryStrength,loadTransfer:()=>active.loadTransfer,powerExitSlip:()=>active.powerExitSlip,fastPowerOversteer:()=>active.fastPowerOversteer,powerOversteer:()=>active.powerOversteer,handbrakeDecelG:()=>active.handbrakeDecelG,rolloverProtection:()=>active.rolloverProtection,donutDynamics:()=>active.donutDynamics,donutMobility:()=>active.donutMobility,nativeFrontGrip:()=>active.nativeFrontGrip,nativeRackSensitivity:()=>active.nativeRackSensitivity,nativeABS:()=>active.nativeABS,nativeESC:()=>active.nativeESC,nativeDownforce:()=>active.nativeDownforce,isOpen:()=>dialog.open,consumeApply:()=>{const p=pending;pending=false;return p;},dragArea:()=>active.dragArea,linearDamping:()=>active.linearDamping,downforce:()=>active.downforceG150,steeringG:()=>active.steeringG,launchAssistG:()=>active.launchAssistG,launchOversteer:()=>active.launchOversteer,brakeOversteer:()=>active.brakeOversteer,nitro:()=>({force:active.nitroForceG,duration:active.nitroDuration,regen:active.nitroRegen,fov:active.nitroFov,maxSpeed:active.maxSpeed}),limit,traction:()=>traction};
})();
