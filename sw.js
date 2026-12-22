/* BIG JANA JYL — service worker: офлайн-режим и кэш последних данных таблицы */
var VER='bjj-v3';
var SHELL=['./','./index.html','./manifest-ny.webmanifest','./icon-192-ny.png','./icon-512-ny.png','./apple-touch-icon-ny.png','./favicon-32-ny.png'];

self.addEventListener('install',function(e){
  e.waitUntil(caches.open(VER).then(function(c){ return c.addAll(SHELL); }).then(function(){ return self.skipWaiting(); }));
});
self.addEventListener('activate',function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k!==VER&&k.indexOf('bjj-')===0; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

/* ключ кэша для данных таблицы — без параметра t (антикэш), иначе каждый запрос уникален */
function dataKey(url){ var u=new URL(url); u.searchParams.delete('t'); return u.toString(); }

/* сеть в приоритете, кэш — запасной вариант */
function networkFirst(req,key,timeoutMs){
  return caches.open(VER).then(function(cache){
    return new Promise(function(resolve){
      var settled=false;
      var timer=timeoutMs?setTimeout(function(){ cache.match(key).then(function(hit){ if(hit&&!settled){ settled=true; resolve(hit); } }); },timeoutMs):null;
      fetch(req).then(function(res){
        if(res&&(res.ok||res.type==='opaque')) cache.put(key,res.clone());
        if(!settled){ settled=true; clearTimeout(timer); resolve(res); }
      }).catch(function(){
        cache.match(key).then(function(hit){ if(!settled){ settled=true; clearTimeout(timer); resolve(hit||Response.error()); } });
      });
    });
  });
}

self.addEventListener('fetch',function(e){
  var req=e.request; if(req.method!=='GET') return;
  var url=new URL(req.url);

  /* страница: всегда пробуем свежую версию, без сети — сохранённую */
  if(req.mode==='navigate'){ e.respondWith(networkFirst(req,'./index.html',6000)); return; }

  /* данные Google Таблицы (CSV): свежие из сети, без сети — последние сохранённые */
  if(url.hostname==='docs.google.com'&&url.pathname.indexOf('/gviz/')>-1&&url.searchParams.get('tqx')==='out:csv'){
    e.respondWith(networkFirst(req,dataKey(req.url),0)); return; }

  /* шрифты и свои файлы: из кэша, в фоне обновляем */
  if(url.origin===self.location.origin||/fonts\.(googleapis|gstatic)\.com$/.test(url.hostname)){
    e.respondWith(caches.open(VER).then(function(cache){
      return cache.match(req).then(function(hit){
        var net=fetch(req).then(function(res){ if(res&&(res.ok||res.type==='opaque')) cache.put(req,res.clone()); return res; }).catch(function(){ return hit; });
        return hit||net;
      });
    }));
  }
});
