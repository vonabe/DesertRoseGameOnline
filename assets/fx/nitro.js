/* Speed atmosphere: projected world-space wind trails plus a restrained screen-space speed effect. */
(() => {
 'use strict';
 const cv=document.createElement('canvas');cv.id='nitro-fx';cv.setAttribute('aria-hidden','true');
 cv.style='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:3;';document.body.append(cv);
 const g=cv.getContext('2d',{alpha:true});
 // A radial zoom blur is composed from the rendered scene before drawing its HUD.
 const blur=document.createElement('canvas');blur.id='camera-speed-blur';blur.setAttribute('aria-hidden','true');
 blur.style='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:none;';document.body.append(blur);
 const bg=blur.getContext('2d',{alpha:true});const sampled=document.createElement('canvas');const sample=sampled.getContext('2d');let blurStrength=0;
 function capture(){
   if(!bg||!sample||blurStrength<.035){blur.style.display='none';return;}
   const source=document.getElementById('canvas');if(!source)return;
   const w=Math.min(900,Math.round(source.width*.6)),h=Math.max(1,Math.round(source.height*w/source.width));
   if(w<1||h<1)return;
   if(blur.width!==w||blur.height!==h){blur.width=w;blur.height=h;sampled.width=w;sampled.height=h;}
   sample.drawImage(source,0,0,w,h);
   bg.globalCompositeOperation='source-over';bg.globalAlpha=1;bg.clearRect(0,0,w,h);
   const cx=w*.5,cy=h*.43,amount=.078*blurStrength;
   // Blend a sequence of zoomed views of this frame, accelerating outwards from the vanishing point.
   for(let i=0;i<6;i++){const scale=1+amount*i/5;bg.globalAlpha=1/(i+1);bg.drawImage(sampled,cx*(1-scale),cy*(1-scale),w*scale,h*scale);}
   bg.globalAlpha=1;bg.globalCompositeOperation='destination-in';
   bg.save();bg.translate(w*.5,h*.47);bg.scale(w*.5,h*.53);
   const mask=bg.createRadialGradient(0,0,.32,0,0,1.15);
   mask.addColorStop(0,'rgba(0,0,0,0)');mask.addColorStop(.38,'rgba(0,0,0,0)');mask.addColorStop(.62,'rgba(0,0,0,'+(.35*blurStrength)+')');mask.addColorStop(1,'rgba(0,0,0,'+(.96*blurStrength)+')');
   bg.fillStyle=mask;bg.fillRect(-2,-2,4,4);bg.restore();bg.globalCompositeOperation='source-over';
   // The original instrument panel is painted after capture; preserve it from the overlay.
   bg.clearRect(10*w/source.width,10*h/source.height,334*w/source.width,182*h/source.height);
   bg.clearRect(8*w/source.width,h-80*h/source.height,w,80*h/source.height);
   bg.clearRect(w-224*w/source.width,0,224*w/source.width,96*h/source.height);
   blur.style.display='block';
 }
 const hud=document.createElement('div');hud.id='nitro-meter';hud.style='position:fixed;left:13px;top:201px;width:210px;padding:10px 12px 12px;border-radius:4px;background:rgba(15,27,42,.75);color:#e2f8ff;z-index:4;font:13px system-ui;pointer-events:none;';
 hud.innerHTML='<div style="display:flex;justify-content:space-between;align-items:center;font-weight:600;letter-spacing:1px"><span>SHIFT · NITRO</span><span id="nitro-percent">100%</span></div><div style="height:5px;margin-top:8px;background:#213e50;border-radius:3px;overflow:hidden"><div id="nitro-bar" style="height:100%;width:100%;background:linear-gradient(90deg,#348ccd,#a1faff);border-radius:3px"></div></div>';document.body.append(hud);
 let debug=false,lastDebug=0;
 const debugButton=document.createElement('button');debugButton.type='button';debugButton.id='jolt-debug';debugButton.textContent='DEBUG · выкл.';debugButton.style='position:fixed;left:13px;top:435px;z-index:5;min-width:234px;border:1px solid #5da9a455;padding:8px 10px;background:#102832;color:#b9f4ed;border-radius:4px;text-align:left;font:600 12px system-ui;cursor:pointer';if(window.JoltDev?.enabled!==false)document.body.append(debugButton);
 const debugPanel=document.createElement('div');debugPanel.id='jolt-debug-panel';debugPanel.style='display:none;position:fixed;left:13px;top:470px;width:210px;padding:12px;background:#102332ec;color:#e3f9ff;border:1px solid #5da9a455;border-radius:5px;font:12px/1.5 system-ui;z-index:5;pointer-events:none;';if(window.JoltDev?.enabled!==false)document.body.append(debugPanel);const copyTrace=document.createElement("button");copyTrace.textContent="Скопировать диагностику тяги";copyTrace.style="display:none;position:fixed;left:13px;bottom:63px;z-index:7;width:234px;padding:8px;background:#1f4d57;color:white;border:1px solid #6aa9ab;border-radius:4px;cursor:pointer;font:600 12px system-ui";if(window.JoltDev?.enabled!==false)document.body.append(copyTrace);let traceText="";copyTrace.onclick=async()=>{if(!traceText)return;try{await navigator.clipboard.writeText(traceText);copyTrace.textContent="Скопировано";setTimeout(()=>copyTrace.textContent="Скопировать диагностику тяги",1500);}catch{const blob=new Blob([traceText],{type:"application/json"}),u=URL.createObjectURL(blob),a=document.createElement("a");a.href=u;a.download="jolt-drive-diagnostic.json";a.click();URL.revokeObjectURL(u);}};
 debugButton.onclick=()=>{if(window.JoltDev?.enabled===false)return;debug=!debug;debugButton.textContent='DEBUG · '+(debug?'вкл.':'выкл.');debugPanel.style.display=debug?'block':'none';copyTrace.style.display=debug?'block':'none';debugButton.blur();document.querySelector('#canvas')?.focus();};
 const pct=hud.querySelector('#nitro-percent'),bar=hud.querySelector('#nitro-bar');
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n)),lerp=(a,b,t)=>a+(b-a)*t;
 let charge=1,active=false,delay=0,time=0,intensity=0,boostVisual=0,fov=65,visible=true,lastHud=0,popAt=-1000,popStrength=0;
 let previewUntil=0;
 if(window.JoltDev?.enabled!==false&&new URLSearchParams(location.search).has('fx-test')){
   const b=document.createElement('button');b.textContent='Визуальный тест пламени (5 с)';b.style='position:fixed;right:13px;bottom:90px;z-index:6;padding:12px;border:0;background:#155574;color:#efffff;cursor:pointer';document.body.append(b);
   b.onclick=()=>{previewUntil=performance.now()+5000;b.blur();};
 }

 const rand=(n)=>{const a=Math.sin(n*127.1+311.7)*43758.5453;return a-Math.floor(a)};
 function cfg(){return window.joltPowertrain?.nitro?.()||{force:.55,duration:6,regen:.17,fov:7,maxSpeed:350}}
 function step(request,throttle,ground,burnout,dt){
   const c=cfg();const can=!!request&&throttle>.5&&ground>=2&&!burnout&&charge>.001;
   active=can;
   if(can){charge=clamp(charge-dt/Math.max(1,c.duration),0,1);delay=1.25}
   else{delay-=dt;if(delay<=0&&!request)charge=clamp(charge+c.regen*dt,0,1)}
   return active;
 }
 function padRecharge(){charge=clamp(charge+.25,0,1)}
 function reset(){charge=1;active=false;delay=0;boostVisual=0;popAt=-1000;}
 function exhaustPop(strength){popAt=performance.now();popStrength=clamp(strength,.25,1);}
 function cameraFov(speed,dt,mode){const c=cfg();const target=(mode===3?75:65)+(mode===2?0:8*clamp((speed-45)/180,0,1)+((active||window.JoltBoostPads?.playerActive())?c.fov:0));fov+= (target-fov)*Math.min(1,dt*4.5);return fov}
 function force(speed){const c=cfg();return active?c.force*9.81*clamp((c.maxSpeed-speed)/25,0,1):0}
 function hide(){if(visible){visible=false;cv.style.display='none';hud.style.display='none';blur.style.display='none'}}
 function render(speed,dt,mode,m,px,py,pz,fx,fz,brake,reverse,bodyMatrix,telemetry){
   if(!g)return;visible=true;cv.style.display='block';hud.style.display='block';
   time+=dt;intensity=lerp(intensity,clamp((speed-65)/130,0,1),Math.min(1,dt*5));boostVisual=lerp(boostVisual,(active||window.JoltBoostPads?.playerActive())?1:0,Math.min(1,dt*7));
   const w=innerWidth,h=innerHeight,dpr=Math.min(devicePixelRatio||1,2);
   if(cv.width!==Math.round(w*dpr)||cv.height!==Math.round(h*dpr)){cv.width=Math.round(w*dpr);cv.height=Math.round(h*dpr)}
   g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
   if(time-lastHud>.07){pct.textContent=window.JoltBoostPads?.playerActive()?'BOOST':Math.round(charge*100)+'%';bar.style.width=(charge*100)+'%';hud.style.border=active?'1px solid rgba(115,224,255,.65)':'1px solid rgba(138,208,255,.13)';lastHud=time}
   document.documentElement.dataset.joltNitro=JSON.stringify({speed,active,charge:+charge.toFixed(3),fov:+fov.toFixed(1),wind:+intensity.toFixed(3),boostForce:force(speed)});
   const popAge=(performance.now()-popAt)/1000,pop=popAge>=0&&popAge<.20?Math.pow(1-popAge/.20,1.3)*popStrength:0;

   const box=document.querySelector('#canvas')?.getBoundingClientRect()||{left:0,top:0,width:w,height:h};
   function project(x,y,z){const q=m[3]*x+m[7]*y+m[11]*z+m[15];if(q<.18)return null;return [box.left+((m[0]*x+m[4]*y+m[8]*z+m[12])/q*.5+.5)*box.width,box.top+(.5-(m[1]*x+m[5]*y+m[9]*z+m[13])/q*.5)*box.height]}
   const rx=fz,rz=-fx;
   function local(x,y,z){return project(px+rx*x+fx*z,py+y,pz+rz*x+fz*z)}
   function bodyLocal(x,y,z){
     const b=bodyMatrix;if(!b)return local(x,y,z);
     return project(b[0]*x+b[4]*y+b[8]*z+b[12],b[1]*x+b[5]*y+b[9]*z+b[13],b[2]*x+b[6]*y+b[10]*z+b[14]);
   }
   function pavement(x,z){const wx=px+rx*x+fx*z,wz=pz+rz*x+fz*z;return project(wx,(window.JoltTerrain?.height(wx,wz)||0)+.16,wz);}

   const warp=Math.max(intensity*.90,boostVisual);
   blurStrength=Math.min(1,clamp((speed-95)/125,0,1)*.84+boostVisual*.68);
   if(blurStrength<=.035)blur.style.display='none';
   document.documentElement.dataset.joltCameraBlur=blurStrength.toFixed(2);
   // Subtle cool vignette; the clear aperture keeps the road readable.
   if(warp>.04){
     g.globalCompositeOperation='source-over';const r=Math.hypot(w*.5,h*.5);
     const v=g.createRadialGradient(w*.5,h*.46,r*.38,w*.5,h*.46,r);
     v.addColorStop(0,'rgba(2,20,36,0)');v.addColorStop(.64,'rgba(4,26,45,0)');v.addColorStop(1,'rgba(4,19,40,'+(warp*.32)+')');g.fillStyle=v;g.fillRect(0,0,w,h);
     if(boostVisual>.02){const glow=g.createRadialGradient(w*.5,h*.45,r*.65,w*.5,h*.45,r);glow.addColorStop(0,'rgba(41,157,255,0)');glow.addColorStop(.82,'rgba(41,157,255,0)');glow.addColorStop(1,'rgba(64,163,255,'+(.33*boostVisual)+')');g.fillStyle=glow;g.fillRect(0,0,w,h)}
   }
   g.globalCompositeOperation='screen';
   function glowLamp(point,color,radius,alpha){
     if(!point||radius<=0)return;const [x,y]=point;const grad=g.createRadialGradient(x,y,0,x,y,radius);grad.addColorStop(0,'rgba('+color+','+alpha+')');grad.addColorStop(.22,'rgba('+color+','+(alpha*.6)+')');grad.addColorStop(1,'rgba('+color+',0)');g.fillStyle=grad;g.fillRect(x-radius,y-radius,radius*2,radius*2);
   }
   const carL=local(-.9,0,0),carR=local(.9,0,0);const lampRadius=carL&&carR?clamp(Math.hypot(carL[0]-carR[0],carL[1]-carR[1])*.055,3,14):7;
   if(mode!==0){for(const side of [-1,1])glowLamp(bodyLocal(side*(window.JoltVehicleSelect.current()==="buggy"?.18:.745),window.JoltVehicleSelect.current()==="buggy"?-.16:-.312,1.98),'208,238,255',lampRadius,.60)}
   // Only a camera-facing halo at the actual lamp aperture, never a decal on the road.
   for(const mat of (window.JoltLampMatrices||[]).slice(1)){
     const vx=px-mat[12],vz=pz-mat[14],dist=Math.hypot(vx,vz);
     if(dist>160||dist<1||(vx*mat[8]+vz*mat[10])/dist<.62)continue;
     const buggy=window.JoltVehicleSelect.current()==="buggy",side=buggy?.18:.745,y=buggy?-.16:-.312,z=1.98;
     for(const sx of [-side,side]){const q=project(mat[0]*sx+mat[4]*y+mat[8]*z+mat[12],mat[1]*sx+mat[5]*y+mat[9]*z+mat[13],mat[2]*sx+mat[6]*y+mat[10]*z+mat[14]);glowLamp(q,'255,244,216',clamp(120/dist,2,12),.36*(1-dist/180));}
   }
   // The chase camera looks at real rear circular lamp positions.
   if(mode!==2){for(const side of [-1,1]){glowLamp(bodyLocal(side*(window.JoltVehicleSelect.current()==="buggy"?.26:.845),window.JoltVehicleSelect.current()==="buggy"?-.25:-.045,window.JoltVehicleSelect.current()==="buggy"?-1.686:-1.835),'255,28,30',lampRadius*(brake?1.7:1.0),brake?.82:.35);
     if(reverse)glowLamp(local(side*.45,-.22,-1.91),'220,238,255',lampRadius*.8,.58);}}
   document.documentElement.dataset.joltLights=JSON.stringify({headlights:true,method:"world-space spot lighting",brake:!!brake,reverse:!!reverse});
   // Project moving streamlines around the vehicle, staying beside (not over) its body.
   for(let i=0;i<(Math.max(intensity,boostVisual)>.025?30:0);i++){
    const side=i%2?1:-1;const n=i>>1;
    const phase=(time*(.8+speed/120)+rand(i+20))%1;
    const t0=phase*.84,t1=Math.min(1,t0+.13+.13*boostVisual);
    const lane=.45+rand(i+40)*1.6,y=.20+rand(i+70)*1.25;
    function stream(t){const z=6-14*t;const bend=Math.exp(-Math.pow(z/3.2,2));const x=side*(lane+1.05*bend+(.11+boostVisual*.10)*Math.sin(t*5+n));return local(x,y+.045*Math.sin(t*9+n),z)}
    const a=stream(t0),b=stream(t1);if(!a||!b)continue;
    const length=Math.hypot(a[0]-b[0],a[1]-b[1]);if(length<5||length>w*.7)continue;
    const alpha=(.15+.15*rand(i+101))*Math.max(intensity,boostVisual*.85)*(Math.sin(Math.PI*phase)*.7+.3);
    const gradient=g.createLinearGradient(a[0],a[1],b[0],b[1]);gradient.addColorStop(0,'rgba(175,223,248,0)');gradient.addColorStop(.45,'rgba(190,234,255,'+(alpha*.8)+')');gradient.addColorStop(.8,'rgba(201,249,255,'+alpha+')');gradient.addColorStop(1,'rgba(155,226,255,0)');
    g.strokeStyle=gradient;g.lineWidth=1.05+boostVisual*1.1;g.beginPath();g.moveTo(a[0],a[1]);
    for(let k=1;k<=5;k++){const a2=stream(lerp(t0,t1,k/5));if(a2)g.lineTo(a2[0],a2[1])}g.stroke();
   }
   // Peripheral airflow streaks in chase view, converging near the road's vanishing point.
   if(mode!==2 && warp>.07){
    const van=local(0,.1,80)||[w*.5,h*.37];const cx=clamp(van[0],w*.25,w*.75),cy=clamp(van[1],h*.22,h*.62);
    for(let i=0;i<44;i++){
      const a=rand(i+310)*Math.PI*2;const ex=Math.cos(a),ey=Math.sin(a);
      const r0=.47+((time*(.8+speed/150)+rand(i+200))%1)*.61;const span=.055+.20*boostVisual+.105*intensity;
      const x0=cx+ex*w*r0*.64,y0=cy+ey*h*r0*.73,x1=cx+ex*w*(r0+span)*.64,y1=cy+ey*h*(r0+span)*.73;
      if(x0<345&&y0<240||y0>h-74)continue;
      const al=(warp*.32+boostVisual*.23)*(1-rand(i+420)*.68);
      const grad=g.createLinearGradient(x0,y0,x1,y1);grad.addColorStop(0,'rgba(190,231,255,0)');grad.addColorStop(.65,'rgba(210,242,255,'+al+')');grad.addColorStop(1,'rgba(200,245,255,0)');g.strokeStyle=grad;g.lineWidth=.8+1.5*boostVisual+rand(i+450)*.8;g.beginPath();g.moveTo(x0,y0);g.lineTo(x1,y1);g.stroke();
    }
   }
   // Centers are measured directly from the three metal chrome exhaust rim meshes.
   // Full chassis transform follows pitch, roll and yaw, not merely the car heading.
   const buggy=window.JoltVehicleSelect.current()==="buggy",pipes=buggy?[.220]:[-.116,.002,.127],pipeY=buggy?-.062:-.509,pipeZ=buggy?-1.920:-2.057,dir=buggy?[.12,.89,-.44]:[0,.045,-1],radius=buggy?.025:.045;
   function flame(x,i,heat,boosted){
     const flicker=.78+.22*Math.sin(time*90+i*2.1)+.12*Math.sin(time*137+i*1.7);
     const length=(boosted?.23+.49*heat:.08+.30*heat)*flicker;
     const root=bodyLocal(x+dir[0]*.015,pipeY+dir[1]*.015,pipeZ+dir[2]*.015),end=bodyLocal(x+dir[0]*length+.018*Math.sin(time*52+i),pipeY+dir[1]*length,pipeZ+dir[2]*length);
     const rimA=bodyLocal(x-radius,pipeY,pipeZ),rimB=bodyLocal(x+radius,pipeY,pipeZ);
     if(!root||!end||!rimA||!rimB)return;
     const dx=end[0]-root[0],dy=end[1]-root[1],d=Math.hypot(dx,dy);if(d<.5||d>130)return;
     const nx=-dy/d,ny=dx/d,rad=clamp(Math.hypot(rimA[0]-rimB[0],rimA[1]-rimB[1])*.57,.65,6);
     function shape(width,span,opacity,inner){
       const grad=g.createLinearGradient(root[0],root[1],root[0]+dx*span,root[1]+dy*span);
       const cols=boosted?(inner?['238,253,255','137,222,255','62,118,255']:['77,104,255','53,159,254','108,61,216']):(inner?['255,254,222','255,198,74','255,110,15']:['255,206,80','255,103,15','188,34,8']);
       grad.addColorStop(0,'rgba('+cols[0]+','+(opacity*.94)+')');grad.addColorStop(.25,'rgba('+cols[1]+','+opacity+')');grad.addColorStop(.72,'rgba('+cols[2]+','+(opacity*.6)+')');grad.addColorStop(1,'rgba('+cols[2]+',0)');
       const x0=root[0],y0=root[1],w0=rad*width,tipX=x0+dx*span,tipY=y0+dy*span;
       const wrinkle=Math.sin(time*104+i*4)*w0*.19;
       g.fillStyle=grad;g.beginPath();g.moveTo(x0+nx*w0*.6,y0+ny*w0*.6);
       g.quadraticCurveTo(x0+dx*span*.30+nx*(w0+wrinkle),y0+dy*span*.30+ny*(w0+wrinkle),x0+dx*span*.58+nx*w0*.42,y0+dy*span*.58+ny*w0*.42);
       g.quadraticCurveTo(x0+dx*span*.83+nx*w0*.16,y0+dy*span*.83+ny*w0*.16,tipX,tipY);
       g.quadraticCurveTo(x0+dx*span*.77-nx*w0*.29,y0+dy*span*.77-ny*w0*.29,x0+dx*span*.40-nx*w0*.82,y0+dy*span*.40-ny*w0*.82);
       g.quadraticCurveTo(x0+dx*span*.15-nx*w0*.78,y0+dy*span*.15-ny*w0*.78,x0-nx*w0*.6,y0-ny*w0*.6);g.closePath();g.fill();
     }
     shape(1.18,1,.65*heat,false);shape(.60,.59,.90*heat,true);
     glowLamp(root,boosted?'139,216,255':'255,177,59',rad*1.65,heat*.33);
     // A weak hot-gas halo detached from the solid flame, pulsing behind the rim.
     const trail=bodyLocal(x+dir[0]*length*1.32,pipeY+dir[1]*length*1.32,pipeZ+dir[2]*length*1.32);
     if(trail)glowLamp(trail,boosted?'119,151,225':'255,114,44',rad*(1.1+heat*.8),heat*.065);
   }
   if(mode!==2&&mode!==3){
     const flameBoost=Math.max(boostVisual,performance.now()<previewUntil?.95:0);
     if(flameBoost>.05)for(let i=0;i<pipes.length;i++)flame(pipes[i],i,flameBoost,true);
     if(pop>.015)for(let i=0;i<pipes.length;i++)flame(pipes[i],i,pop*(.83+.17*Math.sin(i+time*25)),false);
   }
   document.documentElement.dataset.joltExhaust=JSON.stringify({pipes:pipes.length,pipeY,pipeZ,dir,boost:boostVisual,pop});
   // Sun flare in camera space, only when looking towards the directional light.
   const sun=project(px+310,py+445,pz+200);
   if(sun&&sun[0]>-w*.1&&sun[0]<w*1.1&&sun[1]>-h*.1&&sun[1]<h*.55){
      const sx=sun[0],sy=sun[1],cx=w*.5,cy=h*.5,f=Math.max(0,1-Math.hypot((sx-cx)/w,(sy-cy)/h));
      glowLamp(sun,'255,224,164',Math.max(w,h)*.15,.22*f);
      glowLamp(sun,'255,245,219',Math.max(w,h)*.026,.55*f);
      for(const [t,r,a] of [[.27,.025,.13],[.66,.018,.11],[1.15,.036,.08]])glowLamp([sx+(cx-sx)*t,sy+(cy-sy)*t],t>.8?'129,197,255':'255,192,103',w*r,a*f);
   }
   window.JoltCollision?.render(g,project,dt);window.JoltSkyVFX?.draw(g,project);
   g.globalCompositeOperation='source-over';
   if(debug&&telemetry){
     const c=telemetry.com,vel=telemetry.velocity,groundSpeed=Math.hypot(vel[0],vel[2]);
     const origin=project(...c),nose=project(c[0]+fx*4,c[1],c[2]+fz*4),motion=groundSpeed>.5?project(c[0]+vel[0]/groundSpeed*4,c[1],c[2]+vel[2]/groundSpeed*4):null;
     function arrow(a,b,color){if(!a||!b)return;const x=b[0]-a[0],y=b[1]-a[1],l=Math.hypot(x,y);if(l<2)return;const ux=x/l,uy=y/l;g.strokeStyle=color;g.fillStyle=color;g.lineWidth=3;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();g.beginPath();g.moveTo(...b);g.lineTo(b[0]-ux*11-uy*6,b[1]-uy*11+ux*6);g.lineTo(b[0]-ux*11+uy*6,b[1]-uy*11-ux*6);g.closePath();g.fill();}
     if(origin&&mode!==3){arrow(origin,nose,'#4de3ff');arrow(origin,motion,'#ffd25a');g.beginPath();g.arc(...origin,7,0,Math.PI*2);g.fillStyle='#ff558c';g.fill();g.strokeStyle='#fff';g.lineWidth=2;g.stroke();g.font='600 13px system-ui';g.fillStyle='#fff';g.fillText('ЦМ',origin[0]+11,origin[1]-7);}
     if(time-lastDebug>.1){lastDebug=time;const total=telemetry.wheels.reduce((a,b)=>a+b.load,0),labels=['ПЛ','ПП','ЗЛ','ЗП'];const rows=telemetry.wheels.map((v,i)=>`${labels[i]}  ${v.contact?'●':'○'}  ${total>0?Math.round(v.load/total*100):0}%  ·  ${Math.round(v.rpm)} об/мин · ${Math.round(v.travel*100)} см · +${Math.round(v.spin||0)} км/ч`).join('<br>');debugPanel.innerHTML=`<b>Масса ${Math.round(telemetry.mass)} кг · ${telemetry.drive}</b><br>Занос ${telemetry.slip.toFixed(1)}° · контакт ${telemetry.wheels.filter(x=>x.contact).length}/4<br><div style="color:#ff84a9">● Центр масс</div><div style="color:#4de3ff">→ Нос</div><div style="color:#ffd25a">→ Скорость</div><hr style="border:0;border-top:1px solid #39525c"><b>Нагрузка · об/мин · ход · букс</b><br>${rows}<hr style="border:0;border-top:1px solid #39525c">Антибукс: ${Math.round((telemetry.traction??1)*100)}% тяги<br>Двигатель: ${Math.round(telemetry.engineRPM||0)} об/мин · передача ${telemetry.gear??0}<br>Сцепление: ${Math.round((telemetry.clutch??0)*100)}%<br>Режим: ${telemetry.driveDiagnostic?.mode||"…"}<br>Газ фактически: ${Math.round((telemetry.driveDiagnostic?.gas??0)*100)}%<br>Тормоз: ${Math.round((telemetry.driveDiagnostic?.brake??0)*100)}%<br>${telemetry.lastStall?"Последнее отсутствие разгона: "+telemetry.lastStall.sample.speed+" км/ч, газ "+Math.round(telemetry.lastStall.sample.gas*100)+"%<br>":""}Контакты кузова: ${telemetry.bodyContacts}<br>Днище: ${telemetry.bellyContacts}${telemetry.lastBodyContact?"<br>Последний удар: "+telemetry.lastBodyContact.normal+" м/с":""}${telemetry.landing?"<br>Приземление":""}`;traceText=JSON.stringify({version:document.title.match(/v([0-9.]+)/)?.[1]||"unknown",lastStall:telemetry.lastStall||null,current:telemetry.driveDiagnostic||null,recent:telemetry.recent||[],performance:Object.fromEntries(["joltFps","joltFrameBreakdown","joltGroundStream","joltGroundDraw","joltRenderInterpolation","joltRace","joltLeaderEvents","joltLeaderAudit","joltAirTraffic"].map(k=>{try{return [k,JSON.parse(document.documentElement.dataset[k]||"null")]}catch{return[k,null]}})),telemetry:{gear:telemetry.gear,rpm:telemetry.engineRPM,clutch:telemetry.clutch}},null,2);document.documentElement.dataset.joltDebug=JSON.stringify(telemetry);}
   }
 }
 window.JoltNitro={padRecharge,debugEnabled:()=>debug,step,reset,force,active:()=>active,charge:()=>charge,cameraFov,render,capture,hide,exhaustPop};
})();
