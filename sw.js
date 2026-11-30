/* KoELSA 풋살 앱 서비스 워커: 항상 네트워크 우선, 끊겼을 때만 마지막 화면을 보여줌 */
const CACHE='koelsa-v4';
const SHELL=['/','/logo.png','/icon-192.png','/favicon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).catch(()=>{}));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{
  const req=e.request,url=new URL(req.url);
  if(req.method!=='GET'||url.origin!==location.origin)return; // Firebase 등 외부 요청은 건드리지 않음
  if(url.search)return; // 업데이트 확인(?v=...) 요청은 그대로 통과
  e.respondWith(fetch(req).then(res=>{if(res.ok){const cp=res.clone();caches.open(CACHE).then(c=>c.put(req.mode==='navigate'?'/':req,cp))}return res})
    .catch(()=>caches.match(req.mode==='navigate'?'/':req).then(r=>r||Response.error())));
});

/* 푸시 알림: 서버(api/cron.js)가 보낸 data(title, body, tag, url)를 표시 */
self.addEventListener('push',e=>{
  let d={};try{const j=e.data?e.data.json():{};d=j.data||j.notification||j}catch(_){try{d={body:e.data.text()}}catch(__){}}
  e.waitUntil(self.registration.showNotification(d.title||'코엘사FS',{body:d.body||'',icon:'/icon-192.png',badge:'/icon-192.png',tag:d.tag||undefined,data:{url:d.url||'/'}}));
});
self.addEventListener('notificationclick',e=>{
  e.notification.close();const url=(e.notification.data&&e.notification.data.url)||'/';
  e.waitUntil(clients.matchAll({type:'window',includeUncontrolled:true}).then(cs=>{for(const c of cs){if('focus' in c)return c.focus()}return clients.openWindow(url)}));
});
