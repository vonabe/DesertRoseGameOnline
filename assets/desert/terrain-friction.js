/* Heightfields have one native body material; preserve per-wheel road/sand/water
   friction by the same combined-friction rule used by Jolt's default solver. */
(function(root){
 const coefficient={road:1,gravel:.86,sand:.72,water:.59,snow:.53,ice:.075};
 function attach(jolt,vehicle){
   const cb=new jolt.VehicleConstraintCallbacksJS();
   let calls=0,terrainCalls=0,report={};
   cb.OnPreStepCallback=()=>{};cb.OnPostCollideCallback=()=>{};cb.OnPostStepCallback=()=>{};
   cb.GetCombinedFriction=(wheelIndex,direction,tire,bodyRef,subShape)=>{
     const body=typeof bodyRef==='number'?jolt.wrapPointer(bodyRef,jolt.Body):bodyRef;
     let friction=body.GetFriction(),kind='other';calls++;
     if(body.GetShape().GetSubType()===jolt.EShapeSubType_HeightField){
       const wheel=vehicle.GetWheel(wheelIndex),pt=wheel.GetContactPosition();
       kind=root.JoltWinter?.contains(pt.GetX(),pt.GetZ())?root.JoltWinter.surface(pt.GetX(),pt.GetZ()):root.JoltDesert.surface(pt.GetX(),pt.GetZ());friction=root.JoltWinter?.contains(pt.GetX(),pt.GetZ())?root.JoltWinter.grip(pt.GetX(),pt.GetZ()):coefficient[kind]??.72;terrainCalls++;
     }
     if(++report[kind]===1||!Number.isFinite(report[kind]))report[kind]=1;
     if(calls%240===0&&typeof document!=='undefined')document.documentElement.dataset.joltSurfaceFriction=JSON.stringify({calls,terrainCalls,types:report});
     return Math.sqrt(Math.max(0,tire*friction));
   };
   cb.SetVehicleConstraint(vehicle);return cb;
 }
 root.JoltDesertFriction={attach,coefficient};
})(window);
