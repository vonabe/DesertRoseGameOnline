/* Keep a hidden multiplayer tab's game loop driven while its document is not visible.
   A dedicated, one-shot worker avoids tied-to-paint RAF pauses and queued frame floods.
   This is best effort: browser/OS suspension and sleep cannot be overridden. */
(()=>{
'use strict';
let pending=null,raf=0,timer=0,worker=null,workerFailed=false,token=0;
const mode=()=>document.hidden&&!!(window.JoltLobby?.backgroundActive?.()||window.JoltSignal?.state?.().room);
function cancel(){if(raf){cancelAnimationFrame(raf);raf=0}if(timer){clearTimeout(timer);timer=0}token++}
function fire(t){if(t!==token||!pending)return;const fn=pending;pending=null;raf=0;timer=0;fn(performance.now())}
function initWorker(){
 if(worker||workerFailed)return worker;
 try{
  const source="let timer=0;onmessage=e=>{clearTimeout(timer);const token=e.data;timer=setTimeout(()=>postMessage(token),33)}";
  const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'}));
  try{worker=new Worker(url)}finally{URL.revokeObjectURL(url)}
  worker.onmessage=e=>fire(e.data);
  worker.onerror=()=>{workerFailed=true;worker?.terminate();worker=null;if(pending&&mode()){cancel();arm()}};
 }catch(e){workerFailed=true;worker=null}
 return worker;
}
function arm(){
 if(!pending)return;
 const t=++token;
 if(mode()){
   const w=initWorker();
   if(w){w.postMessage(t);return}
   timer=setTimeout(()=>fire(t),33);
 }else raf=requestAnimationFrame(()=>fire(t));
}
function kick(){if(!pending)return;cancel();arm()}
function request(fn){if(typeof fn!=='function')return;cancel();pending=fn;arm()}
document.addEventListener('visibilitychange',kick);
window.JoltFrameScheduler={request,kick,background:mode};
})();
