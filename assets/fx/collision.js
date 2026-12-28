/* Collision FX sourced from Jolt's actual contact callback, not wall proximity. */
(() => {
 'use strict';
 const particles=[],queue=[],limit=150;
 let lastHit=-100,lastScrape=-100,impacts=0,scrapes=0,callbacks=0,carContacts=0,attached=false,shake=0,shakeTime=0;
 const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
 function attach(jolt,systemPtr,carPtr,buggy=false){
   try{
    const system=jolt.wrapPointer(systemPtr,jolt.PhysicsSystem),car=jolt.wrapPointer(carPtr,jolt.Body),carId=car.GetID().GetIndexAndSequenceNumber();
    const listener=new jolt.ContactListenerJS();const handle={system,listener,jolt,velocity:null,contacts:0,bellyContacts:0,maxNormal:0};
    listener.OnContactValidate=()=>jolt.ValidateResult_AcceptAllContactsForThisBodyPair;
    function contact(a,b,m,added,io){
     try{
      callbacks++;
      const body1=typeof a==='number'?jolt.wrapPointer(a,jolt.Body):a,body2=typeof b==='number'?jolt.wrapPointer(b,jolt.Body):b;
      const is1=body1.GetID().GetIndexAndSequenceNumber()===carId,is2=body2.GetID().GetIndexAndSequenceNumber()===carId;if(!is1&&!is2)return;carContacts++;
      const manifold=typeof m==='number'?jolt.wrapPointer(m,jolt.ContactManifold):m;
      const n=manifold.get_mWorldSpaceNormal(),nx=n.GetX()*(is1?-1:1),ny=n.GetY()*(is1?-1:1),nz=n.GetZ()*(is1?-1:1);
      handle.contacts++;if(ny>.35)handle.bellyContacts++;
      if(io&&((buggy&&ny>.35)||Math.abs(ny)<.50)&&(is1?body2.IsStatic():body1.IsStatic())){
        const cs=typeof io==='number'?jolt.wrapPointer(io,jolt.ContactSettings):io;cs.set_mCombinedFriction(buggy&&ny>.35?.13:.10);cs.set_mCombinedRestitution(buggy?.015:.03);
      }

      const v1=body1.GetLinearVelocity(),v1x=v1.GetX(),v1y=v1.GetY(),v1z=v1.GetZ();
      const v2=body2.GetLinearVelocity(),v2x=v2.GetX(),v2y=v2.GetY(),v2z=v2.GetZ(),pre=handle.velocity;
      const vx=is1&&pre?pre[0]-v2x:is2&&pre?v1x-pre[0]:v1x-v2x,vy=is1&&pre?pre[1]-v2y:is2&&pre?v1y-pre[1]:v1y-v2y,vz=is1&&pre?pre[2]-v2z:is2&&pre?v1z-pre[2]:v1z-v2z;
      const normal=Math.abs(vx*nx+vy*ny+vz*nz),tangent=Math.sqrt(Math.max(0,vx*vx+vy*vy+vz*vz-normal*normal));
      handle.maxNormal=Math.max(handle.maxNormal,normal);if(!manifold.get_mRelativeContactPointsOn1().size())return;
      const point=is1?manifold.GetWorldSpaceContactPointOn1(0):manifold.GetWorldSpaceContactPointOn2(0),x=point.GetX(),y=point.GetY(),z=point.GetZ(),now=performance.now();
      if(added&&normal>.3)handle.lastContact={x:+x.toFixed(2),y:+y.toFixed(2),z:+z.toFixed(2),normal:+normal.toFixed(2),underbody:ny>.35};
      if((added&&normal>1.5||Math.abs(ny)<.65&&normal>5.5)&&now-lastHit>220){lastHit=now;queue.push({type:'hit',x,y,z,nx,ny,nz,dx:is1?vx:-vx,dz:is1?vz:-vz,strength:clamp(normal/18,.18,1)});impacts++;if(Math.abs(ny)<.75)window.JoltHaptics?.collision(normal);}
      if(Math.abs(ny)<.65&&tangent>1.8&&now-lastScrape>65){lastScrape=now;queue.push({type:'scrape',x,y,z,nx,ny,nz,dx:is1?vx:-vx,dz:is1?vz:-vz,strength:clamp(tangent/30,.18,1)});scrapes++}
      if(queue.length>24)queue.splice(0,queue.length-24);
     }catch(e){if(!window._joltContactWarn){window._joltContactWarn=true;console.warn('Contact FX:',e)}}
    }
    listener.OnContactAdded=(a,b,m,io)=>contact(a,b,m,true,io);
    listener.OnContactPersisted=(a,b,m,io)=>contact(a,b,m,false,io);
    listener.OnContactRemoved=()=>{};
    system.SetContactListener(listener);attached=true;
    document.documentElement.dataset.joltCollision='attached';
    return handle;
   }catch(e){console.warn('Contact listener:',e);return null}
 }
 function detach(h){if(!h)return;try{h.system.SetContactListener(null);h.jolt.destroy(h.listener)}catch(e){}}
 function render(g,project,dt){
   while(queue.length){const e=queue.shift(),count=e.type==='hit'?Math.round(11+e.strength*25):Math.round(3+e.strength*10);
     window.JoltAudio?.collision?.(e);if(e.type==='hit')shake=Math.min(1,shake+e.strength*.85);
     for(let i=0;i<count&&particles.length<limit;i++){
       const speed=4+Math.random()*9+e.strength*7,age=.18+Math.random()*.38;
       particles.push({x:e.x,y:e.y,z:e.z,vx:e.nx*speed*.6+e.dx*.12+(Math.random()-.5)*8,vy:1+Math.random()*5+Math.max(0,e.ny)*2,vz:e.nz*speed*.6+e.dz*.12+(Math.random()-.5)*8,life:age,max:age});
     }
   }
   for(let i=particles.length-1;i>=0;i--){const p=particles[i];p.life-=dt;if(p.life<=0){particles.splice(i,1);continue;}
     const a=project(p.x-p.vx*.028,p.y-p.vy*.028,p.z-p.vz*.028);p.vy-=9.81*dt;p.x+=p.vx*dt;p.y+=p.vy*dt;p.z+=p.vz*dt;
     if(p.y<.06){p.y=.06;p.vy=Math.abs(p.vy)*.22;p.vx*=.8;p.vz*=.8}
     const b=project(p.x,p.y,p.z);if(!a||!b)continue;const t=p.life/p.max;
     const gr=g.createLinearGradient(a[0],a[1],b[0],b[1]);gr.addColorStop(0,'rgba(255,87,9,0)');gr.addColorStop(.55,'rgba(255,144,44,'+(.82*t)+')');gr.addColorStop(1,'rgba(255,239,181,'+t+')');
     g.strokeStyle=gr;g.lineWidth=.9+1.6*t;g.lineCap='round';g.beginPath();g.moveTo(...a);g.lineTo(...b);g.stroke();
   }
   document.documentElement.dataset.joltCollision=JSON.stringify({attached,callbacks,carContacts,impacts,scrapes,sparks:particles.length});
 }
 window.JoltCollision={attach,detach,render,camera(dt){shakeTime+=dt;shake*=Math.exp(-dt*7);return [Math.sin(shakeTime*57)*shake*.19,Math.cos(shakeTime*43)*shake*.12]},velocity(h,x,y,z){if(h)h.velocity=[x,y,z]}};
})();
