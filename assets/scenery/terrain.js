/* Shared terrain height interpolation and static native Jolt triangle collision. */
(() => {
 const d=window.JoltTerrainData,{nx,nz,x0,z0,step,points,heights}=d,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function height(x,z){
   if(window.JoltWinter?.contains(x,z))return window.JoltWinter.height(x,z);
   if(x>1500&&window.JoltDesert)return window.JoltDesert.height(x,z);
   if(x>300)return 0;
   const fx=clamp((x-x0)/step,0,nx-1.00001),fz=clamp((z-z0)/step,0,nz-1.00001),i=Math.floor(fx),j=Math.floor(fz),u=fx-i,v=fz-j;
   const a=heights[j*nx+i],b=heights[j*nx+i+1],c=heights[(j+1)*nx+i],e=heights[(j+1)*nx+i+1];
   return v>=u?a+v*(c-a)+u*(e-c):a+u*(b-a)+v*(e-b);
 }
 const n=points.length;
 function heading(i){const a=points[(i+n-1)%n],b=points[(i+1)%n],x=b[0]-a[0],z=b[1]-a[1],l=Math.hypot(x,z)||1;return[x/l,z/l];}
 function curb(d){const a=Math.abs(d);return a<6.28||a>6.98?0:.055*Math.pow(Math.sin(Math.PI*(a-6.28)/.70),2)}
 function offset(i,side,dy=0){i=(i+n)%n;const pt=points[i],t=heading(i),x=pt[0]-t[1]*side,z=pt[1]+t[0]*side;return[x,height(x,z)+dy,z];}
 const roadWidth=[-8.0,-7.50,-6.98,-6.78,-6.63,-6.48,...Array.from({length:13},(_,i)=>-6.28+12.56*i/12),6.48,6.63,6.78,6.98,7.50,8.0];
 function sampleOffset(i,d,f,dy=0){const a=offset(i,d),b=offset(i+1,d),x=a[0]+(b[0]-a[0])*f,z=a[2]+(b[2]-a[2])*f;return[x,height(x,z)+dy,z]}
 function roadBase(side){return .135*clamp((8-Math.abs(side))/1.02,0,1)}
 // Matching physical and visual fence envelopes. A closed ribbon on both sides
 // keeps the same safe shoulder clearance through every inside/outside bend.
 const fence={near:8.36,far:8.84,center:8.60,bottom:-.5,top:2.32};
 function barrier(){
   const verts=[],indices=[];
   for(const side of [-1,1]){
     const base=verts.length;
     for(let i=0;i<n;i++)for(const [d,y] of [[fence.near,fence.bottom],[fence.near,fence.top],[fence.far,fence.bottom],[fence.far,fence.top]])verts.push(offset(i,side*d,y));
     for(let i=0;i<n;i++){
       const a=base+i*4,b=base+((i+1)%n)*4;
       const t=heading(i),inward=[side*t[1],0,-side*t[0]];
       function face(ix,iy,ox,oy,normal){
         const q=[a+ix,b+iy,b+oy,a+ox],u=verts[q[1]].map((v,k)=>v-verts[q[0]][k]),v=verts[q[2]].map((v,k)=>v-verts[q[0]][k]);
         const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
         if(cross.reduce((sum,v,k)=>sum+v*normal[k],0)>0)indices.push(q[0],q[1],q[2],q[0],q[2],q[3]);
         else indices.push(q[0],q[2],q[1],q[0],q[3],q[2]);
       }
       face(0,0,1,1,inward);face(2,2,3,3,inward.map(v=>-v));face(1,1,3,3,[0,1,0]);face(0,0,2,2,[0,-1,0]);
     }
   }
   return{verts,indices};
 }
 // The see-through mesh uses slim rails/wires rather than a solid, alpha-blended
 // sheet. This avoids transparency sorting problems and preserves views of the hills.
 // Return bounded pieces, suitable for culling a long fence at render time.
 function fenceVisual(){
   const chunks=[],up=[0,1,0];
   for(const side of [-1,1])for(let start=0;start<n;start+=30){
     const end=Math.min(start+30,n),groups={metal:[],wire:[],post:[],reflector:[]};
     let minX=Infinity,maxX=-Infinity,minZ=Infinity,maxZ=-Infinity;
     function quad(group,a,b,c,d,norm){
       const u=b.map((v,k)=>v-a[k]),v=c.map((v,k)=>v-a[k]),cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
       if(cross.reduce((sum,v,k)=>sum+v*norm[k],0)<0)[b,d]=[d,b];
       groups[group].push([a,b,c,d,norm]);
       for(const p of [a,b,c,d]){minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0]);minZ=Math.min(minZ,p[2]);maxZ=Math.max(maxZ,p[2]);}
     }
     for(let i=start;i<end;i++){
       const h=heading(i),normal=[side*h[1],0,-side*h[0]],other=normal.map(v=>-v);
       const p=(f,d,y)=>sampleOffset(i,side*d,f,y);
       const beam=(low,high,near,far,group,f0=0,f1=1)=>{
         const a=p(f0,near,low),b=p(f1,near,low),c=p(f1,near,high),d=p(f0,near,high),e=p(f0,far,low),f=p(f1,far,low),g=p(f1,far,high),k=p(f0,far,high);
         quad(group,a,b,c,d,normal);quad(group,e,k,g,f,other);quad(group,d,c,g,k,up);
       };
       // Brushed lower safety rail and slim top edge; the intervening wires
       // intentionally leave most of the view unobstructed.
       beam(.36,.62,8.45,8.70,'metal');beam(2.24,2.32,8.51,8.67,'metal');
       for(const y of [.80,1.08,1.36,1.64,1.92]){
         const a=p(0,8.57,y-.014),b=p(1,8.57,y-.014),c=p(1,8.57,y+.014),d=p(0,8.57,y+.014);
         quad('wire',a,b,c,d,normal);quad('wire',d,c,b,a,other);
       }
       for(const fraction of [.2,.4,.6,.8]){
         const f0=fraction-.0035,f1=fraction+.0035;
         const a=p(f0,8.57,.62),b=p(f1,8.57,.62),c=p(f1,8.57,2.24),d=p(f0,8.57,2.24);
         quad('wire',a,b,c,d,normal);quad('wire',d,c,b,a,other);
       }
       // Square post, aligned to terrain and common rail endpoints.
       const next=(i+1)%n,length3=Math.hypot(points[next][0]-points[i][0],points[next][1]-points[i][1]);
       const width=Math.min(.08,.12/Math.max(.6,length3));
       beam(-.14,2.35,8.46,8.73,'post',0,width);
       const a=p(0,8.46,-.14),b=p(0,8.73,-.14),c=p(0,8.73,2.35),d=p(0,8.46,2.35);
       const back=[-h[0],0,-h[1]];quad('post',a,b,c,d,back);
       // Small warm-white retroreflectors on posts break the monotone steel at a distance.
       if(i%3===0){
         const a=p(.005,8.442,.50),b=p(width*.80,8.442,.50),c=p(width*.80,8.442,.57),d=p(.005,8.442,.57);
         quad('reflector',a,b,c,d,normal);
       }
     }
     chunks.push({groups,x:(minX+maxX)/2,z:(minZ+maxZ)/2,radius:Math.hypot(maxX-minX,maxZ-minZ)/2});
   }
   return chunks;
 }
 const random=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v)};
 // The exact same transform data feeds visible tree meshes and physical trunks.
 // Clear the asphalt, fence, yard and nearby specimens before accepting a tree.
 let treeCache=null;
 function trackTrees(){
   if(treeCache)return treeCache;
   const trees=[];
   function tree(i,side,seed,dist){
     const [x,y,z]=offset(i,side*dist,0);
     if(x<x0+2||x>x0+(nx-1)*step-2||z<z0+2||z>z0+(nz-1)*step-2||Math.abs(x)<116&&Math.abs(z)<146||distance(x,z)<13.5||trees.some(t=>Math.hypot(t.x-x,t.z-z)<4.5))return;
     const style=random(seed),type=style<.54?'pine':style<.85?'olive':'acacia',scale=.78+random(seed+1)*.82;
     const sy=scale*(.9+.16*random(seed+2)),yaw=random(seed+9)*360;
     const [trunkRadius,trunkHeight]=type==='pine'?[.30,5.25]:type==='olive'?[.47,2.30]:[.33,2.05];
     trees.push({x,y:y-.14,z,type,scale,sy,yaw,radius:trunkRadius*scale,height:trunkHeight*sy});
   }
   for(let i=0;i<n;i+=5)for(const side of [-1,1]){
     const seed=i*7+side*25;
     tree(i,side,seed,16+random(seed)*15);
     if(i%10===0)tree(i,side,seed+47,35+random(seed+3)*22);
     if(i%20===0)tree(i+2,side,seed+133,25+random(seed+5)*25);
   }
   return treeCache=trees;
 }
 function treeCollision(){
   const verts=[],indices=[];
   for(const t of trackTrees()){
     const start=verts.length,sides=10,bottom=t.y-.3,top=t.y+t.height;
     for(let i=0;i<sides;i++){const a=i*2*Math.PI/sides,x=Math.cos(a),z=Math.sin(a);verts.push([t.x+x*t.radius,bottom,t.z+z*t.radius],[t.x+x*t.radius*.68,top,t.z+z*t.radius*.68]);}
     const lo=verts.length;verts.push([t.x,bottom,t.z]);const hi=verts.length;verts.push([t.x,top,t.z]);
     for(let i=0;i<sides;i++){
       const a=start+2*i,b=start+2*((i+1)%sides);
       indices.push(a,a+1,b+1,a,b+1,b,lo,a,b,hi,b+1,a+1);
     }
   }
   return{verts,indices};
 }
 function nearestIndex(x,z){
   let index=d.start,best=Infinity;
   for(let i=0;i<n;i++){const p=points[i],q=(x-p[0])**2+(z-p[1])**2;if(q<best){index=i;best=q;}}
   return index;
 }
 const cache={track:null,desert:null};
 function addShape(jolt,bodyInterface,shape,friction){
   const pos=new jolt.Vec3(0,0,0),rot=new jolt.Quat(0,0,0,1);
   const bc=jolt.JoltNew.prototype.BodyCreationSettings__2(shape,pos,rot,jolt.EMotionType_Static,0);bc.set_mFriction(friction);
   bodyInterface.CreateAndAddBody(bc,jolt.EActivation_DontActivate);
   jolt.destroy(bc);jolt.destroy(pos);jolt.destroy(rot);
 }
 function nativeMesh(jolt,bodyInterface,verts,indices,friction,keep=null){
   const vl=new jolt.VertexList(),tl=new jolt.IndexedTriangleList();
   vl.reserve(verts.length);tl.reserve(indices.length/3);
   for(const p of verts){const v=new jolt.Float3(p[0],p[1],p[2]);vl.push_back(v);jolt.destroy(v)}
   for(let i=0;i<indices.length;i+=3){const t=new jolt.IndexedTriangle(indices[i],indices[i+1],indices[i+2],0);tl.push_back(t);jolt.destroy(t)}
   const settings=new jolt.MeshShapeSettings();settings.set_mTriangleVertices(vl);settings.set_mIndexedTriangles(tl);settings.Sanitize();const result=settings.Create();
   if(!result.IsValid())throw Error("Terrain mesh failed: "+result.GetError().c_str()+" vertices="+vl.size()+" tris="+tl.size());
   const shape=result.Get();if(keep){shape.AddRef();keep.push({shape,friction});}
   addShape(jolt,bodyInterface,shape,friction);
   jolt.destroy(settings);jolt.destroy(vl);jolt.destroy(tl);
 }
 function attach(jolt,bodyPtr){
   try{
    const bi=jolt.wrapPointer(bodyPtr,jolt.BodyInterface),verts=[],tri=[];
    if(cache.track){for(const e of cache.track)addShape(jolt,bi,e.shape,e.friction);document.documentElement.dataset.joltTrackShapeCache="hit";return true;}
    const track=[];
    for(let z=0;z<nz;z++)for(let x=0;x<nx;x++)verts.push([x0+x*step,heights[z*nx+x],z0+z*step]);
    for(let z=0;z<nz-1;z++)for(let x=0;x<nx-1;x++){const a=z*nx+x,b=a+1,c=a+nx,e=c+1;tri.push(a,c,e,a,e,b)}
    nativeMesh(jolt,bi,verts,tri,.40,track);
    const rv=[],ri=[],w=roadWidth.length;
    for(let i=0;i<n;i++)for(const side of roadWidth)rv.push(offset(i,side,roadBase(side)+curb(side)));
    for(let i=0;i<n;i++)for(let j=0;j<w-1;j++){
      const a=i*w+j,b=i*w+j+1,c=((i+1)%n)*w+j,e=c+1;
      // The order of side offsets is left-to-right relative to forward; orient normals upwards.
      const ab=rv[b],ac=rv[c],aa=rv[a];
      const up=(ab[2]-aa[2])*(ac[0]-aa[0])-(ab[0]-aa[0])*(ac[2]-aa[2]);
      if(up>0)ri.push(a,b,c,b,e,c);else ri.push(a,c,b,b,c,e);
    }
    nativeMesh(jolt,bi,rv,ri,1.0,track);const wall=barrier();nativeMesh(jolt,bi,wall.verts,wall.indices,.06,track);const forest=treeCollision();nativeMesh(jolt,bi,forest.verts,forest.indices,.42,track);cache.track=track;document.documentElement.dataset.joltTrackShapeCache="built";document.documentElement.dataset.joltTerrain=JSON.stringify({height:true,road:true,length:d.length,grassFriction:.4,asphaltFriction:1,weldedBarrier:true,barrierSides:2,barrierTriangles:wall.indices.length/3,treeColliders:trackTrees().length});
    return true;
   }catch(e){console.error('Terrain collision:',e);return false;}
 }
 function distance(x,z){let best=1e12;for(let i=0;i<n;i++){const a=points[i],b=points[(i+1)%n],dx=b[0]-a[0],dz=b[1]-a[1],t=clamp(((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz),0,1),v=(x-a[0]-dx*t)**2+(z-a[1]-dz*t)**2;if(v<best)best=v}return Math.sqrt(best)}
 function* attachDesertCached(jolt,bodyPtr){
  const bi=jolt.wrapPointer(bodyPtr,jolt.BodyInterface),start=performance.now();
  if(cache.desert){
    for(let i=0;i<cache.desert.length;i++){const e=cache.desert[i];addShape(jolt,bi,e.shape,e.friction);if(i%8===7)yield {stage:"Готовые коллизии из памяти",done:i+1,total:cache.desert.length};}
    document.documentElement.dataset.joltDesertShapeCache=JSON.stringify({hit:true,shapes:cache.desert.length,ms:Math.round(performance.now()-start)});
  }else{
    const list=[];try{yield* window.JoltDesert.attachSteps(jolt,bodyPtr,(j,b,v,i,f)=>nativeMesh(j,b,v,i,f,list),(j,b,s,f)=>{
      const shape=window.JoltDesertLOD.createHeightField(j,s);try{addShape(j,b,shape,f);list.push({shape,friction:f});}catch(e){shape.Release();throw e;}
    });cache.desert=list;document.documentElement.dataset.joltDesertShapeCache=JSON.stringify({hit:false,shapes:list.length,ms:Math.round(performance.now()-start)});}
    catch(e){for(const item of list)try{item.shape.Release()}catch{}throw e;}
  }
 }
 window.JoltTerrain={attachDesertSteps:attachDesertCached,attachDesert(jolt,bodyPtr){for(const _ of attachDesertCached(jolt,bodyPtr)){}},height,heading,offset,sampleOffset,curb,roadBase,distance,points,length:d.length,start:d.start,attach,barrier,fence,fenceVisual,trackTrees,treeCollision,nearestIndex};
})();
