/* Content-addressed persistent browser asset cache. No executable page or navigation is intercepted. */
(()=>{
 const manifest=window.JoltAssetManifest||{},name="jolt-assets-content-v2";
 let db=null,reads=0,misses=0,hitBytes=0,networkBytes=0,storedBytes=0,storeFailures=0,verified=true;
 const inflight=new Map();
 function report(){document.documentElement.dataset.joltAssetCache=JSON.stringify({hits:reads,misses,hitBytes,networkBytes,storedBytes,storeFailures,verified,available:!!db})}
 const assetBase=new URL(".",document.baseURI);
 function lookup(raw){const u=new URL(raw,document.baseURI);if(u.origin!==assetBase.origin||!u.pathname.startsWith(assetBase.pathname))return null;const p=decodeURIComponent(u.pathname.slice(assetBase.pathname.length));const info=manifest[p];return info?{p,u,info}:null;}
 function url(raw){const m=lookup(raw);if(!m)return raw;m.u.pathname=assetBase.pathname+m.p;m.u.search="";m.u.searchParams.set("h",m.info[0]);return m.u.href;}
 async function valid(buffer,info){if(buffer.byteLength!==info[1])return false;if(!crypto.subtle){verified=false;return true;}const h=await crypto.subtle.digest("SHA-256",buffer),hex=Array.from(new Uint8Array(h),v=>v.toString(16).padStart(2,"0")).join("");return hex===info[0]}
 async function open(){if(db!==null)return db;try{await caches.delete("jolt-assets-content-v1");db=await caches.open(name)}catch{db=false;}return db}
 async function get(raw){
  const m=lookup(raw);if(!m){const r=await fetch(raw,{cache:"no-cache"});if(!r.ok)throw Error(r.status+" "+raw);return r.arrayBuffer()}
  const key=url(raw);if(inflight.has(key))return inflight.get(key);
  const task=(async()=>{const cache=await open();let buffer;
    if(cache){try{const hit=await cache.match(key);if(hit){buffer=hit.headers.get("X-Jolt-Codec")==="gzip"?await new Response(hit.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer():await hit.arrayBuffer();if(await valid(buffer,m.info)){reads++;hitBytes+=buffer.byteLength;report();return buffer}await cache.delete(key)}}catch{}}
    misses++;
    for(let i=0;i<2;i++){const r=await fetch(i?key+"&retry="+Date.now():key,{cache:"no-cache"});if(!r.ok)throw Error(r.status+" "+m.p);buffer=await r.arrayBuffer();if(await valid(buffer,m.info)){networkBytes+=buffer.byteLength;if(cache){try{let content=buffer,codec="raw";
      if(buffer.byteLength>8192&&typeof CompressionStream!=="undefined"&&typeof DecompressionStream!=="undefined"){const compressed=await new Response(new Blob([buffer]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();if(compressed.byteLength<buffer.byteLength*.96){content=compressed;codec="gzip";}}
      await cache.put(key,new Response(content,{headers:{"Content-Type":"application/octet-stream","X-Jolt-Codec":codec,"X-Jolt-Saved":String(Date.now())}}));storedBytes+=content.byteLength;}catch{storeFailures++;}}report();return buffer}}
    throw Error("Версия ресурса не совпала: "+m.p);
  })();inflight.set(key,task);try{return await task}finally{inflight.delete(key)}
 }
 // Keep older cached versions for one day, so a race open in another tab can finish its loading.
 async function prune(){const cache=await open();if(!cache)return;try{const keys=await cache.keys(),now=Date.now();for(const key of keys){const current=url(key.url);if(current===key.url)continue;const res=await cache.match(key),saved=+(res?.headers.get("X-Jolt-Saved")||0);if(now-saved>86400000)await cache.delete(key);}}catch{}}
 window.JoltAssetCache={get,url,matches:raw=>!!lookup(raw),stats:()=>({reads,misses,hitBytes,networkBytes,verified})};
 setTimeout(prune,2000);
})();
