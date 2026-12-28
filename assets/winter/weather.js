/* Winter weather from local 3-D particles and world-anchored snow crystals.
 * Visual-only: no physics, network traffic, DOM interception or screen tint.
 * Camera matrices are the same ones used for the rendered scene. */
(function(root){
 'use strict';
 const clamp=(n,lo=0,hi=1)=>Math.max(lo,Math.min(hi,n)),mix=(a,b,t)=>a+(b-a)*t;
 const fract=x=>x-Math.floor(x);
 function hash(x,z,s=0){let a=(Math.imul(x|0,374761393)+Math.imul(z|0,668265263)+Math.imul(s|0,1274126177))|0;a=Math.imul(a^(a>>>13),1274126177);return ((a^(a>>>16))>>>0)/4294967296;}
 // Column-major LibGDX view-projection. q is view depth (positive in front of camera).
 function project(m,x,y,z,w,h,out){const q=m[3]*x+m[7]*y+m[11]*z+m[15];if(q<.24)return false;const ox=(m[0]*x+m[4]*y+m[8]*z+m[12])/q,oy=(m[1]*x+m[5]*y+m[9]*z+m[13])/q;
   if(Math.abs(ox)>1.12||Math.abs(oy)>1.12)return false;out[0]=(ox*.5+.5)*w;out[1]=(.5-oy*.5)*h;out[2]=q;return true;}
 // The two lamps illuminate separate, widening volumes; a flake away from the lamps
 // remains soft bluish white while illuminated grains become ivory and much brighter.
 const lampGeometry=()=>root.JoltVehicleSelect?.current?.()==='buggy'?{side:.18,y:-.16,z:1.98}:{side:.745,y:-.312,z:1.98};
 function lampAt(body,x,y,z,lamps=lampGeometry()){
   if(!body?.length)return 0;const dx=x-body[12],dy=y-body[13],dz=z-body[14];
   const f=dx*body[8]+dy*body[9]+dz*body[10]-lamps.z;if(f<.25||f>46)return 0;
   const r=dx*body[0]+dy*body[1]+dz*body[2],u=dx*body[4]+dy*body[5]+dz*body[6]-lamps.y,spread=.44+f*.23;
   const side=Math.min(Math.abs(r-lamps.side),Math.abs(r+lamps.side))/spread,vert=Math.abs(u+f*.075)/(.67+f*.09);
   return Math.exp(-1.6*side*side-1.6*vert*vert)*clamp(1-f/46)*Math.min(1,f*2.7);
 }
 function createField(){const flakes=[];let seed=3189413,prev=null,clock=0;
   const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296;
   // Two scales to keep enough nearby flakes while covering a large volume in depth.
   const layers=[{count:560,r:12,h:9,scale:1.0},{count:780,r:34,h:25,scale:1.10}];
   function reset(camera,terrain){flakes.length=0;for(const layer of layers)for(let k=0;k<layer.count;k++){
     const x=camera[0]+(rand()*2-1)*layer.r,z=camera[2]+(rand()*2-1)*layer.r,ground=terrain?.(x,z),lo=Math.max(camera[1]-layer.h,Number.isFinite(ground)?ground+.06:camera[1]-layer.h),hi=camera[1]+layer.h;
     flakes.push({layer,x,y:lo+rand()*Math.max(0,hi-lo),z,s:.016+rand()*.036,sink:.55+rand()*1.8,bias:(rand()-.5)*1.1,phase:rand()*Math.PI*2,freq:.45+rand()*1.3,px:NaN,py:NaN,blocked:lo>=hi,floor:ground,gx:x,gz:z});
   }prev=camera.slice();}
   function step(camera,dt,terrain,tier=0){if(!prev||Math.hypot(camera[0]-prev[0],camera[1]-prev[1],camera[2]-prev[2])>28)reset(camera,terrain);prev=camera.slice();dt=clamp(dt,0,.065);clock+=dt;
     const wind=.64+.34*Math.sin(clock*.27),active=[];for(let i=0;i<flakes.length;i++){const p=flakes[i];const {r,h}=p.layer;
       // Preserve the close snowfall. At low frame rates reduce only fill rate
       // and far particle count, without changing their physical wind speed.
       if(tier===1&&i>=240&&i%3===0||tier>=2&&(i>=240&&i%2===0||i<240&&i%5===0))continue;
       active.push(p);
       p.x+=(wind+p.bias+Math.sin(p.phase+clock*p.freq)*.8)*dt;p.z+=(.24+Math.cos(p.phase+clock*p.freq*.77)*.51)*dt;p.y-=(p.sink+.18*Math.sin(clock*p.freq*1.7+p.phase))*dt;
       let recycle=false;const wrap=(v,min,max)=>{if(v>=min&&v<max)return v;recycle=true;return min+((v-min)%(max-min)+(max-min))%(max-min)};
       p.x=wrap(p.x,camera[0]-r,camera[0]+r);p.z=wrap(p.z,camera[2]-r,camera[2]+r);p.y=wrap(p.y,camera[1]-h,camera[1]+h);
       if(recycle||Math.hypot(p.x-p.gx,p.z-p.gz)>1.65){p.floor=terrain?.(p.x,p.z);p.gx=p.x;p.gz=p.z;}const floor=p.floor;p.blocked=Number.isFinite(floor)&&floor+.06>=camera[1]+h;if(!p.blocked&&Number.isFinite(floor)&&p.y<floor+.06){p.y=camera[1]+h*(.82+.17*rand());recycle=true;}
       if(recycle)p.px=p.py=NaN;
     }return active;
   }
   return {step,reset,clear(){flakes.length=0;prev=null;},get count(){return flakes.length}};
 }
 let canvas,g,field=createField(),visible=false,lastReport=-1,frost=0,frostSprite=null,frostImage=null,frostFX=null,frostFXFailed=false,hits=[],hitClock=0,hitSeed=341285;
 function init(){if(canvas||!root.document?.body)return Boolean(canvas);canvas=document.createElement('canvas');canvas.id='winter-weather';canvas.setAttribute('aria-hidden','true');canvas.style.cssText='position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:2;display:none';document.body.append(canvas);g=canvas.getContext('2d',{alpha:true});return !!g;}
 function allowed(){const s=root.JoltLobby?.screen?.();return !root.document?.hidden&&(!s||s==='play'||s==='spectate');}
 function hide(){if(canvas)canvas.style.display='none';if(frostFX)frostFX.canvas.style.display='none';if(visible){visible=false;field.clear();hits=[];frost=0;hitClock=0;if(root.document)document.documentElement.dataset.joltWinterWeather='off';}}
 function sprite(warm){const c=document.createElement('canvas');c.width=c.height=64;const a=c.getContext('2d'),grad=a.createRadialGradient(32,32,1,32,32,31);grad.addColorStop(0,warm?'rgba(255,251,232,1)':'rgba(249,252,255,.97)');grad.addColorStop(.21,warm?'rgba(255,247,218,.95)':'rgba(245,250,255,.92)');grad.addColorStop(.48,warm?'rgba(255,240,206,.38)':'rgba(228,243,255,.38)');grad.addColorStop(1,'rgba(226,241,255,0)');a.fillStyle=grad;a.fillRect(0,0,64,64);return c;}
 // Fractal crystal texture, generated once. Edge coverage remains transparent
 // in the central driving view, with gradual opacity controlled by speed.
 function makeFrost(){
   const c=document.createElement('canvas');c.width=1920;c.height=1080;const ctx=c.getContext('2d');if(!ctx?.createLinearGradient||!ctx.beginPath)return c;
   const W=c.width,H=c.height;let seed=91764;const r=()=>((seed=(Math.imul(seed,1664525)+1013904223)|0)>>>0)/4294967296;
   for(const [x,y,ex,ey] of [[0,0,65,0],[W,0,W-65,0],[0,0,0,40],[0,H,0,H-40]]){
     const g=ctx.createLinearGradient(x,y,ex,ey);g.addColorStop(0,'rgba(215,237,251,.84)');g.addColorStop(.38,'rgba(188,220,239,.40)');g.addColorStop(1,'rgba(207,231,247,0)');ctx.fillStyle=g;
     if(x!==ex)ctx.fillRect(Math.min(x,ex),0,Math.abs(x-ex),H);else ctx.fillRect(0,Math.min(y,ey),W,Math.abs(y-ey));
   }
   function line(x,y,a,l,weight,depth){const ex=x+Math.cos(a)*l,ey=y+Math.sin(a)*l;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(ex,ey);ctx.strokeStyle='rgba(232,248,255,'+(.34+r()*.5)+')';ctx.lineWidth=weight;ctx.stroke();
     if(depth>0)for(let k=1;k<=3;k++){const t=k/4;for(let side of [-1,1])line(x+(ex-x)*t,y+(ey-y)*t,a+side*(.56+.32*r()),l*(.27+.11*r()),weight*.58,depth-1);}
   }
   for(let i=0;i<120;i++){const side=i%4,u=r(),x=side===0?0:side===1?W:u*W,y=side===2?0:side===3?H:u*H,angle=[0,Math.PI,Math.PI/2,-Math.PI/2][side]+(r()-.5)*.8;line(x,y,angle,9+r()*32,.30+r()*.65,1);}
   return c;
 }
 function createFrostShader(image){
   const c=document.createElement('canvas'),gl=c.getContext('webgl',{alpha:true,premultipliedAlpha:false,antialias:false,preserveDrawingBuffer:false});
   if(!gl?.createShader)return null;
   const compile=(type,source)=>{const s=gl.createShader(type);gl.shaderSource(s,source);gl.compileShader(s);if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));return s};
   const vs=compile(gl.VERTEX_SHADER,'attribute vec2 a;varying vec2 uv;void main(){uv=a*.5+.5;gl_Position=vec4(a,0.,1.);}');
   const fs=compile(gl.FRAGMENT_SHADER,`precision highp float;varying vec2 uv;uniform sampler2D u_frost;uniform float u_amount,u_time;
   float hash(vec2 p){return fract(sin(dot(mod(p,2048.),vec2(127.1,311.7)))*43758.5453);}
   float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.)),f.x),f.y);}
   void main(){
     vec2 q=(uv-.5)*vec2(2.12,2.18);
     float n=noise(q*7.+vec2(u_time*.027,-u_time*.012));
     float radius=length(q)+(n-.5)*.11;
     float growth=smoothstep(1.02-.27*u_amount,1.22-.19*u_amount,radius);
     float outer=1.-smoothstep(1.12,1.36,radius);
     float edge=min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));float feather=smoothstep(0.,.035,edge);
     vec4 ice=texture2D(u_frost,uv);float fine=noise(uv*vec2(196.,118.));
     vec3 cold=mix(vec3(.69,.82,.92),ice.rgb,.75);
     float haze=outer*growth*feather*(.04+.10*n)*u_amount;
     float veil=ice.a*growth*feather*(.18+.82*u_amount);
     float a=clamp(veil*.92+haze*(.8+.2*fine),0.,.85);
     gl_FragColor=vec4(cold,a);
   }`);
   const program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
   if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
   const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
   const tex=gl.createTexture();gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL,true);
   gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,image);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
   const a=gl.getAttribLocation(program,'a'),amount=gl.getUniformLocation(program,'u_amount'),time=gl.getUniformLocation(program,'u_time'),sampler=gl.getUniformLocation(program,'u_frost');
   c.id='winter-frost-shader';c.style.cssText='position:fixed;pointer-events:none;z-index:3;display:none';c.setAttribute('aria-hidden','true');document.body.append(c);
   let lastAmount=-1,lastTime=-1;
   return{canvas:c,render(w,h,value,t){
     const left=canvas.style.left,top=canvas.style.top;c.style.left=left;c.style.top=top;c.style.width=w+'px';c.style.height=h+'px';c.style.display='block';
     const dpr=Math.min(root.devicePixelRatio||1,Math.max(1,2048/Math.max(w,h))),W=Math.round(w*dpr),H=Math.round(h*dpr),resize=c.width!==W||c.height!==H;
     if(!resize&&Math.abs(value-lastAmount)<.004&&t-lastTime<.18)return;
     if(resize){c.width=W;c.height=H;}
     gl.viewport(0,0,W,H);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(program);gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,tex);
     gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.enableVertexAttribArray(a);gl.vertexAttribPointer(a,2,gl.FLOAT,false,0,0);gl.uniform1i(sampler,0);gl.uniform1f(amount,value);gl.uniform1f(time,t);gl.drawArrays(gl.TRIANGLE_STRIP,0,4);lastAmount=value;lastTime=t;
   }};
 }
 function renderLens(speed,dt,w,h,sprite){
   if(!frostSprite&&!frostImage){
     if(typeof root.Image==='function'){frostImage=new root.Image();const hash=root.JoltAssetManifest?.['assets/winter/frost-glass.png']?.[0]?.slice(0,16)||'99';frostImage.onload=()=>{frostSprite=frostImage};frostImage.onerror=()=>{frostSprite=makeFrost()};frostImage.src='assets/winter/frost-glass.png?h='+hash;}
     else frostSprite=makeFrost();
   }
   const target=clamp((speed-35)/100),rate=target>frost?.65:.48;frost+=(target-frost)*(1-Math.exp(-dt*rate));
   if(frost>.004&&frostSprite){
     if(!frostFX&&!frostFXFailed&&frostImage===frostSprite){try{frostFX=createFrostShader(frostSprite);if(!frostFX)frostFXFailed=true;}catch(e){frostFXFailed=true;console.warn('Winter lens shader fallback',e);}}
     if(frostFX)frostFX.render(w,h,frost,(root.performance?.now?.()||0)/1000);
     else{g.imageSmoothingEnabled=true;g.imageSmoothingQuality="high";g.globalAlpha=frost*.86;g.drawImage(frostSprite,0,0,w,h);}
   }else if(frostFX)frostFX.canvas.style.display='none';
   const rand=()=>((hitSeed=(Math.imul(hitSeed,1664525)+1013904223)|0)>>>0)/4294967296;
   hitClock+=dt*(.8+speed*.025);if(hitClock>1&&hits.length<16){hitClock%=1;const tall=rand()>.5,u=rand(),margin=.05+rand()*.16;
     hits.push({x:tall?(u<.5?margin:1-margin):rand(),y:tall?rand():(u<.5?margin:1-margin),size:11+rand()*19,life:1.2+rand()*2.2,max:3.4});}
   for(let i=hits.length-1;i>=0;i--){const a=hits[i];a.life-=dt*(1.15-frost*.45);if(a.life<=0){hits.splice(i,1);continue;}g.globalAlpha=Math.min(.75,a.life*.28);const size=a.size*(.7+frost*.5);g.drawImage(sprite,a.x*w-size/2,a.y*h-size/2,size,size);}
   g.globalAlpha=1;
 }
 let coldSprite,litSprite;
 const temp=[0,0,0],temp2=[0,0,0];
 function carMask(m,b,w,h,mode){if(!b?.length||mode===3)return null;let x0=1e9,y0=1e9,x1=-1e9,y1=-1e9,q=0,n=0;
   for(const a of [-1.22,1.22])for(const u of [-.50,1.08])for(const f of [-1.85,1.85]){const x=b[12]+b[0]*a+b[4]*u+b[8]*f,y=b[13]+b[1]*a+b[5]*u+b[9]*f,z=b[14]+b[2]*a+b[6]*u+b[10]*f;if(!project(m,x,y,z,w,h,temp))continue;x0=Math.min(x0,temp[0]);y0=Math.min(y0,temp[1]);x1=Math.max(x1,temp[0]);y1=Math.max(y1,temp[1]);q+=temp[2];n++;}
   return n===8?{x0:x0+8,x1:x1-8,y0:y0+10,y1:y1-8,q:q/n+1.6}:null;
 }
 function obstructed(mask,p){return mask&&p[2]>mask.q&&p[0]>=mask.x0&&p[0]<=mask.x1&&p[1]>=mask.y0&&p[1]<=mask.y1;}
 // Snow micro-crystal positions are world-locked and jittered deterministically on a
 // grid. A *view-dependent* glint appears on a sparse subset on moving lights; never
 // a star field stuck in screen coordinates. Ice is darker and relatively smoother.
 function renderGlints(m,b,camera,w,h,terrain,surface,mask,lamps,tier=0){if(!b?.length||!terrain||!surface)return 0;
   const px=b[12],pz=b[14],fx=b[8],fz=b[10],len=Math.hypot(fx,fz);if(len<.2||Math.hypot(px-camera[0],pz-camera[2])>55)return 0;
   const dx=fx/len,dz=fz/len,step=tier===2?1.26:tier===1?1.03:.86,range=33;
   const endX=px+dx*range,endZ=pz+dz*range,minX=Math.floor((Math.min(px,endX)-9)/step),maxX=Math.ceil((Math.max(px,endX)+9)/step),minZ=Math.floor((Math.min(pz,endZ)-9)/step),maxZ=Math.ceil((Math.max(pz,endZ)+9)/step);
   let count=0;
   for(let iz=minZ;iz<=maxZ;iz++)for(let ix=minX;ix<=maxX;ix++){
     const s=hash(ix,iz,9);if(s<.30)continue;const x=(ix+.12+.76*hash(ix,iz,1))*step,z=(iz+.12+.76*hash(ix,iz,2))*step;
     const along=(x-px)*dx+(z-pz)*dz,lateral=(z-pz)*dx-(x-px)*dz;if(along<2.1||along>range||Math.abs(lateral)>.65+along*.235)continue;
     const kind=surface(x,z);if(kind!=='snow'&&kind!=='ice')continue;if(kind==='ice'&&s<.81)continue;
     const y=terrain(x,z)+.035;if(!Number.isFinite(y))continue;const light=lampAt(b,x,y,z,lamps);if(light<.07||!project(m,x,y,z,w,h,temp2)||obstructed(mask,temp2))continue;
     // Infer the light-view bisector then sample a randomly oriented micro-facet.
     const vx=camera[0]-x,vy=camera[1]-y,vz=camera[2]-z,vl=Math.hypot(vx,vy,vz)||1,lx=px+dx*lamps.z-x,ly=b[13]+lamps.y-y,lz=pz+dz*lamps.z-z,ll=Math.hypot(lx,ly,lz)||1;
     const hx=vx/vl+lx/ll,hy=vy/vl+ly/ll,hz=vz/vl+lz/ll,hl=Math.hypot(hx,hy,hz)||1;
     const phi=hash(ix,iz,5)*Math.PI*2,tilt=.20+.68*hash(ix,iz,6),normalY=Math.sqrt(1-tilt*tilt),dot=(Math.cos(phi)*tilt*hx+normalY*hy+Math.sin(phi)*tilt*hz)/hl;
     const sh=clamp((dot-.73)/.27)**2.1;if(sh*.7*light<.038)continue;
     // Eliminate obvious floating sparkles behind ridges, where neither eye nor headlamp can see them.
     if(terrain(mix(camera[0],x,.55),mix(camera[2],z,.55))>mix(camera[1],y,.55)+.12)continue;
     const size=clamp((.55+sh*.8)*18/temp2[2],.55,2.1);g.globalAlpha=clamp(light*sh*.85,.025,.75);g.fillStyle=kind==='ice'?'#d8f6ff':'#fff7dd';g.fillRect(temp2[0]-size*.5,temp2[1]-size*.32,size,size*.64);count++;
   }return count;
 }
 function render(state){const {active,matrix:m,camera,body,mode}=state||{};if(!active||!camera?.every(Number.isFinite)||!m?.length||!allowed()){hide();return;}
   if(!init()||!g)return;
   if(!coldSprite){coldSprite=sprite(false);litSprite=sprite(true)}
   const source=document.getElementById('canvas'),box=source?.getBoundingClientRect();const w=box?.width||root.innerWidth,h=box?.height||root.innerHeight;if(!w||!h)return;
   const tier=root.JoltWinterQuality?.level?.()||0,dpr=Math.min(tier===2?1.0:tier===1?1.25:1.6,root.devicePixelRatio||1);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);}
   canvas.style.inset='auto';canvas.style.left=(box?.left||0)+'px';canvas.style.top=(box?.top||0)+'px';canvas.style.width=w+'px';canvas.style.height=h+'px';canvas.style.display='block';visible=true;g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
   const terrain=state.terrain||root.JoltWinter?.height,surface=state.surface||root.JoltWinter?.surface,dt=state.dt||0,mask=carMask(m,body,w,h,mode);
   // Current game lights are normally always on. Honor an explicit per-frame
   // flag (and the current lamp telemetry) so future toggles are respected.
   let headlights=state.headlights!==false;if(state.headlights===undefined){try{headlights=JSON.parse(document.documentElement.dataset.joltLights||'{}').headlights!==false}catch{}}
   const lamps=lampGeometry(),crystals=headlights?renderGlints(m,body,camera,w,h,terrain,surface,mask,lamps,tier):0;let draw=0,lit=0;const flakes=field.step(camera,dt,terrain,tier);
   // Project depth, use different opacity/size at each distance and integrate the
   // camera motion into very short exposure streaks, not an exaggerated rain shader.
   for(const p of flakes){if(p.blocked||!project(m,p.x,p.y,p.z,w,h,temp)||obstructed(mask,temp)){p.px=p.py=NaN;continue;}
     const x=temp[0],y=temp[1],depth=temp[2];if(depth>58)continue;
     const beam=headlights?lampAt(body,p.x,p.y,p.z,lamps):0,scale=clamp(p.s*h/depth*p.layer.scale,1.05,8.5),size=scale*(1+.35*beam);
     const fog=clamp(1-depth/85),nearFade=clamp(depth/.9),opacity=(.60+.36*beam)*fog*nearFade*(.74+.26*Math.cos(p.phase));
     g.globalAlpha=opacity;const spr=beam>.14?litSprite:coldSprite;
     const motion=Number.isFinite(p.px)?Math.hypot(x-p.px,y-p.py):0;
     if(motion>1.5&&motion<70&&dt>.001){const stretch=Math.min(11,motion*.34),angle=Math.atan2(y-p.py,x-p.px);g.save();g.translate(x,y);g.rotate(angle);g.drawImage(spr,-size*.5-stretch,-size*.5,size+stretch,size);g.restore();}
     else g.drawImage(spr,x-size/2,y-size/2,size,size);
     if(beam>.15)lit++;p.px=x;p.py=y;draw++;
   }
   g.globalAlpha=1;
   // The original instrument panel lives on the scene canvas, not in HTML; leave
   // its text readable, as well as minimap and bottom speed/navigation strip.
   g.clearRect(0,0,Math.min(w,340),Math.min(h,192));g.clearRect(Math.max(0,w-224),0,224,112);g.clearRect(0,Math.max(0,h-82),w,82);
   // Frost is applied after HUD weather cut-outs. Its transparent irregular
   // edge cannot be chopped into rectangular strips at screen boundaries.
   renderLens(Math.max(0,Number(state.speed)||0),clamp(dt,0,.065),w,h,coldSprite);
   const now=root.performance?.now?.()??Date.now();if(now-lastReport>240){lastReport=now;document.documentElement.dataset.joltWinterWeather=JSON.stringify({active:true,particles:flakes.length,drawn:draw,lit,crystals,quality:tier,frost:+frost.toFixed(3),lensFlakes:hits.length,lensShader:!!frostFX});}
 }
 if(root.document){document.addEventListener('visibilitychange',()=>{if(document.hidden)hide()});if(typeof root.MutationObserver==='function'){const observer=new root.MutationObserver(()=>{if(!allowed())hide()});observer.observe(document.documentElement,{attributes:true,attributeFilter:['data-jolt-lobby']});}}
 root.JoltWinterWeather={render,hide,project,lampAt,createField};
})(typeof window==='undefined'?globalThis:window);
