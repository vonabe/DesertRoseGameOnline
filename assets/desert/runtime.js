/* Desert Raid: terrain interpolation, physical triangles and checkpoint navigation. */
(()=>{
 const d=window.JoltDesertData,{x0,z0,step,nx,nz,heights,tiles,rocks}=d;
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 const arm=440;
 function center(z){return 2450+185*Math.sin(z*.00265)+115*Math.sin(z*.0061)+45*Math.sin(z*.0125)}
 const points=[];for(let z=0;z<=12000;z+=10)points.push([center(z),z]);
 for(let i=1;i<=70;i++){let a=Math.PI*i/70;points.push([center(12000)+arm*.5*(1-Math.cos(a)),12000+arm*.5*Math.sin(a)])}
 for(let z=11990;z>=0;z-=10)points.push([center(z)+arm,z]);
 for(let i=1;i<70;i++){let a=Math.PI*i/70;points.push([center(0)+arm*.5*(1+Math.cos(a)),-arm*.5*Math.sin(a)])}
 const lengths=[0];for(let i=1;i<points.length;i++)lengths.push(lengths[i-1]+Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1]));
 const length=lengths[lengths.length-1]+Math.hypot(points.at(-1)[0]-points[0][0],points.at(-1)[1]-points[0][1]),N=points.length;
 const courseIndex=i=>(i%N+N)%N;
 function heading(i){let a=points[courseIndex(i-1)],b=points[courseIndex(i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;return[dx/l,dz/l]}
 function offset(i,side,dy=0){const p=points[courseIndex(i)],d=heading(i),x=p[0]-d[1]*side,z=p[1]+d[0]*side;return[x,height(x,z)+dy,z]}
 const checkpoints=[];for(let d=530;d<length-220;d+=530){let i=lengths.findIndex(v=>v>=d);checkpoints.push(i)}
 for(const z of [2780,6850,10060]){const i=Math.round(z/10);const q=checkpoints.findIndex(k=>Math.abs(k-i)<32);if(q>=0)checkpoints[q]=i;else checkpoints.push(i)}
 checkpoints.sort((a,b)=>a-b);checkpoints.push(N-1);const total=checkpoints.length,course={points,heading,offset,height,start:2,length};
 const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
 const intervals=(z,ranges)=>Math.max(0,...ranges.map(([a,b])=>smooth(a-40,a+40,z)*(1-smooth(b-40,b+40,z))));
 const roadA=[[-150,680],[1790,2370],[3480,4540],[7540,8510]],roadB=[[650,1550],[5250,6320],[9750,10800]];
 function roadStrength(x,z){return Math.max((1-smooth(7,22,Math.abs(x-center(z))))*intervals(z,roadA),(1-smooth(7,22,Math.abs(x-center(z)-440)))*intervals(z,roadB))}
 function oasisRadius(x,z){const o=d.oasis;if(!o)return Infinity;return Math.hypot((x-center(z)-o.offset)/o.rx,(z-o.z)/o.rz)}
 function waterDepth(x,z){return oasisRadius(x,z)<1.02?Math.max(0,d.oasis.y-height(x,z)):0}
 function surface(x,z){if(waterDepth(x,z)>.025)return 'water';return roadStrength(x,z)>.70?'road':Math.min(Math.abs(x-center(z)),Math.abs(x-center(z)-440))<25?'gravel':'sand'}
 function routeDistance(x,z){if(z<0)return Math.abs(Math.hypot(x-center(0)-220,z)-220);if(z>12000)return Math.abs(Math.hypot(x-center(12000)-220,z-12000)-220);const slope=.49025*Math.cos(z*.00265)+.7015*Math.cos(z*.0061)+.5625*Math.cos(z*.0125);return Math.min(Math.abs(x-center(z)),Math.abs(x-center(z)-440))/Math.hypot(1,slope)}
 const cellSub=new Uint8Array((nx-1)*(nz-1));for(let j=0;j<nz-1;j++)for(let i=0;i<nx-1;i++){const x=x0+(i+.5)*step,z=z0+(j+.5)*step,q=routeDistance(x,z),o=oasisRadius(x,z);cellSub[j*(nx-1)+i]=q<16?8:q<50||o<2.05?4:2;}
 function sub(i,j){if(i<0||j<0||i>=nx-1||j>=nz-1)return 1;return cellSub[j*(nx-1)+i]}
 const get=(i,j)=>heights[clamp(j,0,nz-1)*nx+clamp(i,0,nx-1)],cat=(a,b,c,e,t)=>b+.5*t*(c-a+t*(2*a-5*b+4*c-e+t*(3*(b-c)+e-a)));
 function cubic(fi,fj){const x=fi/8,z=fj/8,i=Math.floor(x),j=Math.floor(z),u=x-i,v=z-j;
  const row=k=>cat(get(i-1,j+k),get(i,j+k),get(i+1,j+k),get(i+2,j+k),u),q=cat(row(-1),row(0),row(1),row(2),v),a=get(i,j),b=get(i+1,j),c=get(i,j+1),e=get(i+1,j+1);
  return clamp(q,Math.min(a,b,c,e),Math.max(a,b,c,e));
 }
 function vy(i,j,u,v,S){
  const fi=i*8+u*(8/S),fj=j*8+v*(8/S);
  if((u===0||u===S)&&(v===0||v===S))return get(i+(u===S?1:0),j+(v===S?1:0));
  if(u===0||u===S){const N=Math.min(S,sub(u===0?i-1:i+1,j)),p=v/S*N,a=Math.floor(p),t=p-a,k=8/N;return cubic(fi,j*8+a*k)*(1-t)+cubic(fi,j*8+Math.min(N,a+1)*k)*t}
  if(v===0||v===S){const N=Math.min(S,sub(i,v===0?j-1:j+1)),p=u/S*N,a=Math.floor(p),t=p-a,k=8/N;return cubic(i*8+a*k,fj)*(1-t)+cubic(i*8+Math.min(N,a+1)*k,fj)*t}
  return cubic(fi,fj)
 }
 function height(x,z){
  if(window.JoltDesertLOD?.useHeightField)return window.JoltDesertLOD.height(x,z);
  const fx=clamp((x-x0)/step,0,nx-1.00001),fz=clamp((z-z0)/step,0,nz-1.00001),i=Math.floor(fx),j=Math.floor(fz),S=sub(i,j),u0=(fx-i)*S,v0=(fz-j)*S,a0=Math.floor(u0),b0=Math.floor(v0),u=u0-a0,v=v0-b0;
  const a=vy(i,j,a0,b0,S),b=vy(i,j,a0+1,b0,S),c=vy(i,j,a0,b0+1,S),e=vy(i,j,a0+1,b0+1,S);
  return v>=u?a+v*(c-a)+u*(e-c):a+u*(b-a)+v*(e-b)
 }
 // Embed the entire scanned rock into the terrain; large masses share a foundation.
 function rockBase(x,z,s){const r=s*1.35;let floor=height(x,z);for(let i=0;i<8;i++){const a=i*Math.PI/4;floor=Math.min(floor,height(x+Math.cos(a)*r,z+Math.sin(a)*r))}return floor-Math.max(.75,s*.44)}

 const plantBins=new Map();let plantsBuilt=false;
 function plantIndex(){if(plantsBuilt)return;plantsBuilt=true;for(const e of window.JoltDesertVegetation?.instances||[]){if(e[0]!==2)continue;const key=Math.floor(e[1]/20)+":"+Math.floor(e[3]/20);let bin=plantBins.get(key);if(!bin)plantBins.set(key,bin=[]);bin.push(e);}}
 function bushResistance(x,z){plantIndex();let strength=0;const i=Math.floor(x/20),j=Math.floor(z/20);for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(const e of plantBins.get((i+a)+":"+(j+b))||[]){const rad=1.1*e[4]+.72,d2=(e[1]-x)**2+(e[3]-z)**2;if(d2<rad*rad)strength=Math.max(strength,1-Math.sqrt(d2)/rad);}return strength;}
 function contains(x,z){return x>=x0&&x<=x0+(nx-1)*step&&z>=z0&&z<=z0+(nz-1)*step}
 function* attachSteps(jolt,bodyPtr,nativeMesh,nativeHeightfield){
  const bi=jolt.wrapPointer(bodyPtr,jolt.BodyInterface);
  let terrainTriangles=0,tileCount=0,rockCount=0;
  const rockTotal=Math.ceil(rocks.length/1600)+(window.JoltDesertFaceData?.instances.length||0);
  if(nativeHeightfield&&window.JoltDesertLOD?.useHeightField){
    const lod=window.JoltDesertLOD,chunks=lod.chunks;for(let i=0;i<chunks.length;i++){nativeHeightfield(jolt,bi,lod.heightSamples(chunks[i]),1.0);yield {stage:"Физический рельеф · heightfield",done:i+1,total:chunks.length};}terrainTriangles=chunks.length*128*128*2;
  }else for(const t of tiles){
    const verts=[],gravel=[],sand=[],road=[],water=[],seen=new Map();
    for(let j=t.j0;j<t.j1;j++)for(let i=t.i0;i<t.i1;i++){
      const S=sub(i,j),ss=[];
      for(let b=0;b<=S;b++)for(let a=0;a<=S;a++){
        const fi=i*8+a*(8/S),fj=j*8+b*(8/S),key=fi+':'+fj;
        if(!seen.has(key)){seen.set(key,verts.length);verts.push([x0+fi*step/8,vy(i,j,a,b,S),z0+fj*step/8])}
        ss.push(seen.get(key));
      }
      for(let b=0;b<S;b++)for(let a=0;a<S;a++){
        const k=b*(S+1)+a,q=k+S+1,x=x0+(i+(a+.5)/S)*step,z=z0+(j+(b+.5)/S)*step,mat=surface(x,z);
        (mat==='road'?road:mat==='gravel'?gravel:mat==='water'?water:sand).push(ss[k],ss[q],ss[q+1],ss[k],ss[q+1],ss[k+1]);terrainTriangles+=2
      }
    }
    if(road.length){nativeMesh(jolt,bi,verts,road,1.0);yield {stage:"Физика terrain",done:tileCount,total:tiles.length};}
    if(gravel.length){nativeMesh(jolt,bi,verts,gravel,.86);yield {stage:"Физика terrain",done:tileCount,total:tiles.length};}
    if(sand.length)nativeMesh(jolt,bi,verts,sand,.72);if(water.length)nativeMesh(jolt,bi,verts,water,.59);
    yield {stage:"Физика terrain",done:++tileCount,total:tiles.length};
  }
  // Faceted boulders use the same rendered triangles, not invisible oversized boxes.
  for(let i=0;i<rocks.length;i+=1600){const v=[],ind=[];for(const tri of rocks.slice(i,i+1600))for(const p of tri){ind.push(v.length);v.push(p)}nativeMesh(jolt,bi,v,ind,.62);yield {stage:"Коллизии скал",done:++rockCount,total:rockTotal}}
  const face=window.JoltDesertFaceData;
  if(face)for(const [x,z,scale,yaw,baseY,scaleXYZ] of face.instances){const y=baseY??rockBase(x,z,scale),cs=Math.cos(yaw),sn=Math.sin(yaw),[sx,sy,sz]=scaleXYZ||[scale,scale,scale];
    const v=face.verts.map(p=>[x+p[0]*sx*cs+p[2]*sz*sn,y+p[1]*sy,z-p[0]*sx*sn+p[2]*sz*cs]);nativeMesh(jolt,bi,v,face.indices,.7);yield {stage:"Коллизии скал",done:++rockCount,total:rockTotal};
  }
  const solidPlants=(window.JoltDesertVegetation?.instances||[]).filter(e=>e[0]===0||e[0]===1||e[0]===4);
  // Real trunk collision, not a canopy-sized invisible solid. Low-sided closed cylinders are batched.
  for(let i=0;i<solidPlants.length;i+=100){const verts=[],ind=[];
    for(const [sp,x,y,z,s] of solidPlants.slice(i,i+100)){const radius=(sp===0?.19:sp===1?.26:.27)*s,trunkHeight=(sp===0?2.8:sp===1?2.4:3.85)*s,base=Math.min(y,height(x,z))-.15;
      const start=verts.length,N=10;for(let k=0;k<2;k++)for(let j=0;j<N;j++){const a=j*Math.PI*2/N;verts.push([x+radius*Math.cos(a),base+k*trunkHeight,z+radius*Math.sin(a)]);}
      for(let j=0;j<N;j++){const k=(j+1)%N;ind.push(start+j,start+j+N,start+k+N,start+j,start+k+N,start+k);}
      for(let j=1;j<N-1;j++){ind.push(start,start+j,start+j+1,start+N,start+N+j+1,start+N+j);}
    }nativeMesh(jolt,bi,verts,ind,.50);yield {stage:"Стволы и кактусы",done:Math.min(i+100,solidPlants.length),total:solidPlants.length};}
  document.documentElement.dataset.joltPlantCollision=JSON.stringify({trunks:solidPlants.length,bushes:"soft"});
  document.documentElement.dataset.desertPhysics=JSON.stringify({tiles:tiles.length,rockTriangles:rocks.length,terrainTriangles,roadFriction:1,gravelFriction:.86,sandFriction:.72});
 }
 function attach(jolt,bodyPtr,nativeMesh){for(const _ of attachSteps(jolt,bodyPtr,nativeMesh)){} }
 const ui=document.createElement('section');ui.id='desert-navigation';ui.style='position:fixed;right:13px;top:151px;width:210px;padding:12px;background:#1f2429dc;border:1px solid #e8ab6655;border-radius:8px;color:#ffe7c2;font:13px system-ui;z-index:5;pointer-events:none;display:none';
 ui.innerHTML='<div style="font-size:12px;letter-spacing:2px;color:#db9d63">DESERT RAID</div><div style="font-size:20px;font-weight:700;margin:4px 0" id="desert-stage">0 / …</div><canvas id="desert-map" width="210" height="160" style="width:100%;border-radius:4px;background:#503921"></canvas><div id="desert-direction" style="font-weight:600;margin:8px 0 4px"></div><div id="desert-time"></div><div id="desert-warning" style="color:#ffb36b;min-height:17px;margin-top:8px"></div><div style="height:5px;background:#81593f;margin-top:7px;border-radius:3px;overflow:hidden"><div id="desert-progress" style="height:100%;width:0;background:#f6bf66"></div></div>';
 document.body.append(ui);
 const flare=document.createElement('div');flare.style='position:fixed;inset:0;pointer-events:none;z-index:2;display:none';document.body.append(flare);
 function glare(x,y,visibility){if(!active||visibility<=.015){flare.style.display='none';return}flare.style.display='block';flare.style.background='radial-gradient(circle at '+x+'% '+y+'%,rgba(255,244,197,'+(.34*visibility)+') 0%,rgba(255,210,140,'+(.16*visibility)+') 7%,rgba(255,190,115,'+(.06*visibility)+') 23%,transparent 55%),radial-gradient(circle at '+(100-x)+'% '+(100-y)+'%,rgba(130,210,240,'+(.035*visibility)+'),transparent 12%)'}const canvas=ui.querySelector('canvas'),g=canvas.getContext('2d');
 let last=0,start=0,penalty=0,warning='',until=0,final=0,active=false,lastFrame=0;
 let courseCursor=2,lap=1,missed=false;
 function spawn(index=last?checkpoints[last-1]+2:2){
  index=courseIndex(index);const p=offset(index,0,1.08),d=heading(index);
  return{x:p[0],z:p[2],y:p[1],yaw:Math.atan2(d[0],d[1]),index}
 }
 function begin(){last=0;lap=1;missed=false;window.JoltRace?.missedCheckpoint?.(0);courseCursor=2;start=performance.now();penalty=0;warning='';until=0;final=0;active=true;ui.style.display='block';return spawn(2)}
 function leave(){active=false;missed=false;window.JoltRace?.missedCheckpoint?.(0);ui.style.display='none';flare.style.display='none'}
 function respawn(reason){warning=reason;until=performance.now()+3500;penalty+=5;const p=spawn();courseCursor=p.index;return p}
 function restore(){if(final)return null;warning='Возврат на маршрут · +5 сек.';until=performance.now()+3500;penalty+=5;
   // Back up a few metres along the same leg, without losing checked waypoints.
   const lastGate=last?checkpoints[last-1]:0,idx=courseCursor<lastGate&&lastGate-courseCursor>50?lastGate+2:Math.max(lastGate+2,courseCursor-2);
   const p=spawn(idx);courseCursor=p.index;return p;
 }
 function update(x,z,fx,fz){
  if(!active||final)return null;
  let now=performance.now();const next=last+1,idx=checkpoints[last],p=points[idx],tx=p[0],tz=p[1],dx=tx-x,dz=tz-z,range=Math.hypot(dx,dz);
  let best=Infinity,nearest=courseCursor;for(let i=-25;i<=65;i++){const q=clamp(courseCursor+i,0,N-1),a=points[q],dist=(a[0]-x)**2+(a[1]-z)**2;if(dist<best){best=dist;nearest=q}}
  courseCursor=nearest;
  const isArch=[2780,6850,10060].includes(tz)&&idx<1201;
  const hh=heading(idx),along=(x-tx)*hh[0]+(z-tz)*hh[1];
  if(range<(isArch?11:34)&&(last!==total-1||along>=0)){
    last++;missed=false;window.JoltRace?.missedCheckpoint?.(0);window.JoltRace?.checkpointSound?.();warning='Чекпоинт '+last+' пройден';until=now+2300;
    if(last===total){final=1;warning='ФИНИШ!';until=Infinity;courseCursor=N-1;
      const seconds=(window.JoltRace?.context()?.time??((now-start)/1000))+penalty;
      ui.querySelector('#desert-stage').textContent=total+' / '+total+' · ФИНИШ';
      ui.querySelector('#desert-time').textContent=Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0')+' · '+(length/1000).toFixed(2)+' км';
      ui.querySelector('#desert-direction').textContent='Заезд завершён';ui.querySelector('#desert-warning').textContent='ФИНИШ!';ui.querySelector('#desert-progress').style.width='100%';
      window.JoltRace?.finishPlayer(penalty);document.documentElement.dataset.desertStage=JSON.stringify({last,total,lap,penalty,courseLength:length,finished:true});return null;
    }
  }else{
    const h=heading(idx),passed=(x-tx)*h[0]+(z-tz)*h[1];
    if(passed>38&&courseCursor>idx+3)missed=true;if(missed)window.JoltRace?.missedCheckpoint?.(next,range);
    if((passed>115&&range<350)||best>380*380||!contains(x,z))return respawn('Маршрут пропущен · +5 сек.');
  }
  if(now-lastFrame<83)return null;lastFrame=now;
  let seconds=Math.floor(window.JoltRace?.context()?.time??((now-start)/1000))+penalty;ui.querySelector('#desert-stage').textContent=last+' / '+total+' · круг '+lap;
  ui.querySelector('#desert-time').textContent=(Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'))+'  ·  '+(raceProgress().meters/1000).toFixed(2)+' км';
  ui.querySelector('#desert-warning').textContent=now<until?warning:'';
  ui.querySelector('#desert-progress').style.width=clamp(raceProgress().meters/(lengths[N-1]-lengths[course.start])*100,0,100)+'%';
  const fwd=Math.hypot(fx,fz)||1;fx/=fwd;fz/=fwd;
  const target=points[checkpoints[last]],ddx=target[0]-x,ddz=target[1]-z,rel=Math.atan2(-ddx*fz+ddz*fx,ddx*fx+ddz*fz),degrees=rel*180/Math.PI;
  ui.querySelector('#desert-direction').textContent=(Math.abs(degrees)<15?'↑ Прямо':degrees>0?'↱ Правее':'↰ Левее')+' · '+Math.round(Math.hypot(ddx,ddz))+' м';
  const scale=.17,project=(xx,zz)=>[105+(-(xx-x)*fz+(zz-z)*fx)*scale,118-((xx-x)*fx+(zz-z)*fz)*scale];
  g.fillStyle='#59422b';g.fillRect(0,0,210,160);g.strokeStyle='#7d6040';g.lineWidth=.6;
  for(let off=-180;off<=180;off+=60){g.beginPath();for(let i=-20;i<=95;i++){const a=offset(courseCursor+i,off),[sx,sy]=project(a[0],a[2]);if(i===-20)g.moveTo(sx,sy);else g.lineTo(sx,sy)}g.stroke()}
  if(d.oasis&&Math.abs(z-d.oasis.z)<1100){g.fillStyle='#477d87';g.beginPath();for(let i=0;i<=60;i++){const a=i*Math.PI/30,zz=d.oasis.z+Math.sin(a)*d.oasis.rz,xx=center(zz)+d.oasis.offset+Math.cos(a)*d.oasis.rx,[sx,sy]=project(xx,zz);if(i===0)g.moveTo(sx,sy);else g.lineTo(sx,sy);}g.closePath();g.fill();}
  g.strokeStyle='#f8c481';g.lineWidth=2;g.setLineDash([6,6]);g.beginPath();g.moveTo(105,118);
  for(let i=last;i<Math.min(last+3,total);i++){const a=points[checkpoints[i]],[sx,sy]=project(a[0],a[1]);g.lineTo(sx,sy)}g.stroke();g.setLineDash([]);
  for(let i=Math.max(0,last-1);i<Math.min(total,last+4);i++){const a=points[checkpoints[i]],[sx,sy]=project(a[0],a[1]);g.fillStyle=i===last?'#ffd478':'#cfa373';g.beginPath();g.arc(sx,sy,i===last?6:3,0,Math.PI*2);g.fill()}
  const rivals=window.JoltRace?.context()?.cars||[],rivalColors=['#6ca8ff','#ffe05a','#f7f4e8'];
  for(const a of rivals){const p=a.body.GetPosition(),[rx,ry]=project(p.GetX(),p.GetZ()),dx=rx-105,dy=ry-118;const t=Math.min(1,dx>0?96/dx:dx<0?-96/dx:1,dy>0?34/dy:dy<0?-110/dy:1),sx=105+dx*t,sy=118+dy*t;
    g.fillStyle=rivalColors[a.k%3];g.strokeStyle='#28221d';g.lineWidth=1.5;g.beginPath();
    if(t<1){const ang=Math.atan2(dy,dx);g.moveTo(sx+Math.cos(ang)*5,sy+Math.sin(ang)*5);g.lineTo(sx+Math.cos(ang+2.35)*5,sy+Math.sin(ang+2.35)*5);g.lineTo(sx+Math.cos(ang-2.35)*5,sy+Math.sin(ang-2.35)*5);g.closePath();}else g.arc(sx,sy,4.7,0,Math.PI*2);g.fill();g.stroke();
  }
  document.documentElement.dataset.joltMinimapRivals=String(rivals.length);
  g.fillStyle='white';g.beginPath();g.moveTo(105,110);g.lineTo(100,124);g.lineTo(110,124);g.closePath();g.fill();
  document.documentElement.dataset.desertStage=JSON.stringify({last,next,total,lap,z,x,penalty,courseLength:length,courseCursor});return null
 }
 function raceProgress(){const previous=last?checkpoints[last-1]:course.start,next=last<total?checkpoints[last]:N-1;const index=final?N-1:clamp(courseCursor,previous,Math.max(previous,next-1));return {index,progress:Math.max(0,index-course.start),meters:lengths[index]-lengths[course.start],checkpoint:last,total,finished:!!final};}
 course.meters=index=>lengths[clamp(index,0,N-1)]-lengths[course.start];course.raceLength=lengths[N-1]-lengths[course.start];
 function target(){if(!active||final)return null;const idx=checkpoints[last],p=points[idx],x=p[0],z=p[1];return{x,z,y:height(x,z),last,total}}
 window.JoltDesert={tiles,center,height,contains,attach,attachSteps,begin,leave,update,spawn,respawn,restore,target,glare,course,roadStrength,surface,waterDepth,oasisRadius,oasis:d.oasis,rockBase,bushResistance,raceProgress,finishIndex:checkpoints[total-1]};
})();
