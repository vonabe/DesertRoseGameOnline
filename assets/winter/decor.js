/* Original snowy spruce, illuminated holiday clusters and gift boxes.
 * Deterministic: same transforms in every multiplayer instance.
 * All scales are meters; rotations are radians. */
(function(root){
'use strict';
const species=[
 {name:'spruce-wide',near:'winter/decor-fir-a-near.g3dj',far:'winter/decor-fir-a-far.g3dj',nearDistance:48,maxDistance:470},
 {name:'spruce-narrow',near:'winter/decor-fir-b-near.g3dj',far:'winter/decor-fir-b-far.g3dj',nearDistance:48,maxDistance:470},
 {name:'holiday-spruce',near:'winter/decor-holiday-near.g3dj',far:'winter/decor-holiday-far.g3dj',nearDistance:82,maxDistance:350},
 {name:'gift-cluster',near:'winter/decor-gifts-near.g3dj',far:'winter/decor-gifts-far.g3dj',nearDistance:65,maxDistance:150},
 {name:'snow-willow',near:'winter/decor-willow-near.g3dj',far:'winter/decor-willow-far.g3dj',nearDistance:38,maxDistance:180},
 {name:'dry-grass',near:'winter/decor-dry-grass-near.g3dj',far:'winter/decor-dry-grass-far.g3dj',nearDistance:30,maxDistance:125}
];
const TAU=Math.PI*2;
const rand=(x,z,s=0)=>{
 let n=Math.imul(x|0,0x45d9f3b)^Math.imul(z|0,0x119de1f3)^Math.imul(s+19,0x27d4eb2d);
 n=Math.imul(n^(n>>>16),0x45d9f3b);n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967296;
};
const lerp=(a,b,t)=>a+(b-a)*t,smooth=t=>t*t*(3-2*t);
function noise(x,z,scale,seed){
 const a=Math.floor(x/scale),b=Math.floor(z/scale),u=smooth(x/scale-a),v=smooth(z/scale-b);
 return lerp(lerp(rand(a,b,seed),rand(a+1,b,seed),u),lerp(rand(a,b+1,seed),rand(a+1,b+1,seed),u),v);
}
function build(terrain){
 const points=terrain.course.points,n=points.length,instances=[],trunks=[],bins=new Map(),sampleCells=new Set();
 const contains=(x,z)=>terrain.contains?terrain.contains(x,z):true;
 const routeDistance=terrain.routeDistance||terrain.distance;
 const lake=terrain.lake;
 function allowed(x,z,minRoute,steep){
  if(!contains(x,z))return false;
  if(lake&&lake.rx&&lake.rz&&Math.hypot((x-lake.x)/lake.rx,(z-lake.z)/lake.rz)<1.07)return false;
  const surface=terrain.surface?.(x,z);if(surface==='ice'||surface==='water'||surface==='road')return false;
  const distance=routeDistance?.call(terrain,x,z);
  if(Number.isFinite(distance)&&distance<minRoute)return false;
  const y=terrain.height(x,z);
  return Number.isFinite(y)&&Math.abs(terrain.height(x+2,z)-terrain.height(x-2,z))<steep*4&&Math.abs(terrain.height(x,z+2)-terrain.height(x,z-2))<steep*4;
 }
 function accept(sp,x,z,scale,yaw,clearance=4){
  const u=Math.floor(x/9),v=Math.floor(z/9);
  for(let i=u-1;i<=u+1;i++)for(let j=v-1;j<=v+1;j++){
   for(const p of bins.get(i+':'+j)||[])if(Math.hypot(x-p.x,z-p.z)<Math.max(clearance,2.4*(scale+p.scale)))return false;
  }
  const key=u+':'+v,bin=bins.get(key)||[];
  bin.push({x,z,scale});bins.set(key,bin);
  const y=terrain.height(x,z)-.13*scale;instances.push([sp,x,y,z,scale,yaw]);
  if(sp<3)trunks.push({x,y,z,radius:.24*scale,height:(sp===1?10:11)*scale});
  return true;
 }
 function gift(x,z,scale,yaw){
  if(!allowed(x,z,8,.35))return false;
  instances.push([3,x,terrain.height(x,z)-.06,z,scale,yaw]);return true;
 }
 function normalAt(i){
  if(terrain.course.heading)return terrain.course.heading(i);
  const a=points[(i+n-1)%n],b=points[(i+1)%n],l=Math.hypot(b[0]-a[0],b[1]-a[1])||1;return[(b[0]-a[0])/l,(b[1]-a[1])/l];
 }
 // A bright welcome grove plus isolated holiday spots; reserve these before
 // placing the wild trees so their silhouettes and present piles remain readable.
 let walked=0,nextGrove=0;
 const start=terrain.course.start??0;
 for(let k=0;k<n;k++){
  const i=(k+start)%n,p=points[i],last=points[(i+n-1)%n];
  if(k)walked+=Math.hypot(p[0]-last[0],p[1]-last[1]);
  if(walked<nextGrove)continue;
  const first=k===0,dir=normalAt(i),sign=rand(i,0,26)>.5?1:-1;
  let found=0;
  for(let attempt=0;attempt<(first?12:5);attempt++){
   const o=first?(attempt%2?1:-1):sign,along=first?10+Math.floor(attempt/2)*15:8+attempt*16,side=first?14+rand(i,attempt,1)*5:17+rand(i,attempt,1)*8;
   const x=p[0]+dir[0]*along-dir[1]*o*side,z=p[1]+dir[1]*along+dir[0]*o*side,scale=(first?1.06:.93)+rand(i,attempt,2)*.38;
   if(!allowed(x,z,11,.48)||!accept(2,x,z,scale,rand(i,attempt,3)*TAU,8))continue;
   found++;
   for(let j=0;j<2;j++){
    const angle=Math.atan2(-dir[1]*o,dir[0]*o)+Math.PI+(j-.5)*1.7,r=2.2+rand(i,j,7)*1.4;
    gift(x+Math.cos(angle)*r,z+Math.sin(angle)*r,.63+rand(i,j,5)*.24,rand(i,j,6)*TAU);
   }
   if(!first&&found>=2)break;
  }
  nextGrove=walked+(first?650:1500+rand(i,0,27)*660);
 }
 // Natural stands generated in world-space jittered cells, NOT in rows parallel
 // to the road. Slow noise shapes forests and meadows; local noise opens glades.
 // Sample each unique spatial cell only once, even where the route bends.
 const cell=19,reach=440,stride=Math.max(1,Math.floor(n/1200));
 for(let i=0;i<n;i+=stride){
  const p=points[i],cx=Math.floor(p[0]/cell),cz=Math.floor(p[1]/cell),r=Math.ceil(reach/cell);
  for(let a=cx-r;a<=cx+r;a++)for(let b=cz-r;b<=cz+r;b++){
   const key=a+':'+b;if(sampleCells.has(key))continue;sampleCells.add(key);
   const x=(a+.14+.72*rand(a,b,3))*cell,z=(b+.14+.72*rand(a,b,4))*cell;
   const d=routeDistance?.call(terrain,x,z);
   if(Number.isFinite(d)&&d>reach)continue;
   const big=noise(x,z,720,8),mid=noise(x,z,165,9),local=noise(x,z,65,10);
   const forest=big*.70+mid*.23+local*.07;
   const threshold=d>210?.55:d>85?.43:.34;
   if(forest<threshold||rand(a,b,5)>Math.min(.94,Math.max(.05,(forest-threshold)*4.1)))continue;
   if(!allowed(x,z,17,.64))continue;
   const variant=rand(a,b,0)>.44?0:1,scale=.62+rand(a,b,1)**.70*.90;
   accept(variant,x,z,scale,rand(a,b,2)*TAU,5);
   // Denser interiors include a scattering of juvenile spruce trees separated
   // just enough for the mature branches to remain naturally irregular.
   if(big>.71&&local>.54&&rand(a,b,11)>.38){
    const nx=x+(rand(a,b,12)>.5?-1:1)*(7+rand(a,b,13)*3),nz=z+(rand(a,b,14)>.5?-1:1)*6.5;
    if(allowed(nx,nz,17,.63))accept(1,nx,nz,.40+rand(a,b,15)*.38,rand(a,b,16)*TAU,4);
   }
  }
 }
 // Mixed shrubs break up the monochrome snowfields, in loose irregular
 // groups on the shoulders. No extra physics bodies or shrubs on road/ice.
 for(let i=0;i<n;i+=5){const p=points[i],dir=normalAt(i);
   for(let side of [-1,1]){if(rand(i,side,61)<.40)continue;
     const center=14+rand(i,side,62)*43,amount=1+Math.floor(rand(i,side,63)*3);
     for(let j=0;j<amount;j++){const d=center+rand(i,j+side*7,64)*9,along=(rand(i,j+side*7,65)-.5)*15,
       x=p[0]+dir[0]*along-dir[1]*side*d,z=p[1]+dir[1]*along+dir[0]*side*d,sp=rand(i,j+side*7,66)>.43?4:5;
       if(allowed(x,z,13,.56))accept(sp,x,z,.65+rand(i,j+side*7,67)*.88,rand(i,j+side*7,68)*TAU,2);
     }
   }
 }
 return{species,instances,trunks};
}
root.JoltWinterDecor={build,species};
})(typeof window==='undefined'?globalThis:window);
