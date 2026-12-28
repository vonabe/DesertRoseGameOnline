/* Adaptive winter rendering only. Never changes physics, collision, course or network.
 * Slow quality recovery keeps foliage LODs stable as frame rate varies. */
(function(root){
 'use strict';
 function create(){
   let tier=0,avg=1/60,slow=0,fast=0,cooldown=0,frames=0;
   const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
   function update(dt){
     if(!Number.isFinite(dt)||dt<=0)return tier;
     const sample=clamp(dt,.004,.20),elapsed=Math.min(.10,sample);frames++;
     avg+=(sample-avg)*(1-Math.exp(-elapsed/.8));cooldown=Math.max(0,cooldown-elapsed);
     const bad=tier===0?.025:.039,good=tier===2?.023:.018;
     slow=avg>bad?slow+elapsed:Math.max(0,slow-elapsed*1.6);
     fast=avg<good?fast+elapsed:Math.max(0,fast-elapsed*2);
     if(!cooldown&&tier<2&&slow>1.5){tier++;slow=fast=0;cooldown=1.1;}
     else if(!cooldown&&tier>0&&fast>6.0){tier--;slow=fast=0;cooldown=3.0;}
     return tier;
   }
   function reset(){tier=0;avg=1/60;slow=fast=cooldown=frames=0;}
   return{update,reset,level:()=>tier,stats:()=>({level:tier,fps:Math.round(1/avg),frameMs:+(avg*1000).toFixed(1),frames})}
 }
 const q=create();root.JoltWinterQuality={...q,create};
})(typeof window==='undefined'?globalThis:window);
