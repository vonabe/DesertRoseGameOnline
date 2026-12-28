/* Network car replicas are native Jolt collision bodies, not render-only ghosts.
 * Each machine owns its own dynamic racer. Remote chassis are kinematic: the
 * solver applies contacts only to locally owned dynamic bodies; never sends a
 * duplicate impulse packet or integrates an authoritative remote body locally. */
(() => {
  'use strict';
  let context=null;
  let labels=null,lastReport=0;
  const tagById=new Map();
  const length3=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const ownPose=entry=>entry?.pose?.[0];
  const valid=a=>a&&a.length===7&&Array.from(a).every(Number.isFinite)&&Math.hypot(a[3],a[4],a[5],a[6])>.5;
  const safeName=name=>String(name??'').trim().slice(0,24);
  function release(ctx,id){
    const r=ctx.replicas.get(id);
    if(!r)return;
    ctx.replicas.delete(id);
    try{ctx.bi.RemoveBody(r.body.GetID());ctx.bi.DestroyBody(r.body.GetID());}catch(e){console.warn('Remote car removal:',e);}
  }
  function clearLabels(){
    for(const label of tagById.values())label.remove();
    tagById.clear();
  }
  function reset(){
    const ctx=context;context=null;
    if(ctx){
      for(const id of [...ctx.replicas.keys()])release(ctx,id);
      for(const x of [ctx.pos,ctx.rot,ctx.zero])try{ctx.jolt.destroy(x);}catch{}
    }
    clearLabels();
    if(typeof document!=='undefined'&&document.documentElement)document.documentElement.dataset.joltRemoteCars='{"proxies":0}';
  }
  function ensure(jolt,biPtr,bodyPtr){
    if(context&&(context.biPtr!==biPtr||context.bodyPtr!==bodyPtr))reset();
    if(!context)context={jolt,biPtr,bodyPtr,bi:jolt.wrapPointer(biPtr,jolt.BodyInterface),player:jolt.wrapPointer(bodyPtr,jolt.Body),pos:new jolt.Vec3(0,0,0),rot:new jolt.Quat(0,0,0,1),zero:new jolt.Vec3(0,0,0),replicas:new Map()};
    return context;
  }
  function target(ctx,a){
    ctx.pos.Set(a[0],a[1],a[2]);
    const q=Math.hypot(a[3],a[4],a[5],a[6])||1;
    ctx.rot.Set(a[3]/q,a[4]/q,a[5]/q,a[6]/q);
  }
  function create(ctx,id,a){
    const {jolt,bi,player,pos,rot}=ctx;
    target(ctx,a);
    const bcs=jolt.JoltNew.prototype.BodyCreationSettings__2(player.GetShape(),pos,rot,jolt.EMotionType_Kinematic,1);
    let body;
    try{
      bcs.set_mFriction(.35);
      bcs.set_mRestitution?.(.025);
      bcs.set_mCollideKinematicVsNonDynamic?.(false);
      bcs.set_mAllowSleeping?.(false);
      bcs.set_mMaxLinearVelocity?.(150);
      if(jolt.EMotionQuality_LinearCast!==undefined)bcs.set_mMotionQuality?.(jolt.EMotionQuality_LinearCast);
      body=bi.CreateBody(bcs);
      if(!body||!body.ptr)throw Error('No native collision body returned');
      bi.AddBody(body.GetID(),jolt.EActivation_Activate);
    }finally{jolt.destroy(bcs);}
    const r={body,pose:Array.from(a),stale:false};
    ctx.replicas.set(id,r);
    return r;
  }
  function lerpLocation(from,to,maxDistance){
    const delta=length3(from,to),t=delta>maxDistance?maxDistance/delta:1;
    // Translation is bounded even when several solver ticks execute in one
    // rendered frame, to avoid treating a network correction as a huge impulse.
    const out=from.slice();
    for(let i=0;i<3;i++)out[i]+=t*(to[i]-out[i]);
    // Shortest-path quaternion interpolation: a network correction must not
    // spin the collision solid around a local vehicle.
    let dot=0;for(let i=3;i<7;i++)dot+=from[i]*to[i];
    const sign=dot<0?-1:1,angle=Math.acos(Math.min(1,Math.abs(dot)))*2,rotationBlend=angle>.10?.10/angle:1;
    for(let i=3;i<7;i++)out[i]=from[i]*(1-rotationBlend)+sign*to[i]*rotationBlend;
    const q=Math.hypot(...out.slice(3))||1;for(let i=3;i<7;i++)out[i]/=q;
    return out;
  }
  function step(jolt,biPtr,bodyPtr,dt){
    const lobby=window.JoltLobby;
    if(!lobby?.online?.()||lobby.waiting?.()){
      if(context)reset();
      return;
    }
    const list=lobby.remotePoses?.()||[];
    if(!list.length&&!context)return;
    const ctx=ensure(jolt,biPtr,bodyPtr),seen=new Set();
    for(const e of list){
      const id=String(e.id??''),a=ownPose(e);
      if(!id||seen.has(id)||!valid(a))continue;
      seen.add(id);
      try{
        let r=ctx.replicas.get(id);
        if(!r){r=create(ctx,id,a);r.stale=!!e.stale;continue;}
        const bodyPosition=r.body.GetPosition();
        const curr=[bodyPosition.GetX(),bodyPosition.GetY(),bodyPosition.GetZ(),...r.pose.slice(3)];
        // Large route resets/teleports are corrections, not physical movement.
        // Place directly with zero velocities rather than sweeping kilometres.
        if(length3(curr,a)>22){
          target(ctx,a);
          ctx.bi.SetPositionAndRotation(r.body.GetID(),ctx.pos,ctx.rot,jolt.EActivation_Activate);
          ctx.bi.SetLinearAndAngularVelocity(r.body.GetID(),ctx.zero,ctx.zero);
          r.pose=Array.from(a);
        }else{
          const next=lerpLocation(curr,a,Math.max(.25,dt*122));
          target(ctx,next);
          ctx.bi.MoveKinematic(r.body.GetID(),ctx.pos,ctx.rot,dt);
          r.pose=next;
        }
        r.stale=!!e.stale;
      }catch(err){
        if(!ctx.warned){console.warn('Remote car physics:',err);ctx.warned=true;}
        release(ctx,id);
      }
    }
    // The lobby, not snapshot age, owns membership. A connected vehicle that
    // stops sending snapshots remains in its last known position, never blinks.
    for(const id of [...ctx.replicas.keys()])if(!seen.has(id))release(ctx,id);
    const now=performance.now();
    if(now-lastReport>200){
      lastReport=now;
      document.documentElement.dataset.joltRemoteCars=JSON.stringify({proxies:ctx.replicas.size,stale:[...ctx.replicas.values()].filter(r=>r.stale).length});
    }
  }
  function project(m,a){
    const [x,y,z]=a,w=m[3]*x+m[7]*y+m[11]*z+m[15];
    if(w<=.2)return null;
    const sx=(m[0]*x+m[4]*y+m[8]*z+m[12])/w,sy=(m[1]*x+m[5]*y+m[9]*z+m[13])/w,sz=(m[2]*x+m[6]*y+m[10]*z+m[14])/w;
    if(Math.abs(sx)>.98||Math.abs(sy)>.97||sz< -1||sz>1)return null;
    return [.5+.5*sx,.5-.5*sy,w];
  }
  function createLabel(id){
    if(!labels){
      labels=document.createElement('div');labels.id='jolt-player-tags';
      labels.setAttribute('aria-hidden','true');labels.style.cssText='position:fixed;inset:0;pointer-events:none;z-index:7;overflow:hidden;';
      document.body.append(labels);
    }
    const node=document.createElement('span');node.style.cssText='position:absolute;display:block;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;transform:translate(-50%,-100%);padding:2px 7px;border-radius:5px;background:#121923c4;color:#fff;border:1px solid #ffffff35;font:600 12px/1.25 system-ui,sans-serif;letter-spacing:.05px;text-shadow:0 1px 2px #000;box-shadow:0 2px 4px #0004;';
    labels.append(node);tagById.set(id,node);return node;
  }
  function renderTags(frames,m,canvasRect,buggy,cam){
    const lobby=window.JoltLobby;
    if(!lobby?.online?.()||!['play','spectate'].includes(lobby.screen?.())||document.hidden||!canvasRect){clearLabels();return;}
    const seen=new Set();
    for(const frame of frames||[]){
      const id=frame.id;
      if(typeof id!=='string'||id.startsWith('bot-'))continue;
      const name=safeName(frame.name||window.JoltSignal?.nameFor?.(id)||(id==='host'?'Организатор':'Игрок'));
      if(!name)continue;
      const body=frame.body;if(!body)continue;
      const point=[body[12],body[13]+(buggy?1.35:.94),body[14]];
      const p=project(m,point);
      if(!p||p[2]>135)continue;
      // A label should not betray a racer hidden behind the terrain.
      if(cam&&window.JoltTerrain?.height){let occluded=false;
        for(const t of [.2,.4,.6,.8]){const x=cam[0]+(point[0]-cam[0])*t,z=cam[2]+(point[2]-cam[2])*t,y=cam[1]+(point[1]-cam[1])*t;
          if(window.JoltTerrain.height(x,z)>y+.4){occluded=true;break;}}
        if(occluded)continue;
      }
      const n=tagById.get(id)||createLabel(id);
      const text=frame.stale?name+' · …':name;
      if(n.textContent!==text)n.textContent=text;
      n.style.left=(canvasRect.left+p[0]*canvasRect.width)+'px';n.style.top=(canvasRect.top+p[1]*canvasRect.height)+'px';
      n.style.opacity=String(Math.max(.45,Math.min(1,(145-p[2])/70)));
      seen.add(id);
    }
    for(const [id,n] of tagById)if(!seen.has(id)){n.remove();tagById.delete(id);}
  }
  window.JoltRemoteCars={step,reset,renderTags,project,lerpLocation,size:()=>context?.replicas.size||0};
})();
