/* Public player. Tracks are discovered from the repository-owned playlist.json;
 * no audio file, title or URL from the private build is carried over. */
(() => {
 'use strict';
 const musicBase=new URL('music/',document.baseURI);
 let tracks=[],bag=[],idx=-1,loadedIdx=-1,ready=false,playlistError=false;
 let remoteTracks=[],localChosen=false,localUrls=[];
 // Round-scoped authoritative metadata only: never send media bytes, paths, or URLs.
 // The host clock continues through local mute/menu/background. Guests only use
 // matching files already available through their own playlist.
 let sync=null;
 const fileKey=f=>{const name=String(f||'').normalize('NFC').toLowerCase().trim();return name.length<=240?name:''};
 const label=v=>String(v||'').replace(/[\u0000-\u001f\u007f-\u009f]/g,' ').slice(0,160);
 const isHost=()=>sync?.role==='host',isGuest=()=>sync?.role==='guest';
 const now=()=>performance.now();
 const position=()=>sync?.playing?Math.max(0,sync.position+(now()-sync.anchor)/1000):sync?.position||0;
 const currentKey=()=>tracks[idx]?.key||null;
 let enabled=true,volume=30,paused=false,muted=false,activated=false,loading=true,countdown=false,request=0,pendingPlay=null;
 let duck=1,effect=0,pulse=0,pulseUntil=0,duckFrame=0,duckTime=0;
 const failed=new Set(),clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
 const media=new Audio();media.preload='none';
 try{
   enabled=localStorage.getItem('jolt-radio')!=='off';
   const sv=localStorage.getItem('jolt-radio-volume');
   if(sv!==null&&Number.isFinite(+sv))volume=clamp(+sv,0,100);
 }catch(e){}
 const panel=document.createElement('section');panel.id='jolt-radio';panel.style='position:fixed;right:13px;bottom:102px;width:210px;padding:8px 10px 6px;border-radius:6px;border:1px solid #ffffff25;background:#142638e8;color:#e5f6ff;font:12px system-ui;z-index:6;';panel.setAttribute('aria-label','Музыка гонки');
 const button=document.createElement('button');button.type='button';button.style='width:100%;display:flex;justify-content:space-between;align-items:center;color:#e4f6ff;background:#263f53;border:0;border-radius:4px;padding:6px 7px;font:600 12px system-ui;cursor:pointer';
 const nextButton=document.createElement('button');nextButton.type='button';nextButton.textContent='⏭';nextButton.setAttribute('aria-label','Следующий трек');nextButton.style='float:right;margin:4px 0 0 5px;padding:2px 6px;border:0;border-radius:4px;background:#37536c;color:white;cursor:pointer';
 const name=document.createElement('span');name.style='display:block;color:#a9c5d6;padding:6px 0 0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
 const slider=document.createElement('input');slider.type='range';slider.min='0';slider.max='100';slider.step='1';slider.value=volume;slider.style='width:100%;margin:7px 0 1px;accent-color:#70d9f9';slider.setAttribute('aria-label','Громкость музыки');
 const folder=document.createElement('input');folder.type='file';folder.multiple=true;folder.webkitdirectory=true;folder.accept='audio/*,.mp3,.ogg,.wav,.m4a,.flac,.opus,.json';folder.style='display:none';
 const choose=document.createElement('button');choose.type='button';choose.textContent='Моя музыка';choose.style='border:0;border-radius:4px;padding:5px 8px;background:#37536c;color:white;font:600 12px system-ui;cursor:pointer';choose.title='Выбрать локальную папку с музыкой; файлы остаются на устройстве';
 const resetLocal=document.createElement('button');resetLocal.type='button';resetLocal.textContent='Сбросить';resetLocal.style='margin-left:5px;border:0;border-radius:4px;padding:5px 8px;background:#25343b;color:white;font:600 12px system-ui;cursor:pointer;display:none';
 const hostPick=document.createElement('select');hostPick.setAttribute('aria-label','Выбрать трек для всех');hostPick.style.cssText='width:100%;margin-top:6px;padding:5px;border-radius:5px;background:#263f53;color:#e5f6ff;font:12px system-ui';hostPick.hidden=true;
 hostPick.onchange=()=>{if(isHost()&&Number.isInteger(+hostPick.value)&&tracks[+hostPick.value])hostChoose(+hostPick.value);hostPick.blur();document.querySelector('#canvas')?.focus();};
 panel.append(button,nextButton,name,slider,choose,resetLocal,folder,hostPick);document.body.append(panel);
 function chooser(){
   hostPick.hidden=!isHost();
   if(!isHost())return;
   if(hostPick.replaceChildren){hostPick.replaceChildren();for(const [i,t] of tracks.entries()){const o=document.createElement('option');o.value=String(i);o.textContent=t.name;hostPick.append(o);}}
   hostPick.value=String(idx);
 }
 function report(){
   const track=tracks[idx]||null;
   button.textContent='♪ Музыка · '+(enabled?'вкл.':'выкл.');
   button.disabled=!isGuest()&&ready&&tracks.length===0;nextButton.disabled=isGuest()||!track;
   nextButton.title=isGuest()?'Трек назначает хост':'Следующий трек';
   if(isHost())hostPick.value=String(idx);
   name.title=track?.name||'';
   name.textContent=isGuest()?(sync.key?(idx<0||failed.has(idx)?'Нет файла: '+sync.name:enabled?'Хост: '+track.name+' · '+volume+'%':'Музыка выключена'):(sync.seq?'У хоста нет треков':'Ожидаем музыку хоста…')):!ready?'Загрузка списка треков…':playlistError?'Список треков недоступен':!tracks.length?'Нет треков':idx<0?'Треки недоступны':enabled?(isHost()?'Общее радио: ':'')+track.name+' · '+volume+'%':'Музыка выключена';
   document.documentElement.dataset.joltRadio=JSON.stringify({enabled,volume,paused,muted,loading,countdown,duck:+duck.toFixed(3),active:!media.paused,track:track?.name||null,time:+(media.currentTime||0).toFixed(2),duration:Number.isFinite(media.duration)?+media.duration.toFixed(2):null,ready:media.readyState,playlistReady:ready,trackCount:tracks.length,sync:sync?{role:sync.role,round:sync.round,key:sync.key,position:+position().toFixed(2),playing:sync.playing,missing:isGuest()&&!!sync.key&&(idx<0||failed.has(idx))}:null});
 }
 function persist(){try{if(tracks[idx])localStorage.setItem('jolt-public-radio-track',tracks[idx].src);}catch(e){}}
 function shuffled(exclude=-1){
   const a=tracks.map((_,i)=>i).filter(i=>i!==exclude&&!failed.has(i));
   for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
   return a;
 }
 function allowed(){return idx>=0&&!failed.has(idx)&&enabled&&!paused&&!muted&&!loading&&!countdown&&!document.hidden&&activated&&(!sync||sync.playing)&&(!sync||!Number.isFinite(media.duration)||loadedIdx!==idx||position()<media.duration-.02);}
 function applyVolume(){media.volume=clamp(volume/100*(tracks[idx]?.gain??1)*duck,0,1);}
 function animateDuck(now){
   duckFrame=0;const dt=Math.min(.1,Math.max(.001,(now-(duckTime||now-16))/1000));duckTime=now;const target=1-Math.max(effect,pulseUntil>now?pulse:0);
   duck+=(target-duck)*(1-Math.exp(-dt/(target<duck?.10:.70)));if(Math.abs(target-duck)<.004)duck=target;applyVolume();
   if(duck!==target||target<1||pulseUntil>now)duckFrame=requestAnimationFrame(animateDuck);else{duckTime=0;pulse=0;}
 }
 function scheduleDuck(){if(!duckFrame)duckFrame=requestAnimationFrame(animateDuck);}
 function effectLevel(v){effect=clamp(Number(v)||0,0,.70);if(effect>0||duck<1)scheduleDuck();}
 function duckFor(v,seconds){const now=performance.now();pulse=Math.max(pulseUntil>now?pulse:0,clamp(Number(v)||0,0,.78));pulseUntil=Math.max(pulseUntil,now+Math.max(0,Number(seconds)||0)*1000);scheduleDuck();}
 function clearDuck(){effect=pulse=pulseUntil=0;duck=1;duckTime=0;if(duckFrame)cancelAnimationFrame(duckFrame);duckFrame=0;applyVolume();}
 function setLoading(v){v=!!v;if(v===loading)return;loading=v;if(v)clearDuck();if(isHost())hostTick(true);reconcile();}
 function setCountdown(v){v=!!v;if(v===countdown)return;countdown=v;if(isHost())hostTick(true);reconcile();}
 function reconcile(){
   applyVolume();
   // Load only metadata for an active synchronized round even when locally
   // muted. That lets the host pick the next song when its timeline ends.
   if(sync&&sync.active&&idx>=0&&!failed.has(idx)&&loadedIdx!==idx){
     request++;pendingPlay=null;media.preload='metadata';media.src=tracks[idx].src;loadedIdx=idx;media.loop=false;
   }
   if(!allowed()){request++;pendingPlay=null;media.pause();report();return;}
   if(loadedIdx!==idx){
     request++;pendingPlay=null;media.preload='none';media.src=tracks[idx].src;loadedIdx=idx;media.loop=!sync&&tracks.length-failed.size===1;
   }
   if(sync&&media.readyState>=1&&Number.isFinite(media.duration)){
     const target=clamp(position(),0,Math.max(0,media.duration-.03));
     if(Math.abs(media.currentTime-target)>.42)try{media.currentTime=target}catch(e){}
   }
   if(media.paused&&pendingPlay===null){
     const ticket=++request;pendingPlay=ticket;
     Promise.resolve(media.play()).then(()=>{if(!allowed())media.pause();}).catch(()=>{}).finally(()=>{
       if(pendingPlay===ticket)pendingPlay=null;report();
     });
   }report();
 }
 function enable(v){enabled=!!v;try{localStorage.setItem('jolt-radio',enabled?'on':'off');}catch(e){}reconcile();return enabled;}
 function gesture(){activated=true;if(allowed()&&media.paused)reconcile();}
 function next(){
   if(isGuest())return;
   if(!ready||tracks.length===0){report();return;}
   if(isHost()){if(!bag.length)bag=shuffled(idx);hostChoose(bag.length?bag.pop():idx);return;}
   if(!bag.length)bag=shuffled(idx);
   if(!bag.length&&idx>=0&&!failed.has(idx)){try{media.currentTime=0;}catch(e){}reconcile();return;}
   idx=bag.length?bag.pop():-1;persist();reconcile();
 }
 function trackError(){if(loadedIdx!==idx||idx<0)return;failed.add(idx);bag=bag.filter(i=>i!==idx);if(isGuest()){media.pause();report();return;}if(isHost()&&!bag.length&&!tracks.some((_,i)=>!failed.has(i))){hostChoose(-1);return;}next();}
 function hostSend(){
   if(!isHost()||!sync.active)return;
   sync.send({type:'radio-sync',round:sync.round,seq:++sync.seq,key:sync.key,name:sync.name,position:position(),playing:sync.playing});
   sync.lastSend=now();
 }
 function hostChoose(i){
   if(!isHost())return;
   if(i<0||!tracks[i]||failed.has(i))i=-1;
   idx=i;media.pause();request++;pendingPlay=null;loadedIdx=-1;
   sync.key=currentKey();sync.name=label(tracks[idx]?.name);sync.position=0;sync.anchor=now();sync.duration=null;
   sync.playing=!!(sync.active&&!loading&&!countdown&&sync.key);
   bag=bag.filter(x=>x!==i);chooser();persist();reconcile();hostSend();
 }
 function hostTick(force=false){
   if(!isHost()||!sync.active)return;
   const should=!!(sync.key&&!loading&&!countdown);
   if(should!==sync.playing){sync.position=position();sync.anchor=now();sync.playing=should;force=true;}
   if(sync.playing&&Number.isFinite(sync.duration)&&position()>=sync.duration){next();return;}
   if(force||now()-sync.lastSend>=1500)hostSend();
 }
 function selectGuest(){
   if(!isGuest())return;
   const matches=tracks.map((t,i)=>t.key===sync.key?i:-1).filter(i=>i>=0);
   const chosen=sync.key&&matches.length===1?matches[0]:-1;
   if(chosen!==idx){idx=chosen;loadedIdx=-1;media.pause();request++;pendingPlay=null;}
 }
 function setRoomRound(round,role,send){
   if(!round||!['host','guest'].includes(role)){
     if(sync){sync=null;media.pause();loadedIdx=-1;idx=tracks.length?shuffled()[0]:-1;bag=shuffled(idx);chooser();report();}
     return;
   }
   sync={round,role,send:typeof send==='function'?send:()=>{},seq:0,active:false,key:null,name:'',position:0,playing:false,anchor:now(),lastSend:-Infinity,duration:null};
   media.pause();loadedIdx=-1;request++;pendingPlay=null;
   if(isHost()){bag=shuffled();hostChoose(bag.length?bag.pop():-1);}else{idx=-1;chooser();report();}
 }
 function startRoomRound(){if(!sync)return;sync.active=true;if(isHost()){if(idx<0&&ready&&tracks.length)hostChoose(shuffled()[0]);hostTick(true);}reconcile();}
 function receiveRoomState(data,author){
   if(!isGuest()||author!=='host'||data?.type!=='radio-sync'||data.round!==sync.round||!Number.isSafeInteger(data.seq)||data.seq<=sync.seq)return;
   if(data.key!==null&&(typeof data.key!=='string'||!data.key||data.key!==fileKey(data.key))||typeof data.playing!=='boolean'||!Number.isFinite(data.position)||data.position<0||data.position>86400||!data.key&&data.playing)return;
   const changed=sync.key!==data.key;sync.seq=data.seq;sync.key=data.key;sync.name=label(data.name);sync.position=data.position;sync.playing=data.playing;sync.anchor=now();
   // RTT is to the host. Compensate approximate one-way delay without
   // depending on synchronized system clocks.
   const rtt=window.JoltSocial?.pingForPeer?.(window.JoltLobby?.localId?.());
   if(sync.playing&&Number.isFinite(rtt))sync.position+=clamp(rtt/2000,0,.5);
   if(changed){loadedIdx=-1;media.pause();request++;pendingPlay=null;}
   selectGuest();reconcile();
 }
 function metadata(){
   if(isHost()&&loadedIdx===idx&&Number.isFinite(media.duration)&&media.duration>0){sync.duration=media.duration;hostTick(true);}
   if(sync)reconcile();else report();
 }
 function ended(){if(isGuest()){media.pause();report();return;}if(isHost()){if(position()+.5>=media.duration)next();else reconcile();return;}next();}
 // Timers are only for metadata/clock correction, not audio streaming.
 if(typeof setInterval==='function')setInterval(()=>{if(!sync||!sync.active)return;if(isHost())hostTick();reconcile();},500);
 nextButton.onclick=()=>{activated=true;next();nextButton.blur();document.querySelector('#canvas')?.focus();};
 button.onclick=()=>{activated=true;enable(!enabled);button.blur();document.querySelector('#canvas')?.focus();};
 slider.oninput=()=>{volume=clamp(+slider.value,0,100);try{localStorage.setItem('jolt-radio-volume',String(volume));}catch(e){}reconcile();};
 slider.onchange=()=>{slider.blur();document.querySelector('#canvas')?.focus();};
 window.addEventListener('keydown',gesture,{passive:true});window.addEventListener('pointerdown',gesture,{passive:true});document.addEventListener('visibilitychange',reconcile);
 media.addEventListener('timeupdate',report);media.addEventListener('play',report);media.addEventListener('pause',report);media.addEventListener('loadedmetadata',metadata);media.addEventListener('ended',ended);media.addEventListener('error',trackError);
 window.JoltRadio={enabled:()=>enabled,setEnabled:enable,setPaused(v){paused=!!v;if(paused)clearDuck();reconcile();},setMuted(v){muted=!!v;if(muted)clearDuck();reconcile();},setLoading,setCountdown,effectLevel,duckFor,next,report,setRoomRound,startRoomRound,receiveRoomState};
 function useTracks(list){
   media.pause();request++;pendingPlay=null;loadedIdx=-1;idx=-1;failed.clear();tracks=list;let previous=-1;
   try{const saved=localStorage.getItem('jolt-public-radio-track');previous=tracks.findIndex(t=>t.src===saved);}catch(e){}
   const initial=shuffled(previous);idx=initial.length?initial.pop():(tracks.length?0:-1);bag=shuffled(idx);ready=true;
   if(isHost())hostChoose(idx);else if(isGuest()){selectGuest();chooser();reconcile();}else{persist();chooser();reconcile();}
 }
 function releaseLocal(){for(const url of localUrls)URL.revokeObjectURL(url);localUrls=[];}
 async function importLocalFiles(selection){
   const files=Array.from(selection||[]);let listed=[];
   const manifest=files.find(f=>f.name.toLowerCase()==='playlist.json');
   if(manifest)try{const data=JSON.parse(await manifest.text());listed=Array.isArray(data)?data:data?.tracks||[];}catch(e){}
   const gainByName=new Map();
   for(const row of listed)if(row&&typeof row.file==='string'){let filename=row.file.split('/').pop();try{filename=decodeURIComponent(filename)}catch(e){}gainByName.set(filename.toLowerCase(),row);}
   let list=[],urls=[];
   for(const f of files){if(list.length>=300||!/\.(mp3|ogg|oga|wav|m4a|aac|flac|opus|webm|mp4)$/i.test(f.name))continue;const row=gainByName.get(f.name.toLowerCase())||{},url=URL.createObjectURL(f);urls.push(url);list.push({src:url,key:fileKey(f.name),name:typeof row.name==='string'?row.name:f.name.replace(/\.[^.]+$/,''),gain:Number.isFinite(row.gain)?clamp(row.gain,0,1):.4})}
   if(!list.length){name.textContent='В выбранной папке нет аудиофайлов';return false}
   media.pause();media.src='';releaseLocal();localUrls=urls;localChosen=true;playlistError=false;resetLocal.style.display='';choose.textContent='Моя музыка ('+list.length+')';activated=true;useTracks(list);return true;
 }
 choose.onclick=()=>folder.click();folder.onchange=()=>{importLocalFiles(folder.files).catch(()=>{name.textContent='Не удалось открыть локальную музыку'});folder.value='';};
 resetLocal.onclick=()=>{media.pause();media.src='';releaseLocal();localChosen=false;resetLocal.style.display='none';choose.textContent='Моя музыка';useTracks(remoteTracks);};
 window.JoltRadio.importLocalFiles=importLocalFiles;
 window.addEventListener('beforeunload',releaseLocal);
 function normalize(rows){
   if(!Array.isArray(rows))return [];
   const seen=new Set(),result=[];
   for(const entry of rows){
     if(!entry||typeof entry.file!=='string')continue;
     try{
       const u=new URL(entry.file,musicBase);
       if(u.origin!==musicBase.origin||!u.pathname.startsWith(musicBase.pathname)||u.search||u.hash||!/(\.(mp3|ogg|oga|wav|m4a|aac|flac|opus|webm|mp4))$/i.test(decodeURIComponent(u.pathname))||seen.has(u.href))continue;
       seen.add(u.href);
       result.push({key:fileKey(decodeURIComponent(u.pathname.split('/').pop())),name:typeof entry.name==='string'&&entry.name.trim()?entry.name.trim():decodeURIComponent(u.pathname.split('/').pop()),src:u.href,gain:Number.isFinite(entry.gain)?clamp(entry.gain,0,1):.4});
     }catch(e){}
   }
   return result;
 }
 report();
 // GitHub Pages can serve the branch directly without an Actions workflow.
 // Discover only file names in the owner's public music directory; playback
 // uses same-origin static files. No credentials or external track URLs.
 async function playlist(){
   let rows=[],manifestOk=false;
   try{const response=await fetch(new URL('playlist.json',musicBase),{cache:'no-store'});if(response.ok){const data=await response.json();rows=Array.isArray(data)?data:data?.tracks||[];manifestOk=true;}}catch(e){}
   const page=new URL(document.baseURI);
   if(page.hostname==='vonabe.github.io'&&page.pathname.startsWith('/DesertRoseGameOnline/')){
     try{
       const response=await fetch('https://api.github.com/repos/vonabe/DesertRoseGameOnline/git/trees/main?recursive=1',{headers:{Accept:'application/vnd.github+json'}});
       if(!response.ok)throw Error('GitHub API '+response.status);
       const data=await response.json();if(!Array.isArray(data.tree)||data.truncated)throw Error('Incomplete file list');
       const known=new Map(rows.map(e=>{try{return [new URL(e.file,musicBase).href,e]}catch{return ['',null]}}));
       rows=data.tree.filter(e=>e.type==='blob'&&typeof e.path==='string'&&e.path.startsWith('music/')&&/\.(mp3|ogg|oga|wav|m4a|aac|flac|opus|webm|mp4)$/i.test(e.path)).slice(0,300).map(e=>{
         const file=e.path.slice(6).split('/').map(encodeURIComponent).join('/'),prior=known.get(new URL(file,musicBase).href);return prior||{file,name:e.path.split('/').pop().replace(/\.[^.]+$/,''),gain:.4};
       });manifestOk=true;
     }catch(e){}
   }
   if(!manifestOk)throw Error('Playlist unavailable');return rows;
 }
 playlist().then(rows=>{
   remoteTracks=normalize(rows);if(!localChosen)useTracks(remoteTracks);
 }).catch(()=>{if(!localChosen)playlistError=true;}).finally(()=>{ready=true;reconcile();});
})();
