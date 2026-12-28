/* Fictional cinematic set pieces: decorative timed animation, smoke and light only. */
(()=>{
 'use strict';
 const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
 let clock=0,route=null,nextScene=23,flares=[],groups=0,shells=[],bursts=[],ground=[],raceDust=[],forced=false,skyProp=null;
 const play=(kind,p)=>window.JoltAudio?.skyAccent?.(kind,p);
 const bus=()=>window.JoltWorldEvents,guest=()=>!!bus()?.guest();
 function lightGroup({x,y,z,dx,dz,group}){
   for(let i=0;i<6;i++){const side=i%2?1:-1,spread=5+Math.floor(i/2)*6,offset=side*(2.5+Math.floor(i/2)*1.3);
     flares.push({x:x+dz*offset,y,z:z-dx*offset,origin:[x+dz*offset,y,z-dx*offset],dx,dz,age:0,life:5.7+i*.22,side,spread,trail:[],phase:group*3+i*1.14});
   }
   play('sky-sparks',{x,y,z});
   // Pre-authored sky spectacle, visual only. It follows an animated arc in
   // open air, has no target, collision, detection, or steering mechanism.
   if(group===0){
     skyProp={origin:[x,y,z],x,y,z,yaw:Math.atan2(dx,dz)*180/Math.PI,dx,dz,age:0,trail:[],life:2.6};
     play('sky-whoosh',{x,y,z});
   }
 }
 function flash(p){const b={...p,age:0,life:5.2};bursts.push(b);ground.push({...b,kind:'burst'});play('ground-burst',b);}
 function dustCues(points){if(points.length)play('flyby-burst',points[0]);raceDust.push(...points.map(p=>({...p,kind:'ribbon'})));raceDust.sort((a,b)=>a.delay-b.delay);}
 function timeline(points){shells=points.map(p=>({x:p.x,y:p.y,z:p.z,age:-p.delay,duration:p.duration,side:p.side,burst:false}));}
 bus()?.on('light-group',lightGroup);
 bus()?.on('scene-flash',flash);
 bus()?.on('dust-cues',p=>{if(p.style==='race')dustCues(p.points);});
 bus()?.on('scene-timeline',p=>timeline(p.points));
 bus()?.onReset(()=>{nextScene=clock+26;flares=[];groups=0;shells=[];bursts=[];ground=[];raceDust=[];forced=false;skyProp=null;});
 function update(dt,x,y,z,heading,speed,key,aircraft,visible=true){
   dt=clamp(dt||0,0,.1);clock+=dt;
   if(route!==key){route=key;nextScene=clock+26;flares=[];groups=0;shells=[];bursts=[];ground=[];raceDust=[];skyProp=null;}
   if(!aircraft||aircraft.type!=='jet'||aircraft.t<.3)groups=0;
   // Authored, decorative light ribbons. They are only animated visual props.
   if(!guest()&&visible&&aircraft?.type==='jet'&&aircraft.kind!=='front'&&groups<3&&aircraft.t>=3.95+groups*.22){
     const cue={x:aircraft.x,y:aircraft.y-.5,z:aircraft.z,dx:aircraft.dx,dz:aircraft.dz,group:groups};
     lightGroup(cue);bus()?.publish('light-group',cue);groups++;
   }
   for(const p of flares){
     p.age+=dt;const t=clamp(p.age/p.life),spread=(1-Math.exp(-p.age*1.6))*p.spread,drift=2.5*p.age+3*(1-Math.exp(-p.age*2));
     p.x=p.origin[0]-p.dx*drift+p.dz*p.side*spread;p.z=p.origin[2]-p.dz*drift-p.dx*p.side*spread;
     p.y=p.origin[1]-(4.5*p.age+22*t*t)+Math.sin(p.phase+p.age*1.8)*t*.55;
     // Leave a widening, lingering artistic smoke line.
     if(p.age<p.life){const old=p.trail.at(-1);if(!old||p.age-old.t>.12)p.trail.push({x:p.x,y:p.y,z:p.z,t:p.age});}
     p.trail=p.trail.filter(q=>p.age-q.t<3.2);
   }
   flares=flares.filter(p=>p.age<p.life+3.3);
   if(skyProp){const p=skyProp;p.age+=dt;const t=clamp(p.age/p.life);
     // A purely authored art animation, always the same open-air arc.
     const along=360*t,side=22*Math.sin(t*Math.PI);
     p.x=p.origin[0]+p.dx*along+p.dz*side;p.z=p.origin[2]+p.dz*along-p.dx*side;p.y=p.origin[1]+24*Math.sin(t*Math.PI*.85);
     if(p.age<p.life){const old=p.trail.at(-1);if(!old||p.age-old.t>.045)p.trail.push({x:p.x,y:p.y,z:p.z,t:p.age});}
     p.trail=p.trail.filter(q=>p.age-q.t<1.6);if(p.age>p.life+1.6)skyProp=null;
   }
   // Rare separate spectacle on the route: pre-staged decorative sky-to-ground animation.
   if(!guest()&&key==='desert'&&(forced||clock>=nextScene&&speed>7)&&window.JoltDesert){
     forced=false;nextScene=clock+48+Math.random()*25;window.JoltRace?.scheduleSetback?.('scenery');
     if(!window.JoltRace?.active?.()){

     // Place decorative set pieces along a longer, visible scenery corridor rather than
     // crowding all the flashes into the near foreground. No physics or aiming.
     const frame=window.JoltAirTraffic.routeFrame(x,z,heading,window.JoltDesert.course),useRoad=frame&&frame.distance<15;
     const lead=Math.max(32,Math.min(125,speed*.42)),spacing=Math.max(10,Math.min(43,speed*.23));
     const selected=[];for(let i=0;i<10;i++){const along=lead+i*spacing,fx=Math.sin(heading),fz=Math.cos(heading),path=useRoad?frame.path(along):{x:x+fx*along,z:z+fz*along,fx,fz};
       const side=i%2?1:-1;for(let w=7;w<30;w+=3){const xx=path.x+path.fz*w*side,zz=path.z-path.fx*w*side;if(!['sand','gravel'].includes(window.JoltDesert.surface(xx,zz)))continue;const yy=window.JoltTerrain.height(xx,zz);if(Number.isFinite(yy)){selected.push({x:xx,y:yy+.08,z:zz});break;}}
     }
     const points=selected.map((p,i)=>({...p,delay:i*.62,duration:.85+(i%2)*.13,side:i%2?1:-1}));timeline(points);bus()?.publish('scene-timeline',{points});
     }
   }
   if(window.JoltRace?.active?.())shells=[];
   for(const d of raceDust)d.delay-=dt;while(raceDust.length&&raceDust[0].delay<=0)ground.push(raceDust.shift());
   for(const p of shells){p.age+=dt;if(!p.burst&&p.age>=p.duration){p.burst=true;const b={x:p.x,y:p.y,z:p.z,age:0,life:6.5};bursts.push(b);ground.push({...b,kind:'burst'});play('ground-burst',b);}}
   shells=shells.filter(p=>p.age<p.duration+.1);for(const p of bursts)p.age+=dt;bursts=bursts.filter(p=>p.age<p.life);
   document.documentElement.dataset.joltSkyVfx=JSON.stringify({rocket:!!(skyProp&&skyProp.age<skyProp.life),flares:flares.filter(p=>p.age<p.life).length,smokeTrail:flares.reduce((n,p)=>n+p.trail.length,0),falling:shells.filter(p=>p.age>=0&&!p.burst).length,bursts:bursts.length});
 }
 function shake(x,y,z){let a=0,phase=0;for(const p of bursts){const d=Math.hypot(p.x-x,p.y-y,p.z-z),age=p.age;if(age>1.0)continue;const w=Math.exp(-age*4.6)*Math.max(0,1-d/170);a+=w;phase+=w*(p.x+p.z)*.07;}a=Math.min(1.25,a);return [Math.sin(clock*31+phase)*a*.18,Math.sin(clock*43+.8)*a*.12,Math.sin(clock*26+2.2)*a*.10];}
 function draw(g,project){
   function glow(x,y,r,stops){if(!(r>0)||!Number.isFinite(x+y+r))return;const gr=g.createRadialGradient(x,y,0,x,y,r);for(const [p,c] of stops)gr.addColorStop(p,c);g.fillStyle=gr;g.fillRect(x-r,y-r,2*r,2*r);}
   if(skyProp){
     const p=skyProp;g.save();g.globalCompositeOperation='source-over';
     // Soft layered luminous vapor puffs in the camera projection. They
     // attenuate with age and never interact with cars or surroundings.
     for(const q of p.trail){const a=project(q.x,q.y,q.z),b=project(q.x,q.y+1,q.z);if(!a||!b)continue;const age=p.age-q.t,f=clamp(1-age/1.6),r=clamp(Math.hypot(a[0]-b[0],a[1]-b[1])*(.9+age*2.7),1.2,12);
       glow(a[0],a[1],r,[[0,`rgba(232,239,247,${.64*f})`],[.45,`rgba(161,178,192,${.38*f})`],[1,'rgba(192,202,210,0)']]);}
     if(p.age<p.life){const a=project(p.x-p.dx*2.5,p.y,p.z-p.dz*2.5),b=project(p.x-p.dx*2.5,p.y+1,p.z-p.dz*2.5);if(a&&b){const r=clamp(Math.hypot(a[0]-b[0],a[1]-b[1])*2,3,14);g.globalCompositeOperation='screen';glow(a[0],a[1],r,[[0,'rgba(255,255,231,1)'],[.25,'rgba(255,193,80,.92)'],[.62,'rgba(255,89,20,.36)'],[1,'rgba(255,90,20,0)']]);}}
     g.restore();
   }
   if(flares.length){
     g.save();g.globalCompositeOperation='source-over';g.lineCap='round';
     for(const p of flares){
       for(let i=1;i<p.trail.length;i++){
         const old=p.trail[i-1],q=p.trail[i],a=project(old.x,old.y,old.z),b=project(q.x,q.y,q.z);if(!a||!b)continue;
         const age=p.age-q.t,fade=clamp(1-age/4.0),ref=project(q.x,q.y+1,q.z),w=ref?clamp(Math.hypot(b[0]-ref[0],b[1]-ref[1]),1.2,9):1.5;
         g.lineWidth=w*(.85+age*.72);g.strokeStyle=`rgba(73,91,112,${.57*fade})`;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();
         g.lineWidth=w*(.38+age*.44);g.strokeStyle=`rgba(244,235,216,${.77*fade})`;g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();
       }
     }
     g.globalCompositeOperation='source-over';
     for(const p of flares){if(p.age>=p.life)continue;const a=project(p.x,p.y,p.z),b=project(p.x,p.y+1,p.z);if(!a||!b)continue;
       const fade=clamp((p.life-p.age)/.65),pulse=.85+.15*Math.sin(p.phase+p.age*23),r=clamp(Math.hypot(a[0]-b[0],a[1]-b[1])*2.7,7,23);
       glow(a[0],a[1],r*(2.15+.4*pulse),[[0,`rgba(255,248,213,${.99*fade})`],[.22,`rgba(255,172,40,${.88*fade})`],[.54,`rgba(255,76,15,${.44*fade})`],[1,'rgba(255,84,8,0)']]);
       g.fillStyle=`rgba(255,255,225,${fade})`;g.beginPath();g.arc(a[0],a[1],Math.max(2.4,r*.34)*pulse,0,Math.PI*2);g.fill();
     }
     g.restore();
   }
   // Stylized descending light streaks and brief fireball flashes.
   g.save();g.globalCompositeOperation='screen';
   for(const p of shells){if(p.age<0||p.burst)continue;const t=clamp(p.age/p.duration),a=project(p.x+p.side*12*(1-t),p.y+54*(1-t),p.z-20*(1-t)),b=project(p.x+p.side*12*(1-Math.max(0,t-.11)),p.y+54*(1-Math.max(0,t-.11)),p.z-20*(1-Math.max(0,t-.11)));if(!a||!b)continue;
     const grd=g.createLinearGradient(b[0],b[1],a[0],a[1]);grd.addColorStop(0,'rgba(255,126,37,0)');grd.addColorStop(.8,'#ffc45c');grd.addColorStop(1,'#fff');g.strokeStyle=grd;g.lineWidth=3.0;g.beginPath();g.moveTo(...b);g.lineTo(...a);g.stroke();glow(a[0],a[1],6,[[0,'rgba(255,235,174,.85)'],[1,'rgba(255,100,30,0)']]);}
   for(const p of bursts){const a=project(p.x,p.y+.5,p.z),b=project(p.x,p.y+3,p.z);if(!a||!b||p.age>.32)continue;const f=Math.exp(-p.age*9.0),scale=clamp(Math.hypot(a[0]-b[0],a[1]-b[1]),4,110);glow(a[0],a[1]-scale*.3,scale*(1.7+p.age*2.7),[[0,`rgba(255,255,202,${f})`],[.2,`rgba(255,201,57,${f*.96})`],[.55,`rgba(255,92,7,${f*.58})`],[1,'rgba(255,76,0,0)']]);for(let k=0;k<4;k++){const a0=k*1.7+p.age*2,r=scale*(.48+p.age*.58),xx=a[0]+Math.cos(a0)*scale*.32,yy=a[1]-scale*(.25+.46*Math.abs(Math.sin(a0)));glow(xx,yy,r,[[0,`rgba(255,225,129,${f*.70})`],[.38,`rgba(255,112,18,${f*.58})`],[1,'rgba(255,69,0,0)']]);}}
   g.restore();
 }
 window.JoltSkyVFX={update,draw,shake,raceRibbon(x,z,heading,side){
     const xdir=Math.sin(heading),zdir=Math.cos(heading);const start={x:x+zdir*side*3,z:z-xdir*side*3};start.y=(window.JoltTerrain?.height(start.x,start.z)||0)+.08;
     const points=[];for(let i=0;i<10;i++){let xx=start.x+xdir*(i-.5)*5,zz=start.z+zdir*(i-.5)*5;points.push({x:xx,y:(window.JoltTerrain?.height(xx,zz)||0)+.08,z:zz,delay:i*.095});}
     dustCues(points);bus()?.publish('dust-cues',{style:'race',points});
   },raceBurst(x,y,z){const p={x,y,z};flash(p);bus()?.publish('scene-flash',p);},rocket:()=>skyProp&&skyProp.age<skyProp.life?skyProp:null,takeGround(){const q=ground;ground=[];return q;},force(){forced=true;}};
 if(window.JoltDev?.enabled!==false&&new URLSearchParams(location.search).has('airliner-test')){const b=document.createElement('button');b.textContent='Тест взрывной сцены';b.style='position:fixed;left:260px;top:207px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';b.onclick=()=>window.JoltSkyVFX.force();document.body.append(b);}
})();
