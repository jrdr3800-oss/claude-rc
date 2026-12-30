// the phone's helper for alert taps (sits inside a backtick string: no backticks, no backslashes, no dollar-brace here)
self.addEventListener("push",function(e){var d={};try{d=e.data.json()}catch(x){d={title:"Oshi",body:e.data?e.data.text():""}}
var shown=self.registration.showNotification(d.title||"Oshi",{body:d.body||"",icon:"/icon-192.png?v=2",badge:"/icon-192.png?v=2",tag:d.tag||"oshi",renotify:true,data:d});
/* the open app gets the same button: some iPhones never pass a tap on when the app is already open */
var left=d.qa||String(d.tag||"").indexOf("oshi-cash-")===0?caches.open("oshi-tok").then(function(c){return d.qa?c.put("/__push",new Response(JSON.stringify({qa:d.qa,url:d.url||"/",title:d.title||"",t:Date.now()}))):c.delete("/__push")}).then(function(){return clients.matchAll({type:"window",includeUncontrolled:true})}).then(function(cs){cs.forEach(function(c){try{c.postMessage({oshiPush:1})}catch(x){}})}).catch(function(){}):0;
e.waitUntil(Promise.all([shown,left]))});
self.addEventListener("notificationclick",function(e){e.notification.close();var d=e.notification.data||{},u=d.url||"/",qa=d.qa,K="oshi-tok";
function all(){return clients.matchAll({type:"window",includeUncontrolled:true})}
function show(u2){return all().then(function(cs){for(var i=0;i<cs.length;i++){if("focus" in cs[i]){if(u2!=="/"){try{cs[i].postMessage({oshiGo:u2})}catch(x){}}return cs[i].focus()}}if(clients.openWindow)return clients.openWindow(u2)}).catch(function(){})}
function keep(k,v){return caches.open(K).then(function(c){return v?c.put(k,new Response(JSON.stringify(v))):c.delete(k)}).catch(function(){})}
function tell(s,h,m){return keep("/__res",{s:s,h:h,m:m,c:qa.coin,t:Date.now()}).then(all).then(function(cs){cs.forEach(function(c){try{c.postMessage({oshiRes:1})}catch(x){}})}).catch(function(){})}
function note(t,b,x){return self.registration.showNotification(t,{body:b,icon:"/icon-192.png?v=2",badge:"/icon-192.png?v=2",tag:x?"oshi-cash-"+qa.coin:"oshi-res",renotify:true,data:x||{url:"/"}}).catch(function(){})}
function done(s,h,m,x){return Promise.all([tell(s,h,m),note(h,x?"👆 Tap here to CASH OUT right away"+String.fromCharCode(10)+m:m,x)])}
if(!qa){e.waitUntil(show(u));return}
keep("/__push");
var W=qa.cmd==="cashout"?["Cashing out ","Cashed out "]:qa.cmd==="tail"?["Tailing ","Tailed "]:["Testing your alert","One tap works"],sd=qa.side||(u.match(/[?&]s=(UP|DOWN)/)||[])[1],what=qa.cmd==="taptest"?"":qa.coin+(sd?" "+sd:"");
e.waitUntil(caches.open(K).then(function(c){return c.match("/__tok")}).then(function(r){return r?r.text():null}).catch(function(){return null}).then(function(tok){
if(!tok)return keep("/__go",{u:u,t:Date.now()}).then(function(){return show(u)});
var sent=fetch("/api/real",{method:"POST",keepalive:true,headers:{"content-type":"application/json"},body:JSON.stringify(Object.assign({},qa,{token:tok}))}).then(function(r){return r.json()}).catch(function(){return null}),said=Promise.race([tell("wait",W[0]+what+"…",qa.cmd==="taptest"?"Buys nothing.":"Sending it to Kalshi."),new Promise(function(r){setTimeout(r,900)})]);
var buy=said.then(function(){return sent}).then(function(j){if(!j)throw 0;
if(j.error==="Wrong PIN."||j.error==="locked")return Promise.all([keep("/__tok"),keep("/__res"),keep("/__go",{u:u,t:Date.now(),bad:1})]).then(all).then(function(cs){cs.forEach(function(c){try{c.postMessage({oshiRes:1})}catch(x){}});return note("🔑 Not done yet · "+qa.coin,"This phone needs your PIN again. Open Oshi, press the big button and type it once.")});
var m=String(j.error||j.msg||"").slice(0,220),ok=!j.error&&!/^(Nobody was selling|Kalshi didn)/.test(m);
/* a finished tail turns into your cash-out button */return done(ok?"ok":"no",ok?"✅ "+W[1]+what:"⚠️ Not done"+(what?" · "+what:""),m,ok&&qa.cmd==="tail"?{url:"/?act=cash&c="+qa.coin+"&s="+qa.side+"&tk="+encodeURIComponent(qa.tk||""),qa:{cmd:"cashout",coin:qa.coin,tk:qa.tk}}:null)}).catch(function(){return done("no","⚠️ No answer · "+what,"Look in your Kalshi app before you tap again. It may have gone through.")});
return Promise.all([buy,show("/")])}))});
