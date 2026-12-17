// Only cache the application shell. The library refreshes Markdown files directly
// and keeps its last usable snapshot in local storage.
const version = 'nihongo-shell-2';
const shell = ['index.html','style.css','vocab.js','library.js','app.js','icon.svg',
  'lake.svg','app.webmanifest','icon-192.png','icon-512.png'];
const assets = new Set(shell.map(f=>new URL(f,self.location).href));
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(version).then(c=>c.addAll(shell)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    for(const key of await caches.keys()) {
      if(key.startsWith('nihongo-shell-')&&key!==version) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});
self.addEventListener('fetch',event=>{
  const url = new URL(event.request.url);
  url.hash='';
  url.search='';
  if (url.href===self.registration.scope) url.pathname+='index.html';
  if (event.request.method!=='GET' || !assets.has(url.href)) return;
  event.respondWith((async()=>{
    const cache=await caches.open(version);
    try {
      const res=await fetch(event.request);
      if(res.ok) await cache.put(url.href,res.clone());
      return res;
    } catch { return cache.match(url.href); }
  })());
});
