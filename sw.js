/* BIG JANA JYL — service worker: офлайн-режим и кэш последних данных таблицы */
var VER='bjj-v7';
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

/* запуск: сразу показываем сохранённую страницу, свежую берём в фоне; если она изменилась — сообщаем странице */
function instant(e,req){ return caches.open(VER).then(function(cache){ return cache.match('./index.html').then(function(hit){
  var net=fetch(new Request(req.url,{cache:'no-cache',credentials:'same-origin'})).then(function(res){ if(!res||!res.ok) return res; var tag=function(r){ return r.headers.get('etag')||r.headers.get('last-modified')||''; }, nw=hit&&tag(hit)&&tag(res)&&tag(hit)!==tag(res);
    return cache.put('./index.html',res.clone()).then(function(){ if(nw) return self.clients.matchAll({type:'window'}).then(function(l){ l.forEach(function(c){ c.postMessage({fresh:1}); }); }); }).then(function(){ return res; }); });
  if(!hit) return net; e.waitUntil(net.catch(function(){})); return hit; }); }); }

/* запуск: сразу показываем сохранённую страницу, свежую берём в фоне; если она изменилась — сообщаем странице */
function instant(e,req){ return caches.open(VER).then(function(cache){ return cache.match('./index.html').then(function(hit){
  var net=fetch(new Request(req.url,{cache:'no-cache',credentials:'same-origin'})).then(function(res){ if(!res||!res.ok) return res; var tag=function(r){ return r.headers.get('etag')||r.headers.get('last-modified')||''; }, nw=hit&&tag(hit)&&tag(res)&&tag(hit)!==tag(res);
    return cache.put('./index.html',res.clone()).then(function(){ if(nw) return self.clients.matchAll({type:'window'}).then(function(l){ l.forEach(function(c){ c.postMessage({fresh:1}); }); }); }).then(function(){ return res; }); });
  if(!hit) return net; e.waitUntil(net.catch(function(){})); return hit; }); }); }

self.addEventListener('fetch',function(e){
  var req=e.request; if(req.method!=='GET') return;
  var url=new URL(req.url);

  /* страница: всегда пробуем свежую версию, без сети — сохранённую */
  if(req.mode==='navigate'){ if(req.cache==='default'||!req.cache){ e.respondWith(instant(e,req)); return; } e.respondWith(networkFirst(new Request(req.url,{cache:'no-cache',credentials:'same-origin'}),'./index.html',6000)); return; }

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

/* ===== уведомления ===== */
var PUSHBOX='push-box'; /* имя не на «bjj-», чтобы не стиралось при обновлении версии */
function boxGet(k){ return caches.open(PUSHBOX).then(function(c){ return c.match('./__push/'+k); }).then(function(r){ return r?r.json():null; }).catch(function(){ return null; }); }
function boxPut(k,v){ return caches.open(PUSHBOX).then(function(c){ return c.put('./__push/'+k,new Response(JSON.stringify(v),{headers:{'Content-Type':'application/json'}})); }).catch(function(){}); }

self.addEventListener('push',function(e){
  var msg=null; try{ msg=e.data?e.data.json():null; }catch(_){}
  var ready=msg?Promise.resolve(msg):boxGet('api').then(function(a){ return a&&a.url?fetch(a.url+'?a=last').then(function(r){ return r.json(); }):null; }).catch(function(){ return null; });
  e.waitUntil(ready.then(function(m){
    m=m&&(m.t||m.b)?m:{t:'BIG JANA JYL',b:'Есть новое сообщение. Откройте приложение.',id:''};
    return boxPut('msg',m).then(function(){
      return self.registration.showNotification(m.t||'BIG JANA JYL',{body:m.b||'',icon:'./icon-192-ny.png',badge:'./badge-96.png',tag:'bjj-'+(m.id||Date.now()),lang:'ru',data:m});
    });
  }));
});
self.addEventListener('notificationclick',function(e){
  e.notification.close(); var m=e.notification.data||{};
  e.waitUntil(boxPut('msg',m).then(function(){ return self.clients.matchAll({type:'window',includeUncontrolled:true}); }).then(function(list){
    var c=list.filter(function(x){ return x.url.indexOf(self.registration.scope)===0; })[0];
    if(c){ c.postMessage({push:m}); return c.focus(); }
    return self.clients.openWindow('./?msg=1');
  }));
});
/* телефон сменил адрес подписки — сообщаем новый */
self.addEventListener('pushsubscriptionchange',function(e){
  e.waitUntil(boxGet('api').then(function(a){ if(!a||!a.url||!a.key) return;
    var old=e.oldSubscription?e.oldSubscription.endpoint:'';
    return (e.newSubscription?Promise.resolve(e.newSubscription):self.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:a.key})).then(function(s){
      var j=s.toJSON(); return fetch(a.url,{method:'POST',body:JSON.stringify({a:'sub',endpoint:j.endpoint,p256dh:j.keys.p256dh,auth:j.keys.auth,old:old})}); });
  }));
});
