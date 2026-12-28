/* Civil aircraft are environmental animation only; no Jolt bodies. */
(()=>{
 'use strict';
 const clamp=(v,a=0,b=1)=>Math.max(a,Math.min(b,v)),smooth=(a,b,x)=>{const u=clamp((x-a)/(b-a));return u*u*(3-2*u)};
 function flight(x,y,z,heading,speed,terrain,kind,side=1,type='jumbo'){
   const fx=Math.sin(heading),fz=Math.cos(heading),rx=fz,rz=-fx;
   const direction=kind==='front'?-1:kind==='rear'?1:.58;
   const lateral=type==='jet'?side*.018:kind==='side'?side*.82:side*(kind==='rear'?.13:.18),len=Math.hypot(direction,lateral),dx=(fx*direction+rx*lateral)/len,dz=(fz*direction+rz*lateral)/len;
   const kmh=Math.max(0,speed),velocity=type==='jet'?230:145,lead=type==='jet'?3.6:5.1,span=velocity*lead;
   const ahead=kmh/3.6*lead+(kind==='side'?125:kind==='rear'?65:28),offset=side*(type==='jet'?13:kind==='rear'?27:kind==='side'?24:16);
   const cx=x+fx*ahead+rx*offset,cz=z+fz*ahead+rz*offset;
   let high=y;for(let i=-1;i<=1.21;i+=.12){const h=terrain(cx+dx*span*i,cz+dz*span*i);if(Number.isFinite(h))high=Math.max(high,h);}
   const altitude=high+(type==='jet'?42:kind==='side'?64:53),startX=cx-dx*span,startZ=cz-dz*span;
   return {kind,type,x:startX,y:altitude,z:startZ,dx,dz,velocity,yaw:Math.atan2(dx,dz)*180/Math.PI,duration:lead*2.35,t:0,bank:side*(type==='jet'?12:kind==='side'?2.4:1.3)};
 }
 function sample(p,x,y,z){
   const dx=p.x-x,dy=p.y-y,dz=p.z-z,distance=Math.hypot(dx,dy,dz);
   const amplitude=1-smooth(100,560,distance),near=1-smooth(100,295,distance),fade=Math.min(smooth(0,.55,p.t),1-smooth(p.duration-1.1,p.duration,p.t));
   const shimmer=.76+.24*Math.sin(p.t*9.7)*Math.sin(p.t*4.2);
   return {x:p.x,y:p.y,z:p.z,yaw:p.yaw,bank:p.bank,distance,kind:p.kind,type:p.type||'jumbo',volume:amplitude*fade,rumble:near*fade,shake:[Math.sin(p.t*33)*near*fade*.052*shimmer,Math.sin(p.t*43+1.1)*near*fade*.041,Math.sin(p.t*28+2)*near*fade*.026],t:p.t,velocity:p.velocity,dx:p.dx,dz:p.dz};
 }
 // Use the nearby scenery route only for cinematic framing. The air traffic is not a physical simulation.
 function routeFrame(x,z,heading,course){
   if(!course?.points?.length)return null;const p=course.points,n=p.length,idx=i=>(i%n+n)%n;let best=Infinity,index=0;
   for(let i=0;i<n;i++){const d=(p[i][0]-x)**2+(p[i][1]-z)**2;if(d<best){best=d;index=i;}}
   const q=p[index],h=course.heading(index),fx=Math.sin(heading),fz=Math.cos(heading),dot=h[0]*fx+h[1]*fz;
   if(best>65*65||Math.abs(dot)<.34)return null;const sign=dot>=0?1:-1;
   const path=(dist)=>{let i=index,left=Math.max(0,dist),origin=q;for(let steps=0;steps<n-1;steps++){
     const j=idx(i+sign),b=p[j],dx=b[0]-origin[0],dz=b[1]-origin[1],len=Math.hypot(dx,dz)||.001;
     if(left<=len){const t=left/len;return {x:origin[0]+dx*t,z:origin[1]+dz*t,fx:dx/len,fz:dz/len};}
     left-=len;i=j;origin=b;
   }return{x:q[0],z:q[1],fx:h[0]*sign,fz:h[1]*sign};};
   return {distance:Math.sqrt(best),heading:Math.atan2(h[0]*sign,h[1]*sign),path};
 }
 // A long pre-staged ribbon of sand plumes beside dry scenery. It never simulates bullets,
 // physical collisions, or aiming: the animation is attached to nearby road scenery.
 function dustScene(x,z,heading,terrain,surface,side,course=null,speed=0){
   const fx=Math.sin(heading),fz=Math.cos(heading),frame=routeFrame(x,z,heading,course),points=[];
   const useRoad=frame&&frame.distance<10;
   const first=8+Math.min(8,Math.max(0,speed-90)*.07),spacing=4.05;
   for(let i=0;i<24;i++){
     const along=first+i*spacing,path=useRoad?frame.path(along):{x:x+fx*along,z:z+fz*along,fx,fz};let cue=null;
     for(let wide=5.8;wide<=26;wide+=1.8){const lateral=side*(wide+.25*Math.sin(i*.65)),xx=path.x+path.fz*lateral,zz=path.z-path.fx*lateral;
       if(Math.hypot(xx-x,zz-z)<5||!['sand','gravel'].includes(surface(xx,zz)))continue;
       const yy=terrain(xx,zz);if(Number.isFinite(yy)){cue={x:xx,y:yy+.08,z:zz,delay:i*.099};break;}
     }
     if(cue)points.push(cue);
   }
   return points;
 }
 let plane=null,dust=[],pendingDust=[],clock=0,next=6,sequence=0,previousDistance=null,route=null,last=null,force=null,reportAt=-1,raceContext=null,remoteFrame=null,remoteDirty=false,lastShare=-Infinity;
 const shared=()=>window.JoltWorldEvents;
 const guest=()=>!!shared()?.guest();
 shared()?.on('air-frame',p=>{remoteFrame=p;remoteDirty=true;});
 shared()?.on('air-clear',()=>{remoteFrame=null;remoteDirty=true;});
 shared()?.on('dust-cues',p=>{if(p.style!=='air')return;dust=p.points.slice();if(dust.length)window.JoltAudio?.skyAccent?.('flyby-burst',dust[0]);});
 shared()?.onReset(()=>{plane=null;dust=[];pendingDust=[];last=null;previousDistance=null;remoteFrame=null;remoteDirty=false;force=null;lastShare=-Infinity;next=clock+5;});
 function update(dt,x,y,z,heading,speed,terrain,key){
   dt=clamp(dt||0,0,.1);clock+=dt;
   if(route!==key){route=key;plane=null;dust=[];pendingDust=[];last=null;previousDistance=null;next=clock+5.0;}
   const currentRace=window.JoltRace?.context?.()||null;
   if(currentRace!==raceContext){raceContext=currentRace;if(plane?.type==='jet')plane=null;dust=[];pendingDust=[];previousDistance=null;next=clock+5;}
   if(guest()&&remoteDirty){const r=remoteFrame;remoteDirty=false;if(r){if(!plane||plane.type!==r.type||r.t<plane.t-1){plane={...r};previousDistance=null;}else {const err=Math.hypot(r.x-plane.x,r.z-plane.z);if(err>18){plane={...r};previousDistance=null;}else{plane.x+=(r.x-plane.x)*.18;plane.z+=(r.z-plane.z)*.18;plane.y=r.y;plane.t=Math.max(plane.t,r.t);}}}else{plane=null;last=null;previousDistance=null;}}
   if(!guest()&&!plane&&(clock>=next||force)){const type=force||((sequence%2)?'jet':'jumbo'),kind=type==='jet'||force?'rear':['rear','front','side'][Math.floor(sequence/2)%3];const anchor=type==='jet'?window.JoltRace?.sceneAnchor?.():null,ax=anchor?.x??x,az=anchor?.z??z,ay=anchor?.y??y,ash=anchor?.heading??heading,aspeed=anchor?.speed??speed;
     const routePath=key==='desert'?routeFrame(ax,az,ash,window.JoltDesert?.course):null;const sceneHeading=routePath?routePath.heading:ash;plane=flight(ax,ay,az,sceneHeading,aspeed,terrain,kind,sequence%2?1:-1,type);plane.raceScene=!!anchor;lastShare=-Infinity;sequence++;previousDistance=null;force=null;}
   if(window.JoltRace?.active?.()){dust=[];pendingDust=[];}
   for(const cue of dust)cue.delay-=dt;while(dust.length&&dust[0].delay<=0)pendingDust.push(dust.shift());
   if(!plane){last=null;document.documentElement.dataset.joltAirTraffic=JSON.stringify({active:false,sequence});return null;}
   plane.t+=dt;
   // The race set piece progresses on its own even if the spectator looks away.
   if(!guest()&&plane.raceScene&&!plane.leaderEventPlayed&&plane.t>=4){plane.leaderEventPlayed=true;window.JoltRace?.scheduleSetback?.('flyby');}
   plane.x+=plane.dx*plane.velocity*dt;plane.z+=plane.dz*plane.velocity*dt;
   if(plane.t>plane.duration||(!guest()&&Math.abs(plane.x-x)+Math.abs(plane.z-z)>2800)){if(!guest())shared()?.publish('air-clear',{});plane=null;last=null;previousDistance=null;next=clock+15+Math.random()*13;return null;}
   if(!guest()&&clock-lastShare>=.75){shared()?.publish('air-frame',plane);lastShare=clock;}
   last=sample(plane,x,y,z);const radial=previousDistance===null||dt<.0001?0:(last.distance-previousDistance)/dt;
   last.doppler=clamp(343/(343+clamp(radial,-175,175)),.63,1.68);previousDistance=last.distance;
   if(clock>reportAt+.20){reportAt=clock;document.documentElement.dataset.joltAirTraffic=JSON.stringify({...last,sequence,active:true});}
   return last;
 }
 // Camera composition only: avoid firing off a decorative cue while its actor is outside the visible sky.
 function inView(a,camera,target){
   if(!a)return false;const vx=target.x-camera.x,vy=target.y-camera.y,vz=target.z-camera.z,h=Math.hypot(vx,vz),dx=a.x-camera.x,dy=a.y-camera.y,dz=a.z-camera.z,d=Math.hypot(dx,dz);if(h<.1||d<1)return false;
   const dot=(vx*dx+vz*dz)/(h*d),az=Math.acos(clamp(dot,-1,1)),pitch=Math.atan2(dy,d)-Math.atan2(vy,h);
   return dot>0&&az<.55&&Math.abs(pitch)<.43&&a.distance<620;
 }
 function stageVisible(visible,key,x,z,heading,speed,terrain){
   if(guest()||!visible||!plane||plane.type!=='jet')return;
   if(!plane.raceScene&&!plane.leaderEventPlayed){plane.leaderEventPlayed=true;window.JoltRace?.scheduleSetback?.('flyby');}
   if(key!=='desert'||plane.dustPlayed||!window.JoltDesert)return;
   if(window.JoltRace?.active?.()){plane.dustPlayed=true;dust=[];pendingDust=[];return;}
   plane.dustPlayed=true;dust=dustScene(x,z,heading,terrain,(xx,zz)=>window.JoltDesert.surface(xx,zz),plane.bank>0?-1:1,window.JoltDesert.course,speed);if(dust.length){window.JoltAudio?.skyAccent?.('flyby-burst',dust[0]);shared()?.publish('dust-cues',{style:'air',points:dust});}
 }
 function framing(a,camera,target){if(!a)return 0;const vx=target.x-camera.x,vz=target.z-camera.z,vh=Math.hypot(vx,vz),dx=a.x-camera.x,dz=a.z-camera.z,dh=Math.hypot(dx,dz);if(vh<.15||dh<1)return 0;const facing=(dx*vx+dz*vz)/(dh*vh);if(facing<.46)return 0;const base=Math.atan2(target.y-camera.y,vh),elevation=Math.atan2(a.y-camera.y,dh);return clamp(elevation-base-.30,0,.19)*smooth(.46,.79,facing)*(1-smooth(550,900,a.distance));}
 window.JoltAirTraffic={update,flight,sample,framing,inView,stageVisible,routeFrame,dustScene,takeDust(){const q=pendingDust;pendingDust=[];return q;},current:()=>last,force(kind='jumbo'){force=kind;plane=null;dust=[];pendingDust=[];last=null;}};
 if(window.JoltDev?.enabled!==false&&new URLSearchParams(location.search).has('airliner-test')){const b=document.createElement('button');b.textContent='Пролёт самолёта';b.style='position:fixed;left:260px;top:125px;z-index:10;padding:10px;background:#ae762c;border:0;color:white;cursor:pointer';b.onclick=()=>window.JoltAirTraffic.force();document.body.append(b);const j=b.cloneNode();j.textContent='Пролёт реактивного';j.style.top='166px';j.onclick=()=>window.JoltAirTraffic.force('jet');document.body.append(j);}
})();
