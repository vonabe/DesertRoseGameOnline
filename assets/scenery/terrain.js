/* Shared terrain height interpolation and static native Jolt triangle collision. */
(() => {
 const d=window.JoltTerrainData,{nx,nz,x0,z0,step,points,heights}=d,clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function height(x,z){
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
 // One welded closed barrier ribbon. Adjacent segments share the same vertex indices,
 // so the collision mesh has no overlapping box ends or inward-facing steps.
 function barrier(){
   const verts=[],indices=[];
   for(let i=0;i<n;i++)for(const [d,y] of [[8.36,-.50],[8.36,3.30],[8.84,-.50],[8.84,3.30]])verts.push(offset(i,d,y));
   for(let i=0;i<n;i++){
     const a=i*4,b=((i+1)%n)*4;
     const t=heading(i),inward=[t[1],0,-t[0]];
     function face(ix,iy,ox,oy,normal){
       const q=[a+ix,b+iy,b+oy,a+ox],u=verts[q[1]].map((v,k)=>v-verts[q[0]][k]),v=verts[q[2]].map((v,k)=>v-verts[q[0]][k]);
       const cross=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
       if(cross.reduce((sum,v,k)=>sum+v*normal[k],0)>0)indices.push(q[0],q[1],q[2],q[0],q[2],q[3]);
       else indices.push(q[0],q[2],q[1],q[0],q[3],q[2]);
     }
     face(0,0,1,1,inward);face(2,2,3,3,inward.map(v=>-v));face(1,1,3,3,[0,1,0]);face(0,0,2,2,[0,-1,0]);
   }
   return{verts,indices};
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
    nativeMesh(jolt,bi,rv,ri,1.0,track);const wall=barrier();nativeMesh(jolt,bi,wall.verts,wall.indices,.06,track);cache.track=track;document.documentElement.dataset.joltTrackShapeCache="built";document.documentElement.dataset.joltTerrain=JSON.stringify({height:true,road:true,length:d.length,grassFriction:.4,asphaltFriction:1,weldedBarrier:true,barrierTriangles:wall.indices.length/3});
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
 window.JoltTerrain={attachDesertSteps:attachDesertCached,attachDesert(jolt,bodyPtr){for(const _ of attachDesertCached(jolt,bodyPtr)){}},height,heading,offset,sampleOffset,curb,roadBase,distance,points,length:d.length,start:d.start,attach,barrier};
})();
