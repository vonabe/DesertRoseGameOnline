/* Frost Valley: deterministic, separately streamed winter world.
 * Every visual and physical tile uses the same quantized grid and stitched border.
 * The racing route is an arc-length sampled spline, not an overlay on the desert. */
(function(root){
 'use strict';
 const X0=-11264,X1=-3072,Z0=-4864,Z1=4864,TILE=256;
 const lake={x:-5850,z:1350,rx:1050,rz:1600,y:82};
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n)),smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)},mix=(a,b,t)=>a+(b-a)*t;
 function hash(x,z){let k=Math.imul(x,0x1f123bb5)^Math.imul(z,0x5f356495)^0x712bd35;k=Math.imul(k^(k>>>15),0x2c1b3c6d);return ((k^(k>>>12))>>>0)/4294967295}
 function noise(x,z){const ix=Math.floor(x),iz=Math.floor(z),u=smooth(0,1,x-ix),v=smooth(0,1,z-iz);return mix(mix(hash(ix,iz),hash(ix+1,iz),u),mix(hash(ix,iz+1),hash(ix+1,iz+1),u),v)}
 const gauss=(x,z,cx,cz,rx,rz)=>Math.exp(-(((x-cx)/rx)**2+((z-cz)/rz)**2));
 const baseAnchors=[[-9660,-3270],[-9420,-3650],[-8930,-3820],[-8620,-3650],[-8250,-3430],[-7930,-3680],[-7380,-3840],[-6970,-3530],[-6670,-3110],[-6120,-3000],[-5780,-2580],[-5210,-2290],[-4820,-1910],[-4480,-1690],[-4580,-1250],[-4970,-1040],[-5150,-670],[-5560,-460],[-6000,-230],[-6290,90],[-6590,580],[-6960,1030],[-6810,1500],[-6670,1950],[-6970,2420],[-6700,2780],[-7160,3570],[-7600,3740],[-8140,3840],[-8510,3560],[-9040,3410],[-9250,3020],[-9770,2740],[-9750,2380],[-10080,2000],[-10080,1220],[-9640,930],[-9440,460],[-9810,140],[-10180,-620],[-9960,-1110],[-9830,-1740],[-9480,-2110],[-9670,-2540]];
 // Deliberately alternating S-bends at driving scale rather than kilometer
 // straightaways. Use the existing large-scale route as its corridor, then
 // insert controlled intermediate curve points (no zigzag noise).
 const anchors=[];
 for(let i=0;i<baseAnchors.length;i++){
   const a=baseAnchors[i],b=baseAnchors[(i+1)%baseAnchors.length],dx=b[0]-a[0],dz=b[1]-a[1],L=Math.hypot(dx,dz);anchors.push(a);
   if(L<240)continue;
   const sign=i%2?-1:1,iceNear=Math.hypot(((a[0]+b[0])/2-lake.x)/lake.rx,((a[1]+b[1])/2-lake.z)/lake.rz)<1.07,
     amp=Math.min(75,L*.145)*(iceNear?.58:1)*(.78+.27*hash(i,118));
   const pair=L>325?[[.29,sign*amp],[.71,-sign*amp*.90]]:[[.5,sign*amp*.82]];
   for(const [t,o] of pair)anchors.push([a[0]+dx*t-dz/L*o,a[1]+dz*t+dx/L*o]);
 }
 function cat(a,b,c,d,t){return b+.5*t*(c-a+t*(2*a-5*b+4*c-d+t*(3*(b-c)+d-a)))}
 const spline=[];for(let i=0;i<anchors.length;i++){const a=anchors[(i+anchors.length-1)%anchors.length],b=anchors[i],c=anchors[(i+1)%anchors.length],d=anchors[(i+2)%anchors.length];for(let j=0;j<320;j++){const t=j/320;spline.push([cat(a[0],b[0],c[0],d[0],t),cat(a[1],b[1],c[1],d[1],t)])}}
 const cumulative=[0];for(let i=1;i<=spline.length;i++){const a=spline[i-1],b=spline[i%spline.length];cumulative.push(cumulative[i-1]+Math.hypot(b[0]-a[0],b[1]-a[1]))}
 const length=cumulative.at(-1),N=Math.ceil(length/6),spacing=length/N,points=[];let cursor=0;
 for(let i=0;i<N;i++){const s=i*spacing;while(cumulative[cursor+1]<s)cursor++;const a=spline[cursor],b=spline[(cursor+1)%spline.length],t=(s-cumulative[cursor])/(cumulative[cursor+1]-cumulative[cursor]);points.push([mix(a[0],b[0],t),mix(a[1],b[1],t)])}
 const index=i=>(i%N+N)%N,start=18;
 function heading(i){const a=points[index(i-1)],b=points[index(i+1)],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz)||1;return[dx/l,dz/l]}
 function radius(x,z){return Math.hypot((x-lake.x)/lake.rx,(z-lake.z)/lake.rz)}
 function surface(x,z){return radius(x,z)<.995?'ice':'snow'}
 function contains(x,z){return x>=X0&&x<=X1&&z>=Z0&&z<=Z1}
 function mountains(x,z){
   // Distinct steep glaciated massifs on the outside of the valley, rolling middle hills.
   const ridges=760*gauss(x,z,-10880,-3320,590,1300)+830*gauss(x,z,-10790,2340,630,1780)+670*gauss(x,z,-7700,4510,1500,650)+1050*gauss(x,z,-3550,-2150,690,1700)+680*gauss(x,z,-3300,3600,650,1100)+540*gauss(x,z,-7220,-4670,1700,530)+290*gauss(x,z,-7840,1080,1100,1500);
   const detail=.65+.35*noise(x/490,z/490),rib=1-Math.abs(2*noise(x/220+noise(x/580,z/560)*1.8,z/220)-1);
   const ridge=ridges*(detail*.82+.32*rib),rolling=30+100*noise(x/1100,z/1100)+38*noise(x/480,z/480)+13*noise(x/180,z/180);
   const small=9*(noise(x/68,z/68)-.5)+3.5*(noise(x/20,z/20)-.5);
   return mix(lake.y,rolling+ridge*.74+small,smooth(1.0,1.42,radius(x,z)));
 }
 // Route bed grades are smoothed before road shoulders are carved. Lake crossings
 // are flat ice, and road width/packing follow a continuous spline.
 let grade=points.map(p=>mountains(...p));
 for(let pass=0;pass<36;pass++){const prior=grade;grade=prior.map((y,i)=>(prior[index(i-4)]+2*prior[index(i-2)]+4*y+2*prior[index(i+2)]+prior[index(i+4)])/10)}
 grade=grade.map((v,i)=>mix(lake.y,v,smooth(1.0,1.18,radius(...points[i]))));
 // Grade limit avoids impossible snowy uphill stops. Multiple passes preserve the
 // high-level hill layout while keeping a 10% grade on packed and frozen segments.
 for(let pass=0;pass<4;pass++){for(let i=0;i<N;i++)grade[i]=Math.min(grade[i],grade[index(i-1)]+.075*spacing);for(let i=N-1;i>=0;i--)grade[i]=Math.min(grade[i],grade[index(i+1)]+.075*spacing)}
 // Smooth slope crests after enforcing the grade limit (limit passes create kinks).
 for(let pass=0;pass<14;pass++){const prior=grade;grade=prior.map((y,i)=>(prior[index(i-2)]+2*prior[index(i-1)]+4*y+2*prior[index(i+1)]+prior[index(i+2)])/10)}
 // Deliberate rounded rally crests: selected in open, dry, nearly straight
 // stretches and well away from timed gates. Shared by visual + physical mesh.
 const jumps=[],jumpSegments=new Int16Array(N);jumpSegments.fill(-1);
 const gateCount=Math.max(32,Math.ceil(length/445)),gateSpace=N/gateCount;
 for(let target=650;target<length-550;target+=1950){
   let best=null,score=Infinity;
   for(let delta=-29;delta<=29;delta++){
     const rel=Math.round(target/spacing)+delta,i=index(start+rel);
     const gateGap=Math.abs(rel-Math.round(rel/gateSpace)*gateSpace)*spacing;
     if(gateGap<68||radius(...points[i])<1.38)continue;
     const a=heading(i-4),b=heading(i+4),turn=Math.abs(Math.atan2(a[0]*b[1]-a[1]*b[0],a[0]*b[0]+a[1]*b[1]));
     const slope=Math.abs(grade[index(i+4)]-grade[index(i-4)])/(8*spacing);
     if(turn>.26||slope>.065)continue;
     const value=turn*3+slope*12+Math.abs(delta)*.024;
     if(value<score){score=value;best={index:i,meters:rel*spacing,half:16+(jumps.length%3)*1.5,height:1.55+(jumps.length%3)*.18};}
   }
   if(!best)continue;
   const n=jumps.length;jumps.push(best);const reach=Math.ceil(best.half/spacing)+1;
   for(let j=-reach;j<=reach;j++)jumpSegments[index(best.index+j)]=n;
 }
 function jumpOffset(segment,t){const n=jumpSegments[segment];if(n<0)return 0;const j=jumps[n],d=((segment-j.index+N*2+Math.floor(N/2))%N-Math.floor(N/2)+t)*spacing;if(Math.abs(d)>=j.half)return 0;return j.height*(.5+.5*Math.cos(Math.PI*d/j.half));}
 const buckets=new Map(),wideBuckets=new Map(),key=(ix,iz)=>ix+':'+iz,bin=(v,origin)=>Math.floor((v-origin)/TILE);
 for(let i=0;i<N;i++){const a=points[i],b=points[index(i+1)];for(let iz=bin(Math.min(a[1],b[1])-110,Z0);iz<=bin(Math.max(a[1],b[1])+110,Z0);iz++)for(let ix=bin(Math.min(a[0],b[0])-110,X0);ix<=bin(Math.max(a[0],b[0])+110,X0);ix++){const k=key(ix,iz);if(!buckets.has(k))buckets.set(k,[]);buckets.get(k).push(i)}}
 // Broader spatial index keeps forest sampling and off-route recovery linear.
 for(let i=0;i<N;i++){const a=points[i],b=points[index(i+1)];for(let iz=bin(Math.min(a[1],b[1])-600,Z0);iz<=bin(Math.max(a[1],b[1])+600,Z0);iz++)for(let ix=bin(Math.min(a[0],b[0])-600,X0);ix<=bin(Math.max(a[0],b[0])+600,X0);ix++){const k=key(ix,iz);if(!wideBuckets.has(k))wideBuckets.set(k,[]);wideBuckets.get(k).push(i)}}
 function nearest(x,z,global=false){
   const cand=(global?wideBuckets:buckets).get(key(bin(x,X0),bin(z,Z0)));let best=Infinity,idx=start,frac=0;
   const update=i=>{const a=points[i],b=points[index(i+1)],dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1),v=(x-a[0]-dx*t)**2+(z-a[1]-dz*t)**2;if(v<best){best=v;idx=i;frac=t}}
   if(cand)for(const i of cand)update(i);
   if(global&&best>600*600)for(let i=0;i<N;i++)update(i);
   return {distance:Math.sqrt(best),index:index(idx+(frac>.5?1:0)),segment:idx,t:frac}
 }
 function distance(x,z){return nearest(x,z,true).distance}
 // A continuous packing mask sampled at terrain vertices. Never overlay a second road plane.
 function roadPacking(x,z){return surface(x,z)==='ice'?0:1-smooth(7.5,12.0,nearest(x,z).distance)}
 // Per-vertex visual-only route coordinates. Signed distance allows fine
 // sub-grid tyre tracks in the fragment shader even on the 2m native mesh.
 function roadVisual(x,z){
   const n=nearest(x,z);if(!Number.isFinite(n.distance)||n.distance>=22)return [1,.5,0];
   const a=points[n.segment],b=points[index(n.segment+1)],dx=b[0]-a[0],dz=b[1]-a[1],side=Math.sign(dx*(z-a[1])-dz*(x-a[0]))*n.distance;
   return [surface(x,z)==='ice'?1:smooth(7.5,12,n.distance),clamp(.5+side/44,0,1),1-smooth(12,21,n.distance)];
 }
 function routeDistance(x,z){const b=key(bin(x,X0),bin(z,Z0));return wideBuckets.has(b)?nearest(x,z,true).distance:10000}
 function nearestIndex(x,z){return nearest(x,z,true).index}
 function analytic(x,z){
   if(radius(x,z)<1.0)return lake.y;
   let y=mountains(x,z);const n=nearest(x,z);
   if(n.distance<85){const road=cat(grade[index(n.segment-1)],grade[n.segment],grade[index(n.segment+1)],grade[index(n.segment+2)],n.t);
      // A graded, broad road bed, with a shallow crown and no berms under wheels.
      const crown=.025*(1-smooth(0,8,n.distance));
      const phase=(n.segment+n.t)/N*Math.PI*2;
      // Rounded rolling undulations: occasional compressions and crests, not
      // 2m pyramid bumps. Same across the road width, calm on lake approaches.
      const wave=(.20+.13*Math.sin(phase*29)) * Math.sin(phase*487)+.085*Math.sin(phase*691+.45);
      const undulation=wave*smooth(1.09,1.30,radius(x,z));
      y=mix(road+crown+undulation+jumpOffset(n.segment,n.t),y,smooth(11.5,85,n.distance));
   }
   return mix(lake.y,y,smooth(1.0,1.16,radius(x,z)));
 }
 const tiles=[],byKey=new Map(),cols=(X1-X0)/TILE,rows=(Z1-Z0)/TILE;
 // Fine tiles close to the course, midrange at the shoulder, coarse distant terrain.
 for(let iz=0;iz<rows;iz++)for(let ix=0;ix<cols;ix++){const x=X0+ix*TILE,z=Z0+iz*TILE,cx=x+TILE/2,cz=z+TILE/2,n=nearest(cx,cz,true).distance;
   const step=n<190?2:n<350?4:n<650?8:16;
   const t={key:key(ix,iz),ix,iz,x0:x,z0:z,x1:x+TILE,z1:z+TILE,cx,cz,step};tiles.push(t);byKey.set(t.key,t)}
 function tileAt(x,z){return byKey.get(key(clamp(bin(x,X0),0,cols-1),clamp(bin(z,Z0),0,rows-1)))}
 // Neighbor LOD edges interpolate at the coarser spacing. Both tiles share a
 // mathematically identical piecewise linear edge, including the 4m/16m cases.
 function sample(t,x,z){
   const eps=1e-5;let sx=t.step,sz=t.step;
   if(Math.abs(x-t.x0)<eps)sx=Math.max(sx,byKey.get(key(t.ix-1,t.iz))?.step||sx);
   if(Math.abs(x-t.x1)<eps)sx=Math.max(sx,byKey.get(key(t.ix+1,t.iz))?.step||sx);
   if(Math.abs(z-t.z0)<eps)sz=Math.max(sz,byKey.get(key(t.ix,t.iz-1))?.step||sz);
   if(Math.abs(z-t.z1)<eps)sz=Math.max(sz,byKey.get(key(t.ix,t.iz+1))?.step||sz);
   if(sx>t.step){const q=Math.floor((z-t.z0)/sx)*sx+t.z0;return mix(analytic(x,q),analytic(x,q+sx),(z-q)/sx)}
   if(sz>t.step){const q=Math.floor((x-t.x0)/sz)*sz+t.x0;return mix(analytic(q,z),analytic(q+sz,z),(x-q)/sz)}
   return analytic(x,z)
 }
 function grid(t){if(t.grid)return t.grid;const step=t.step,n=TILE/step+1,a=new Float32Array(n*n);let min=Infinity,max=-Infinity;for(let j=0;j<n;j++)for(let i=0;i<n;i++){const y=sample(t,t.x0+i*step,t.z0+j*step);a[j*n+i]=y;min=Math.min(min,y);max=Math.max(max,y)}return t.grid={a,n,min,max}}
 function height(x,z){x=clamp(x,X0,X1);z=clamp(z,Z0,Z1);const t=tileAt(x,z),g=grid(t),fi=clamp((x-t.x0)/t.step,0,g.n-1.000001),fj=clamp((z-t.z0)/t.step,0,g.n-1.000001),i=Math.floor(fi),j=Math.floor(fj),u=fi-i,v=fj-j;const a=g.a[j*g.n+i],b=g.a[j*g.n+i+1],c=g.a[(j+1)*g.n+i],d=g.a[(j+1)*g.n+i+1];return v>=u?a+v*(c-a)+u*(d-c):a+u*(b-a)+v*(d-b)}
 function offset(i,side,dy=0){const p=points[index(i)],h=heading(i),x=p[0]-h[1]*side,z=p[1]+h[0]*side;return[x,height(x,z)+dy,z]}
 function spawn(i=start){i=index(i);const p=offset(i,0,1.15),h=heading(i);return{x:p[0],y:p[1],z:p[2],yaw:Math.atan2(h[0],h[1]),index:i}}
 const course={points,heading,offset,height,start,length,meters(i){return (i-start)*spacing}};
 function normal(x,z,step=5){const dx=(analytic(x+step,z)-analytic(x-step,z))/(2*step),dz=(analytic(x,z+step)-analytic(x,z-step))/(2*step),l=Math.hypot(dx,1,dz);return[-dx/l,1/l,-dz/l]}
 // Use one physical tile grid for every LOD; coarse visual LODs are generated
 // when far away, with the original high-resolution edge as a fan on each side.
 function geometry(t,lod=0){
   const g=grid(t),v=[],groups={snow:[],ice:[]},seen=new Map(),unit=Math.min(8,2**lod),stride=t.step*unit,M=(g.n-1)/unit;
   const vertex=(i,j)=>{const k=i+':'+j;if(seen.has(k))return seen.get(k);const x=t.x0+i*t.step,z=t.z0+j*t.step,y=g.a[j*g.n+i],q=(()=>{if(i>0&&i<g.n-1&&j>0&&j<g.n-1){const dx=(g.a[j*g.n+i+1]-g.a[j*g.n+i-1])/(2*t.step),dz=(g.a[(j+1)*g.n+i]-g.a[(j-1)*g.n+i])/(2*t.step),l=Math.hypot(dx,1,dz);return[-dx/l,1/l,-dz/l]}return normal(x,z,Math.max(3,t.step*.65))})(),n=v.length/6;seen.set(k,n);v.push(x,y,z,...q);return n};
   const tri=(a,b,c)=>{const x=(v[a*6]+v[b*6]+v[c*6])/3,z=(v[a*6+2]+v[b*6+2]+v[c*6+2])/3;groups[surface(x,z)].push(a,b,c)};
   for(let j=0;j<M;j++)for(let i=0;i<M;i++){
     const a=i*unit,b=j*unit,e=a+unit,f=b+unit,q=[vertex(a,b)];if(i===0)for(let k=b+1;k<f;k++)q.push(vertex(a,k));q.push(vertex(a,f));if(j===M-1)for(let k=a+1;k<e;k++)q.push(vertex(k,f));q.push(vertex(e,f));if(i===M-1)for(let k=f-1;k>b;k--)q.push(vertex(e,k));q.push(vertex(e,b));if(j===0)for(let k=e-1;k>a;k--)q.push(vertex(k,b));
     if(q.length===4||unit===1){tri(q[0],q[1],q[2]);tri(q[0],q[2],q[3])}
     else{const m=vertex(a+unit/2,b+unit/2);for(let k=0;k<q.length;k++)tri(q[k],q[(k+1)%q.length],m)}
   }
   return {tile:t,lod,verts:new Float32Array(v),groups:Object.fromEntries(Object.entries(groups).map(([k,a])=>[k,new Uint16Array(a)])),bounds:[t.cx,(g.min+g.max)/2,t.cz,TILE/2+1,(g.max-g.min)/2+1,TILE/2+1]}
 }
 function samples(t){const g=grid(t),count=2**Math.ceil(Math.log2(g.n)),data=new Float32Array(count*count);for(let j=0;j<count;j++)for(let i=0;i<count;i++)data[j*count+i]=i<g.n&&j<g.n?g.a[j*g.n+i]:3.4028234663852886e38;return{x0:t.x0,z0:t.z0,step:t.step,count,data}}
 // Spline road-ribbon visual on packed snow; physical wheels remain on the same
 // underlying heightfield. Ice stays visible across the lake, not white asphalt.
 function ribbons(){const all=[];for(let s=0;s<N;s+=54){const v=[],a=[],end=Math.min(N,s+54);for(let i=s;i<=end;i++){
      for(const side of [-8,-5.7,-2.4,0,2.4,5.7,8]){const p=offset(i,side,.047);v.push(...p,...normal(p[0],p[2]));}
      if(i===end)continue;if(radius(...points[index(i)])<1.005&&radius(...points[index(i+1)])<1.005)continue;
      for(let j=0;j<6;j++){const k=(i-s)*7+j; a.push(k,k+1,k+7,k+1,k+8,k+7)}
   }
   if(a.length){let minX=Infinity,minZ=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity,maxZ=-Infinity;for(let i=0;i<v.length;i+=6){minX=Math.min(minX,v[i]);maxX=Math.max(maxX,v[i]);minY=Math.min(minY,v[i+1]);maxY=Math.max(maxY,v[i+1]);minZ=Math.min(minZ,v[i+2]);maxZ=Math.max(maxZ,v[i+2])}all.push({key:'ribbon:'+s,verts:new Float32Array(v),groups:{road:new Uint16Array(a)},bounds:[(minX+maxX)/2,(minY+maxY)/2,(minZ+maxZ)/2,(maxX-minX)/2+1,(maxY-minY)/2+1,(maxZ-minZ)/2+1]})}
 }return all}
 // Small bright route stakes on the lake: visible from a distance, physically
 // nonobstructive. They guide across the uncluttered three-kilometre ice leg.
 function markers(){const all=[];let v=[],idx=[],bounds=null;
  function flush(){if(!idx.length)return;all.push({key:'stake:'+all.length,verts:new Float32Array(v),groups:{marker:new Uint16Array(idx)},bounds:[(bounds[0]+bounds[3])/2,(bounds[1]+bounds[4])/2,(bounds[2]+bounds[5])/2,(bounds[3]-bounds[0])/2+1,(bounds[4]-bounds[1])/2+1,(bounds[5]-bounds[2])/2+1]});v=[];idx=[];bounds=null}
  function face(p,a,b,c,d,n){const base=v.length/6;for(const q of [a,b,c,d]){const x=p[0]+q[0],y=p[1]+q[1],z=p[2]+q[2];v.push(x,y,z,...n);if(!bounds)bounds=[x,y,z,x,y,z];else{bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y);bounds[2]=Math.min(bounds[2],z);bounds[3]=Math.max(bounds[3],x);bounds[4]=Math.max(bounds[4],y);bounds[5]=Math.max(bounds[5],z)}}idx.push(base,base+1,base+2,base,base+2,base+3)}
  for(let i=0;i<N;i+=10){if(surface(...points[i])!=='ice')continue;for(const side of [-1,1]){const p=offset(i,side*9.5,-.05),a=.16,h=1.85;face(p,[-a,0,a],[-a,0,-a],[-a,h,-a],[-a,h,a],[-1,0,0]);face(p,[a,0,-a],[a,0,a],[a,h,a],[a,h,-a],[1,0,0]);face(p,[-a,0,-a],[a,0,-a],[a,h,-a],[-a,h,-a],[0,0,-1]);face(p,[a,0,a],[-a,0,a],[-a,h,a],[a,h,a],[0,0,1]);}if(v.length>6*16*16)flush()}
  flush();return all
 }
 // Same heading-up handedness as Desert Raid. Physical +X is screen-left
 // when the vehicle points toward +Z in the actual chase camera.
 function navProject(x,z,yaw,xx,zz){const sin=Math.sin(yaw),cos=Math.cos(yaw),k=.30;return [190+(-(xx-x)*cos+(zz-z)*sin)*k,205-((xx-x)*sin+(zz-z)*cos)*k]}
 let nav=null,returnButton=null,navTime=0;
 function renderNav(x,z,yaw,rivals=[],watched=false){
   const play=api.active&&(!root.JoltLobby||['play','spectate'].includes(root.JoltLobby.screen?.()));
   if(!play){if(nav)nav.style.display='none';if(returnButton)returnButton.style.display='none';return}if(typeof document==='undefined')return;
   if(!nav){nav=document.createElement('canvas');nav.width=380;nav.height=288;nav.style='position:fixed;right:13px;top:151px;width:min(210px,31vw);height:auto;aspect-ratio:380/288;border-radius:10px;border:1px solid #aac3dd80;background:#152739e8;z-index:5;pointer-events:none';document.body.append(nav)}
   if(!returnButton){returnButton=document.createElement('button');returnButton.id='winter-manual-return';returnButton.type='button';returnButton.textContent='Вернуться на маршрут · R';returnButton.style='position:fixed;right:13px;top:315px;max-width:min(210px,31vw);z-index:7;border:1px solid #a2c2d98c;border-radius:8px;color:#e5f4ff;background:#172b3cde;padding:8px 11px;font:600 12px system-ui;cursor:pointer';returnButton.onclick=()=>{root.JoltRoute?.requestRestore?.();returnButton.blur();document.querySelector('#canvas')?.focus();};document.body.append(returnButton);}
   returnButton.style.display=watched?'none':'block';nav.style.display='block';const now=performance.now();if(now-navTime<100)return;navTime=now;const g=nav.getContext('2d');if(!g)return;
   g.clearRect(0,0,380,288);g.fillStyle='#192e44';g.fillRect(0,0,380,288);
   const project=(xx,zz)=>navProject(x,z,yaw,xx,zz);
   if(Math.hypot(x-lake.x,z-lake.z)<2700){g.fillStyle='#426b89';g.beginPath();for(let i=0;i<=64;i++){const a=i*Math.PI/32,p=project(lake.x+Math.cos(a)*lake.rx,lake.z+Math.sin(a)*lake.rz);if(i===0)g.moveTo(...p);else g.lineTo(...p)}g.closePath();g.fill()}
   const center=watched?nearestIndex(x,z):(root.JoltRace?.context()?.index??nearestIndex(x,z));g.strokeStyle='#92bed9';g.lineWidth=7;g.beginPath();for(let i=-110;i<150;i++){const p=project(...points[index(center+i)]);if(i===-110)g.moveTo(...p);else g.lineTo(...p)}g.stroke();g.strokeStyle='#e2f5ff';g.lineWidth=2;g.setLineDash([8,8]);g.stroke();g.setLineDash([]);
   const target=root.JoltRace?.checkpointTarget?.();if(target){const p=project(target.x,target.z);g.fillStyle='#ffca64';g.beginPath();g.arc(clamp(p[0],12,368),clamp(p[1],15,275),8,0,Math.PI*2);g.fill()}
   for(const e of rivals){const m=e.body;if(!m)continue;const p=project(m[12],m[14]);g.fillStyle='#ffd176';g.beginPath();g.arc(clamp(p[0],10,370),clamp(p[1],12,276),5,0,Math.PI*2);g.fill()}
   g.fillStyle='white';g.beginPath();g.moveTo(190,193);g.lineTo(181,215);g.lineTo(199,215);g.closePath();g.fill();g.font='600 22px system-ui';g.fillStyle='#c9e8ff';const progress=root.JoltRace?.progressInfo?.();g.fillText(progress?'КП '+progress.checkpoint+'/'+progress.total:'МОРОЗНАЯ ДОЛИНА',14,30);g.textAlign='right';g.fillText(surface(x,z)==='ice'?'ЛЁД':'СНЕГ',366,30);g.textAlign='left';
   const c=root.JoltRace?.context?.();if(c){const fraction=clamp(c.progress/(N*Math.max(1,c.laps||1)),0,1);g.fillStyle='#263e53';g.fillRect(14,266,352,8);g.fillStyle='#a5d9fa';g.fillRect(14,266,352*fraction,8);}
 }
 const friction={snow:.60,packed:.78,ice:.085};
 function grip(x,z){return surface(x,z)==='ice'?friction.ice:mix(friction.snow,friction.packed,roadPacking(x,z));}
 function attachFriction(jolt,vehicle){const cb=new jolt.VehicleConstraintCallbacksJS();cb.OnPreStepCallback=()=>{};cb.OnPostCollideCallback=()=>{};cb.OnPostStepCallback=()=>{};cb.GetCombinedFriction=(wheelIndex,direction,tire,bodyRef)=>{
   const body=typeof bodyRef==='number'?jolt.wrapPointer(bodyRef,jolt.Body):bodyRef;let f=body.GetFriction();
   if(body.GetShape().GetSubType()===jolt.EShapeSubType_HeightField){const p=vehicle.GetWheel(wheelIndex).GetContactPosition(),x=p.GetX(),z=p.GetZ();if(contains(x,z))f=grip(x,z)}
   return Math.sqrt(Math.max(0,tire*f))
 };cb.SetVehicleConstraint(vehicle);return cb}
 let shapeCache=null,decorCache=null;
 function decor(){return decorCache||(decorCache=root.JoltWinterDecor?.build(root.JoltWinter)||{species:[],instances:[],trunks:[]})}
 function addShape(jolt,bi,shape,fric){const p=new jolt.Vec3(0,0,0),q=new jolt.Quat(0,0,0,1),b=jolt.JoltNew.prototype.BodyCreationSettings__2(shape,p,q,jolt.EMotionType_Static,0);b.set_mFriction(fric);const id=bi.CreateAndAddBody(b,jolt.EActivation_DontActivate);jolt.destroy(b);jolt.destroy(p);jolt.destroy(q);return id}
 function* attachSteps(jolt,bodyPtr){
   const bi=jolt.wrapPointer(bodyPtr,jolt.BodyInterface);
   if(shapeCache){let i=0;for(const e of shapeCache){addShape(jolt,bi,e.shape,e.friction);if(++i%12===0)yield {stage:'Зимние коллизии · из памяти',done:i,total:shapeCache.length}}return}
   const cached=[];try{
     for(let i=0;i<tiles.length;i++){const t=tiles[i],shape=root.JoltDesertLOD.createHeightField(jolt,samples(t),8);cached.push({shape,friction:friction.snow});addShape(jolt,bi,shape,friction.snow);if(i%3===2)yield {stage:'Рельеф · физика снега и льда',done:i+1,total:tiles.length}}
     const trunks=decor().trunks;
     // Cache one collider per standard size, and a combined mesh per group.
     const bins=new Map();for(const t of trunks){const k=key(bin(t.x,X0),bin(t.z,Z0));if(!bins.has(k))bins.set(k,[]);bins.get(k).push(t)}
     let i=0;for(const ts of bins.values()){const vs=[],is=[];for(const t of ts){const a=vs.length,base=t.y-.25,top=t.y+t.height,R=t.radius;for(let k=0;k<8;k++){const a=k*Math.PI/4;vs.push([t.x+Math.cos(a)*R,base,t.z+Math.sin(a)*R],[t.x+Math.cos(a)*R*.68,top,t.z+Math.sin(a)*R*.68]);}for(let k=0;k<8;k++){const q=a+k*2,b=a+((k+1)%8)*2;is.push(q,q+1,b+1,q,b+1,b)}}if(!is.length)continue;
       const vl=new jolt.VertexList(),tl=new jolt.IndexedTriangleList();vl.reserve(vs.length);tl.reserve(is.length/3);for(const p of vs){const v=new jolt.Float3(...p);vl.push_back(v);jolt.destroy(v)}for(let j=0;j<is.length;j+=3){const tr=new jolt.IndexedTriangle(is[j],is[j+1],is[j+2],0);tl.push_back(tr);jolt.destroy(tr)}const settings=new jolt.MeshShapeSettings();settings.set_mTriangleVertices(vl);settings.set_mIndexedTriangles(tl);settings.Sanitize();const res=settings.Create();if(!res.IsValid())throw Error('Winter forest shape: '+res.GetError().c_str());const shape=res.Get();shape.AddRef();cached.push({shape,friction:.42});addShape(jolt,bi,shape,.42);jolt.destroy(settings);jolt.destroy(vl);jolt.destroy(tl);if(++i%4===0)yield {stage:'Лес · коллизии стволов',done:i,total:bins.size};
     }shapeCache=cached;
   }catch(e){for(const c of cached)try{c.shape.Release()}catch{}throw e}
 }
 function selected(x,z,previous,quality=0){
   // The closest 270m and all physical tiles are unchanged at every quality.
   // Far LOD and horizon range only: a slower GPU never simplifies nearby road.
   const band=quality>=2?[270,465,1080,3900]:quality===1?[270,555,1330,4150]:[270,650,1550,4300],result=[];
   for(const t of tiles){const d=Math.hypot(Math.max(t.x0-x,0,x-t.x1),Math.max(t.z0-z,0,z-t.z1));if(d>band[3])continue;let lod=d<band[0]?0:d<band[1]?1:d<band[2]?2:3;const old=previous?.get(t.key);if(old&&d<band[old.lod]+[50,80,150,300][old.lod]&&lod>old.lod)lod=old.lod;if(t.step===2&&d>(old?.lod===0?145:110))lod=Math.min(3,Math.max(1,d<band[1]?1:d<band[2]?3:3));result.push({tile:t,lod,d})}return result.sort((a,b)=>a.d-b.d)
 }
 const api={active:false,contains,height,surface,distance,jumps,roadPacking,roadVisual,routeDistance,nearestIndex,course,lake,radius,tiles,grid,geometry,samples,ribbons,markers,renderNav,navProject,decor,selected,attachSteps,attachFriction,friction,grip,spawn,extent:{x0:X0,x1:X1,z0:Z0,z1:Z1},analytic,points,heading,offset,start,length};root.JoltWinter=api;
})(typeof window!=='undefined'?window:globalThis);
