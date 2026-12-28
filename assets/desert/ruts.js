/* Sparse visual sand deformation. No whole-map mesh rebuild and no per-frame heap growth. */
(()=>{
 const CELL=24,MAX_CELLS=128,MAX_SEGMENTS=10000,MAX_DRAW=1000,STRIDE=7,TTL=180,NEAR=118;
 const cells=new Map(),wheels=new Map(),segments=[],clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 let count=0,time=0,nextBuild=0,lastX=Infinity,lastZ=Infinity,changed=false,sequence=0,visible=0;
 const key=(x,z)=>Math.floor(x/CELL)+':'+Math.floor(z/CELL);
 function cut(s){
   if(s.dead)return;s.dead=true;count--;const c=cells.get(s.key);if(c){c.live--;if(c.live===0)cells.delete(s.key)}
 }
 function eraseCell(k,c){for(const s of c.list)cut(s);cells.delete(k)}
 function add(a,b,phase,strength){
   const mx=(a[0]+b[0])*.5,mz=(a[2]+b[2])*.5,k=key(mx,mz),dx=b[0]-a[0],dz=b[2]-a[2],len=Math.hypot(dx,dz);if(len<.02)return;
   let c=cells.get(k);if(!c){c={list:[],stamps:new Map(),live:0,t:time,x:Math.floor(mx/CELL)*CELL+CELL*.5,z:Math.floor(mz/CELL)*CELL+CELL*.5};cells.set(k,c)}
   // Store height samples once. The middle of the rut sits at ground level and
   // the displaced sand forms low berms, giving actual geometry around the depression.
   const nx=-dz/len,nz=dx/len,width=.20+.035*strength,depth=.025+.035*strength;
   const stamp=Math.floor(mx/.44)+":"+Math.floor(mz/.44),prev=c.stamps.get(stamp);
   if(prev&&!prev.dead&&Math.hypot(prev.mx-mx,prev.mz-mz)<.25&&Math.abs(prev.nx*nx+prev.nz*nz)>.94){prev.depth=Math.max(prev.depth,depth);prev.t=time;c.t=time;changed=true;return}
   const ss={a,b,nx,nz,len,phase,width,depth,t:time,key:k,id:sequence++,mx,mz,dead:false};c.stamps.set(stamp,ss);
   c.list.push(ss);c.live++;c.t=time;segments.push(ss);count++;changed=true;
 }
 function contact(id,p,strength=0){
   if(!p||p[0]<1500||Math.abs(p[1]-window.JoltDesert.height(p[0],p[2]))>.36){wheels.delete(id);return}
   const previous=wheels.get(id);
   if(!previous){wheels.set(id,{p,phase:0});return}
   const a=previous.p,dx=p[0]-a[0],dz=p[2]-a[2],len=Math.hypot(dx,dz);
   if(len<.42)return;
   if(len>6){wheels.set(id,{p,phase:previous.phase});return}
   const n=Math.max(1,Math.ceil(len/.9));let start=a;
   for(let i=1;i<=n;i++){const f=i/n,b=[a[0]+(p[0]-a[0])*f,a[1]+(p[1]-a[1])*f,a[2]+(p[2]-a[2])*f];add(start,b,previous.phase+len*(i-1)/n,clamp(strength,0,1));start=b}
   wheels.set(id,{p,phase:previous.phase+len});
 }
 function resetWheel(id){wheels.delete(id)}
 function tick(dt,x,z){
   time+=Math.min(.10,dt);
   if(cells.size>MAX_CELLS||count>MAX_SEGMENTS||time>=nextBuild){
    for(const [k,c] of cells)if(time-c.t>TTL||Math.hypot(c.x-x,c.z-z)>430){eraseCell(k,c);changed=true}
    if(cells.size>MAX_CELLS){const all=[...cells.entries()].sort((a,b)=>a[1].t-b[1].t);for(let i=0;i<all.length-MAX_CELLS;i++)eraseCell(...all[i]);changed=true}
    while(count>MAX_SEGMENTS&&segments.length){const s=segments.shift();cut(s)}
    if(segments.length>MAX_SEGMENTS*1.35){for(let i=segments.length-1;i>=0;i--)if(segments[i].dead)segments.splice(i,1);for(const c of cells.values()){c.list=c.list.filter(s=>!s.dead);for(const [k,v] of c.stamps)if(v.dead)c.stamps.delete(k)}}
   }
   if(time<nextBuild)return false;
   if(!changed&&Math.hypot(x-lastX,z-lastZ)<6&&count===0)return false;
   nextBuild=time+.13;lastX=x;lastZ=z;changed=false;return true;
 }
 function mesh(out,x,z){
   // Spatial binning ensures only recent nearby ruts are sent to the GPU.
   const near=[];for(const c of cells.values())if(Math.hypot(c.x-x,c.z-z)<NEAR+CELL)for(const s of c.list)if(!s.dead&&time-s.t<TTL&&Math.hypot(s.mx-x,s.mz-z)<NEAR)near.push(s);
   if(near.length>MAX_DRAW)near.sort((a,b)=>Math.hypot(a.mx-x,a.mz-z)-Math.hypot(b.mx-x,b.mz-z));visible=Math.min(near.length,MAX_DRAW);
   const widths=[-1,0,1],sun=window.JoltDesertSun||[.78,.17,.59];
   let at=0;
   for(let i=0;i<visible;i++){
    const s=near[i],fade=clamp((TTL-(time-s.t))/28,0,1)*clamp((NEAR-Math.hypot(s.mx-x,s.mz-z))/20,0,1),side=sun[0]*s.nx+sun[2]*s.nz;
    const verts=[];
    // Drape a real continuous ribbon over the terrain. A midpoint sample and
    // small depth separation prevent long strips from cutting into curved sand.
    for(const f of [0,.5,1]){
     const P=[s.a[0]+(s.b[0]-s.a[0])*f,0,s.a[2]+(s.b[2]-s.a[2])*f],d=s.phase+s.len*f,row=[];
     for(let j=0;j<widths.length;j++){
      const ragged=.96+.025*Math.sin(d*9.7)+.015*Math.sin(d*21.3),xx=P[0]+s.nx*s.width*widths[j]*ragged,zz=P[2]+s.nz*s.width*widths[j]*ragged;
      row.push([xx,window.JoltDesert.height(xx,zz)+.045,zz,j/2,d,fade,side]);
     }verts.push(row)
    }
    for(let k=0;k<2;k++){const a=verts[k],b=verts[k+1];for(let j=0;j<2;j++)for(const p of [a[j],b[j],b[j+1],a[j],b[j+1],a[j+1]])for(const v of p)out[at++]=v;}

   }
   document.documentElement.dataset.joltRuts=JSON.stringify({cells:cells.size,stored:count,visible,vertices:at/STRIDE,maxSegments:MAX_SEGMENTS,maxVisible:MAX_DRAW,visualDepthCm:[2.5,6],mode:"shader bump",collider:'original',fadeSeconds:TTL});
   return at;
 }
 function leave(){wheels.clear()}
 function clear(){wheels.clear();cells.clear();segments.length=0;count=0;changed=true}
 window.JoltRuts={contact,resetWheel,tick,mesh,leave,clear,MAX_VERTICES:MAX_DRAW*24,STRIDE};
})();
