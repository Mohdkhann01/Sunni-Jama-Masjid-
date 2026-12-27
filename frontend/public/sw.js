self.addEventListener('install',event=>event.waitUntil(caches.open('sjm-shell-2').then(cache=>cache.addAll(['/offline.html','/mark.svg']))))
self.addEventListener('fetch',event=>{
 if(event.request.mode==='navigate'&&!new URL(event.request.url).pathname.startsWith('/api/'))event.respondWith(fetch(event.request).catch(()=>caches.match('/offline.html')))
})
