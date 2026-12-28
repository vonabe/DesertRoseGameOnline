/* Public player. Tracks are discovered from the repository-owned playlist.json;
 * no audio file, title or URL from the private build is carried over. */
(() => {
 'use strict';
 const musicBase=new URL('music/',document.baseURI);
 let tracks=[],bag=[],idx=-1,loadedIdx=-1,ready=false,playlistError=false;
 let remoteTracks=[],localChosen=false,localUrls=[];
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
 panel.append(button,nextButton,name,slider,choose,resetLocal,folder);document.body.append(panel);
 function report(){
   const track=tracks[idx]||null;
   button.textContent='♪ Музыка · '+(enabled?'вкл.':'выкл.');
   button.disabled=ready&&tracks.length===0;nextButton.disabled=!track;
   name.title=track?.name||'';
   name.textContent=!ready?'Загрузка списка треков…':playlistError?'Список треков недоступен':!tracks.length?'Нет треков':idx<0?'Треки недоступны':enabled?track.name+' · '+volume+'%':'Музыка выключена';
   document.documentElement.dataset.joltRadio=JSON.stringify({enabled,volume,paused,muted,loading,countdown,duck:+duck.toFixed(3),active:!media.paused,track:track?.name||null,time:+(media.currentTime||0).toFixed(2),duration:Number.isFinite(media.duration)?+media.duration.toFixed(2):null,ready:media.readyState,playlistReady:ready,trackCount:tracks.length});
 }
 function persist(){try{if(tracks[idx])localStorage.setItem('jolt-public-radio-track',tracks[idx].src);}catch(e){}}
 function shuffled(exclude=-1){
   const a=tracks.map((_,i)=>i).filter(i=>i!==exclude&&!failed.has(i));
   for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}
   return a;
 }
 function allowed(){return idx>=0&&!failed.has(idx)&&enabled&&!paused&&!muted&&!loading&&!countdown&&!document.hidden&&activated;}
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
 function setLoading(v){v=!!v;if(v===loading)return;loading=v;if(v)clearDuck();reconcile();}
 function setCountdown(v){v=!!v;if(v===countdown)return;countdown=v;reconcile();}
 function reconcile(){
   applyVolume();
   if(!allowed()){request++;pendingPlay=null;media.pause();report();return;}
   if(loadedIdx!==idx){
     request++;pendingPlay=null;media.src=tracks[idx].src;loadedIdx=idx;media.loop=tracks.length-failed.size===1;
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
   if(!ready||tracks.length===0){report();return;}
   if(!bag.length)bag=shuffled(idx);
   if(!bag.length&&idx>=0&&!failed.has(idx)){try{media.currentTime=0;}catch(e){}reconcile();return;}
   idx=bag.length?bag.pop():-1;persist();reconcile();
 }
 function trackError(){if(loadedIdx!==idx||idx<0)return;failed.add(idx);bag=bag.filter(i=>i!==idx);next();}
 nextButton.onclick=()=>{activated=true;next();nextButton.blur();document.querySelector('#canvas')?.focus();};
 button.onclick=()=>{activated=true;enable(!enabled);button.blur();document.querySelector('#canvas')?.focus();};
 slider.oninput=()=>{volume=clamp(+slider.value,0,100);try{localStorage.setItem('jolt-radio-volume',String(volume));}catch(e){}reconcile();};
 slider.onchange=()=>{slider.blur();document.querySelector('#canvas')?.focus();};
 window.addEventListener('keydown',gesture,{passive:true});window.addEventListener('pointerdown',gesture,{passive:true});document.addEventListener('visibilitychange',reconcile);
 media.addEventListener('timeupdate',report);media.addEventListener('play',report);media.addEventListener('pause',report);media.addEventListener('loadedmetadata',report);media.addEventListener('ended',next);media.addEventListener('error',trackError);
 window.JoltRadio={enabled:()=>enabled,setEnabled:enable,setPaused(v){paused=!!v;if(paused)clearDuck();reconcile();},setMuted(v){muted=!!v;if(muted)clearDuck();reconcile();},setLoading,setCountdown,effectLevel,duckFor,next,report};
 function useTracks(list){
   media.pause();request++;pendingPlay=null;loadedIdx=-1;idx=-1;failed.clear();tracks=list;let previous=-1;
   try{const saved=localStorage.getItem('jolt-public-radio-track');previous=tracks.findIndex(t=>t.src===saved);}catch(e){}
   const initial=shuffled(previous);idx=initial.length?initial.pop():(tracks.length?0:-1);bag=shuffled(idx);persist();ready=true;reconcile();
 }
 function releaseLocal(){for(const url of localUrls)URL.revokeObjectURL(url);localUrls=[];}
 async function importLocalFiles(selection){
   const files=Array.from(selection||[]);let listed=[];
   const manifest=files.find(f=>f.name.toLowerCase()==='playlist.json');
   if(manifest)try{const data=JSON.parse(await manifest.text());listed=Array.isArray(data)?data:data?.tracks||[];}catch(e){}
   const gainByName=new Map();
   for(const row of listed)if(row&&typeof row.file==='string'){let filename=row.file.split('/').pop();try{filename=decodeURIComponent(filename)}catch(e){}gainByName.set(filename.toLowerCase(),row);}
   let list=[],urls=[];
   for(const f of files){if(list.length>=300||!/\.(mp3|ogg|oga|wav|m4a|aac|flac|opus|webm|mp4)$/i.test(f.name))continue;const row=gainByName.get(f.name.toLowerCase())||{},url=URL.createObjectURL(f);urls.push(url);list.push({src:url,name:typeof row.name==='string'?row.name:f.name.replace(/\.[^.]+$/,''),gain:Number.isFinite(row.gain)?clamp(row.gain,0,1):.4})}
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
       result.push({name:typeof entry.name==='string'&&entry.name.trim()?entry.name.trim():decodeURIComponent(u.pathname.split('/').pop()),src:u.href,gain:Number.isFinite(entry.gain)?clamp(entry.gain,0,1):.4});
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
