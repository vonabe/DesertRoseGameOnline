/* True directional depth-map shadow pass for close geometry in the desert.
   Shadow meshes are welded from the actual car/rock meshes, not ellipses.
   Static terrain and rock triangles are cached; only near objects are rendered. */
(()=>{
 const NEAR_RANGE=48,FAR_RANGE=225,unit=7,farUnit=6; let SIZE=2048;let bakedTexture=null,bakedImage=null,bakedReady=false;const bakedUnit=5,headUnit=4;let winterNear=null,winterFar=null,winterTreeBins=null,createShadowMap=null;let headMap=null,headState=null,headTerrain=null,headTerrainCenter=[Infinity,Infinity],headRockBins=[],headVegBins=new Map();
 let gl=null,fbo=null,color=null,depth=null,program=null,vao=null,vaoExt=null,loc=null,buffers={},rockBins=[],terrain=null,lastTerrain=[Infinity,Infinity],state=null,failed=false,ready=false,frame=0,lastX=Infinity,lastZ=Infinity,nearMap=null,farMap=null,farState=null;
 const identity=new Float32Array([1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]);
 const norm=a=>{const l=Math.hypot(...a)||1;return a.map(v=>v/l)};
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 function shader(kind,src){const s=gl.createShader(kind);gl.shaderSource(s,src);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s}
 function make(v,idx,dynamic=false){
   const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(v),dynamic?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);
   const ib=gl.createBuffer();gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,ib);gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(idx),gl.STATIC_DRAW);
   return{b,ib,count:idx.length}
 }
 function init(){
   if(ready||failed)return ready;
   try{
    const c=document.getElementById('canvas');gl=c.getContext('webgl2')||c.getContext('webgl')||c.getContext('experimental-webgl');if(!gl)throw Error('WebGL unavailable');
    if(gl.getParameter(gl.MAX_TEXTURE_IMAGE_UNITS)<=unit)throw Error('No spare texture unit for shadow map');
    // Keep an isolated vertex-array object, avoiding interference with LibGDX meshes.
    if(gl.createVertexArray)vao=gl.createVertexArray();else{vaoExt=gl.getExtension('OES_vertex_array_object');if(!vaoExt)throw Error('Vertex array extension unavailable');vao=vaoExt.createVertexArrayOES()}
    const prev={fb:gl.getParameter(gl.FRAMEBUFFER_BINDING),tex:gl.getParameter(gl.TEXTURE_BINDING_2D),rb:gl.getParameter(gl.RENDERBUFFER_BINDING),ab:gl.getParameter(gl.ARRAY_BUFFER_BINDING),eb:gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING),va:gl.createVertexArray?gl.getParameter(gl.VERTEX_ARRAY_BINDING):gl.getParameter(vaoExt.VERTEX_ARRAY_BINDING_OES)};
    const bindVA=v=>gl.bindVertexArray?gl.bindVertexArray(v):vaoExt.bindVertexArrayOES(v);
    bindVA(vao);
    const vs=shader(gl.VERTEX_SHADER,'attribute vec3 a;attribute vec2 texcoord;varying vec2 vUV;uniform mat4 model;uniform vec3 center,right,up,sun;uniform float spot;varying float vDepth;void main(){vUV=texcoord;vec3 p=(model*vec4(a,1.)).xyz-center;float z=dot(p,sun);vDepth=z/70.;if(spot>.5)gl_Position=vec4(dot(p,right),dot(p,up),1.008603*z-.602581,z);else gl_Position=vec4(dot(p,right),dot(p,up),-z,1.); }');
    const fs=shader(gl.FRAGMENT_SHADER,'precision highp float;varying vec2 vUV;varying float vDepth;uniform sampler2D maskTex;uniform float masked,spot;vec4 pack(float v){vec4 c=fract(v*vec4(1.,255.,65025.,16581375.));return c-c.yzww*vec4(1./255.,1./255.,1./255.,0.);}void main(){if(masked>.5&&texture2D(maskTex,vUV).a<.45)discard;gl_FragColor=pack(spot>.5?clamp(vDepth,0.,.99999):gl_FragCoord.z); }');
    program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.bindAttribLocation(program,0,'a');gl.bindAttribLocation(program,1,'texcoord');gl.linkProgram(program);if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
    gl.deleteShader(vs);gl.deleteShader(fs);loc=Object.fromEntries(['model','center','right','up','sun','masked','maskTex','spot'].map(k=>[k,gl.getUniformLocation(program,k)]));
    function createMap(size){const color=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,color);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,size,size,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.NEAREST);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      const depth=gl.createRenderbuffer();gl.bindRenderbuffer(gl.RENDERBUFFER,depth);gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,size,size);
      const fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,color,0);gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
      if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Shadow framebuffer incomplete');
      return {color,depth,fbo,size};}
    const max=Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE),gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));SIZE=max>=4096?4096:max>=3072?3072:Math.min(2048,max);
    createShadowMap=createMap;
    bakedImage=new Image();bakedImage.src='assets/desert/baked-shadows.png?v=60';
    for(const [k,m] of Object.entries(window.JoltShadowMeshes))buffers[k]=make(m.v,m.i);
    const bins=new Map();
    for(const t of window.JoltDesertData.rocks){const x=(t[0][0]+t[1][0]+t[2][0])/3,z=(t[0][2]+t[1][2]+t[2][2])/3,k=Math.floor(x/65)+":"+Math.floor(z/65);let b=bins.get(k);if(!b)bins.set(k,b={x:Math.floor(x/65)*65+32.5,z:Math.floor(z/65)*65+32.5,v:[],i:[]});for(const p of t){b.i.push(b.v.length/3);b.v.push(...p)}}
    for(const b of bins.values())headRockBins.push({x:b.x,z:b.z,gpu:make(b.v,b.i)});
    const vegetation=window.JoltVegetationShadowData||[];for(const [i,spec] of vegetation.entries()){buffers["vegetation"+i]=spec.map(part=>{const b=make(part.v,part.i);if(part.mask){b.uv=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b.uv);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(part.uv),gl.STATIC_DRAW);b.image=new Image();b.image.src="assets/vegetation/"+part.mask+"?v=49";}return b});}
    for(const e of window.JoltDesertVegetation?.instances||[]){const k=Math.floor(e[1]/50)+":"+Math.floor(e[3]/50);let a=headVegBins.get(k);if(!a)headVegBins.set(k,a={x:Math.floor(e[1]/50)*50+25,z:Math.floor(e[3]/50)*50+25,items:[]});a.items.push(e);}
    const N=57,indices=[];for(let j=0;j<N-1;j++)for(let i=0;i<N-1;i++){const a=j*N+i,b=a+1,c=a+N,e=c+1;indices.push(a,c,e,a,e,b)}headTerrain=make(new Float32Array(N*N*3),indices,true);

    bindVA(prev.va);gl.bindBuffer(gl.ARRAY_BUFFER,prev.ab);if(!prev.va)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,prev.eb);gl.bindTexture(gl.TEXTURE_2D,prev.tex);gl.bindRenderbuffer(gl.RENDERBUFFER,prev.rb);gl.bindFramebuffer(gl.FRAMEBUFFER,prev.fb);
    ready=true;document.documentElement.dataset.joltShadowMap=JSON.stringify({ready:true,mapSize:SIZE,method:'directional depth map'});return true;
   }catch(e){failed=true;console.error('Shadow map setup',e);document.documentElement.dataset.joltShadowMap=JSON.stringify({ready:false,error:String(e)});return false}
 }
 function uploadImage(img){const lim=gl.getParameter(gl.MAX_TEXTURE_SIZE);if(img.width>lim||img.height>lim){const c=document.createElement("canvas"),ratio=Math.min(lim/img.width,lim/img.height);c.width=Math.floor(img.width*ratio);c.height=Math.floor(img.height*ratio);c.getContext("2d").drawImage(img,0,0,c.width,c.height);img=c;}const tex=gl.createTexture(),flip=gl.getParameter(gl.UNPACK_FLIP_Y_WEBGL);gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,false);gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,flip);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);return tex}
 function draw(b,m){if(!b)return;let mask=false;if(b.image){if(!b.image.complete||!b.image.naturalWidth)return;if(!b.tex)b.tex=uploadImage(b.image);mask=true;gl.activeTexture(gl.TEXTURE0+4);gl.bindTexture(gl.TEXTURE_2D,b.tex);gl.uniform1i(loc.maskTex,4);gl.bindBuffer(gl.ARRAY_BUFFER,b.uv);gl.vertexAttribPointer(1,2,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(1);}else gl.disableVertexAttribArray(1);
 gl.uniform1f(loc.masked,mask?1:0);gl.uniformMatrix4fv(loc.model,false,m||identity);gl.bindBuffer(gl.ARRAY_BUFFER,b.b);gl.vertexAttribPointer(0,3,gl.FLOAT,false,0,0);gl.enableVertexAttribArray(0);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,b.ib);gl.drawElements(gl.TRIANGLES,b.count,gl.UNSIGNED_SHORT,0)}
 function rockTransform(x,y,z,scale,yaw,scaleXYZ){const [sx,sy,sz]=scaleXYZ||[scale,scale,scale],c=Math.cos(yaw),s=Math.sin(yaw);return new Float32Array([c*sx,0,-s*sx,0,0,sy,0,0,s*sz,0,c*sz,0,x,y,z,1])}
 function projection(x,y,z,sun,map,range,depth){const direction=norm(sun),r=norm(cross(direction,[0,1,0])),u=norm(cross(r,direction));
   const center=[x,y,z],dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),cell=2*range/map.size;
   for(const axis of [r,u]){const k=Math.round(dot(center,axis)/cell)*cell-dot(center,axis);for(let i=0;i<3;i++)center[i]+=axis[i]*k;}
   return{center,right:r.map(v=>v/range),up:u.map(v=>v/range),light:direction.map(v=>v/depth),size:map.size,range};
 }
 function winterTrees(){
   if(winterTreeBins)return winterTreeBins;winterTreeBins=new Map();
   for(const [i,spec] of (window.JoltWinterShadowData||[]).entries())buffers["winter"+i]=spec.map(part=>{const b=make(part.v,part.i);if(part.mask){b.uv=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b.uv);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(part.uv),gl.STATIC_DRAW);b.image=new Image();b.image.src="assets/winter/decor-needles.png";}return b});
   for(const e of window.JoltWinter.decor().instances){if(e[0]>=3)continue;const key=Math.floor(e[1]/64)+":"+Math.floor(e[3]/64);let a=winterTreeBins.get(key);if(!a)winterTreeBins.set(key,a={x:Math.floor(e[1]/64)*64+32,z:Math.floor(e[3]/64)*64+32,items:[]});a.items.push(e);}
   return winterTreeBins;
 }
 function ensureMaps(winter){
   if(winter?winterNear:nearMap)return;
   const old={fb:gl.getParameter(gl.FRAMEBUFFER_BINDING),tex:gl.getParameter(gl.TEXTURE_BINDING_2D),rb:gl.getParameter(gl.RENDERBUFFER_BINDING)};
   try{if(winter){winterNear=createShadowMap(Math.min(2048,SIZE));winterFar=createShadowMap(Math.min(1024,SIZE));}else{nearMap=createShadowMap(SIZE);farMap=createShadowMap(Math.min(3072,SIZE));headMap=createShadowMap(Math.min(2048,SIZE));}}
   finally{gl.bindTexture(gl.TEXTURE_2D,old.tex);gl.bindRenderbuffer(gl.RENDERBUFFER,old.rb);gl.bindFramebuffer(gl.FRAMEBUFFER,old.fb);}
 }
 function render(x,y,z,sun,cars,winter=false){
   if(!init())return false;
   try{ensureMaps(winter)}catch(e){console.error("Shadow map allocation",e);return false;}if(state&&state.winter!==winter)farState=null;
   const selectedNear=winter?winterNear:nearMap,selectedFar=winter?winterFar:farMap;
   const near=projection(x,y,z,sun,selectedNear,winter?35:NEAR_RANGE,190);
   const old={fb:gl.getParameter(gl.FRAMEBUFFER_BINDING),vp:gl.getParameter(gl.VIEWPORT),pr:gl.getParameter(gl.CURRENT_PROGRAM),ab:gl.getParameter(gl.ARRAY_BUFFER_BINDING),eb:gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING),va:gl.createVertexArray?gl.getParameter(gl.VERTEX_ARRAY_BINDING):gl.getParameter(vaoExt.VERTEX_ARRAY_BINDING_OES),dep:gl.isEnabled(gl.DEPTH_TEST),blend:gl.isEnabled(gl.BLEND),cull:gl.isEnabled(gl.CULL_FACE),scissor:gl.isEnabled(gl.SCISSOR_TEST),dm:gl.getParameter(gl.DEPTH_WRITEMASK),df:gl.getParameter(gl.DEPTH_FUNC),clear:gl.getParameter(gl.COLOR_CLEAR_VALUE),mask:gl.getParameter(gl.COLOR_WRITEMASK)};
   const bindVA=v=>gl.bindVertexArray?gl.bindVertexArray(v):vaoExt.bindVertexArrayOES(v),flag=(k,on)=>on?gl.enable(k):gl.disable(k);
   let carCount=0,rockCount=0;
   function pass(map,proj,includeCars){bindVA(vao);gl.bindFramebuffer(gl.FRAMEBUFFER,map.fbo);gl.viewport(0,0,map.size,map.size);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);gl.depthMask(true);gl.depthFunc(gl.LESS);gl.colorMask(true,true,true,true);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);
    gl.uniform1f(loc.spot,0);gl.uniform3fv(loc.center,proj.center);gl.uniform3fv(loc.right,proj.right);gl.uniform3fv(loc.up,proj.up);gl.uniform3fv(loc.sun,proj.light);
    let count=0;
    {rockCount=0;for(const c of cars){const m=c.body;if(Math.hypot(m[12]-x,m[14]-z)>(map===selectedNear?125:400))continue;const prefix=window.JoltVehicleSelect.current()==='buggy'?'buggy-':'';draw(buffers[prefix+'body'],m);for(let i=0;i<4;i++)if(c.wheels[i]){let mat=c.wheels[i];if(prefix&&c!==cars[0]){mat=new Float32Array(mat);const s=window.JoltVehicleSelect.scale(i);for(let j=0;j<12;j++)mat[j]*=s;}draw(buffers[prefix+['fl','fr','rl','rr'][i]],mat);}carCount++;}}
    if(winter){const limit=map===selectedNear?60:145,list=[];
      for(const b of winterTrees().values())if(Math.hypot(b.x-x,b.z-z)<limit+50)for(const e of b.items){const d=Math.hypot(e[1]-x,e[3]-z);if(d<limit)list.push({e,d});}
      list.sort((a,b)=>a.d-b.d);const quality=window.JoltWinterQuality?.level?.()||0,budget=map===selectedNear?[42,28,16][quality]:[72,50,30][quality];
      for(const {e} of list.slice(0,budget)){const [sp,vx,vy,vz,scale,yaw]=e,mat=rockTransform(vx,vy,vz,scale,yaw);for(const mesh of buffers["winter"+sp]||[])draw(mesh,mat);count++;}
      rockCount+=count;
    }
    return count;
   }
   function headPass(){
    const m=cars[0]?.body;if(!m)return null;
    const f=norm([m[8],m[9],m[10]]),r=norm(cross([0,1,0],f)),u=norm(cross(f,r)),dir=norm(f.map((v,i)=>v-u[i]*.075)),right=norm(cross([0,1,0],dir)).map(v=>v/.48),up=norm(cross(dir,norm(right))).map(v=>v/.48);
    const buggy=window.JoltVehicleSelect.current()==="buggy",side=buggy?.18:.745,h=buggy?-.16:-.312,mid=[m[12]+f[0]*1.98+u[0]*h,m[13]+f[1]*1.98+u[1]*h,m[14]+f[2]*1.98+u[2]*h];
    const origins=[mid.map((v,i)=>v+r[i]*side),mid.map((v,i)=>v-r[i]*side)],size=headMap.size/2;
    const tx=m[12]+f[0]*30,tz=m[14]+f[2]*30,N=57;
    bindVA(vao);
    if(Math.hypot(tx-headTerrainCenter[0],tz-headTerrainCenter[1])>3){const g=new Float32Array(N*N*3);let n=0;
      for(let j=0;j<N;j++)for(let i=0;i<N;i++){const xx=tx+(i-N/2)*1.9,zz=tz+(j-N/2)*1.9;g[n++]=xx;g[n++]=window.JoltDesert.height(xx,zz)-.08;g[n++]=zz;}
      gl.bindBuffer(gl.ARRAY_BUFFER,headTerrain.b);gl.bufferData(gl.ARRAY_BUFFER,g,gl.DYNAMIC_DRAW);headTerrainCenter=[tx,tz];}

    gl.bindFramebuffer(gl.FRAMEBUFFER,headMap.fbo);gl.viewport(0,0,headMap.size,headMap.size);gl.enable(gl.DEPTH_TEST);gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.disable(gl.SCISSOR_TEST);gl.depthMask(true);gl.depthFunc(gl.LESS);gl.colorMask(true,true,true,true);gl.clearColor(1,1,1,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.useProgram(program);gl.uniform1f(loc.spot,1);gl.uniform3fv(loc.right,right);gl.uniform3fv(loc.up,up);gl.uniform3fv(loc.sun,dir);
    let blockers=0;
    for(let i=0;i<2;i++){
      gl.viewport(i*size,0,size,size);gl.uniform3fv(loc.center,origins[i]);draw(headTerrain);
      for(const b of headRockBins)if(Math.hypot(b.x-tx,b.z-tz)<105){draw(b.gpu);blockers++;}
      for(const [rx,rz,s,yaw,baseY,scaleXYZ] of window.JoltDesertFaceData?.instances||[])if(Math.hypot(rx-tx,rz-tz)<90){draw(buffers.rockface,rockTransform(rx,baseY,rz,s,yaw,scaleXYZ));blockers++;}
      for(const bin of headVegBins.values())if(Math.hypot(bin.x-tx,bin.z-tz)<95)for(const [sp,vx,vy,vz,scale,yaw] of bin.items){if(sp===3||Math.hypot(vx-tx,vz-tz)>(sp===2?37:67))continue;for(const part of buffers["vegetation"+sp]||[])draw(part,rockTransform(vx,vy,vz,scale,yaw));blockers++;}
      for(const c of cars.slice(1)){if(Math.hypot(c.body[12]-tx,c.body[14]-tz)>85)continue;draw(buffers[(buggy?"buggy-":"")+"body"],c.body);blockers++;}
    }gl.uniform1f(loc.spot,0);
    return {origins,right,up,dir,size,blockers};
   }
   try{
    if(!winter&&!bakedReady&&bakedImage?.complete&&bakedImage.naturalWidth){gl.activeTexture(gl.TEXTURE0+bakedUnit);bakedTexture=uploadImage(bakedImage);bakedReady=true;document.documentElement.dataset.joltBakedShadow="ready";}
    if(!farState||performance.now()-(farState.time||0)>80||Math.hypot(x-lastX,z-lastZ)>8){farState=projection(x,y,z,sun,selectedFar,winter?125:FAR_RANGE,520);farState.time=performance.now();farState.rockCasters=pass(selectedFar,farState,true);lastX=x;lastZ=z;}
    carCount=0;pass(selectedNear,near,true);headState=winter?null:headPass();state={...near,unit,far:farState,farUnit,bakedUnit,bakedReady:!winter&&bakedReady,head:headState,headUnit,winter};if(++frame%5===1)document.documentElement.dataset.joltShadowMap=JSON.stringify({ready:true,mapSize:selectedNear.size,method:winter?'winter car and tree depth map':'dynamic vehicles + fixed baked world',cars:carCount,rockCasters:rockCount,range:NEAR_RANGE,farRange:FAR_RANGE,farSize:selectedFar.size,farCasters:farState.rockCasters,bakedReady,headlights:headState?{size:headState.size,blockers:headState.blockers}:null});
   }catch(e){console.error('Shadow render',e);failed=true;state=null;return false}
   finally{gl.bindFramebuffer(gl.FRAMEBUFFER,old.fb);gl.viewport(...old.vp);gl.useProgram(old.pr);bindVA(old.va);gl.bindBuffer(gl.ARRAY_BUFFER,old.ab);if(!old.va)gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,old.eb);gl.activeTexture(gl.TEXTURE0);flag(gl.DEPTH_TEST,old.dep);flag(gl.BLEND,old.blend);flag(gl.CULL_FACE,old.cull);flag(gl.SCISSOR_TEST,old.scissor);gl.depthMask(old.dm);gl.depthFunc(old.df);gl.clearColor(...old.clear);gl.colorMask(...old.mask)}
   return true
 }
 function bind(){if(!state||failed)return null;gl.activeTexture(gl.TEXTURE0+unit);gl.bindTexture(gl.TEXTURE_2D,(state.winter?winterNear:nearMap).color);gl.activeTexture(gl.TEXTURE0+farUnit);gl.bindTexture(gl.TEXTURE_2D,(state.winter?winterFar:farMap).color);if(state.bakedReady){gl.activeTexture(gl.TEXTURE0+bakedUnit);gl.bindTexture(gl.TEXTURE_2D,bakedTexture);}if(state.head){gl.activeTexture(gl.TEXTURE0+headUnit);gl.bindTexture(gl.TEXTURE_2D,headMap.color);}gl.activeTexture(gl.TEXTURE0);return state}
 function off(){state=null;farState=null}
 window.JoltShadowMap={render,bind,off};
})();
