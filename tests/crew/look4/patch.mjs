// what the 4.0 page has instead of the page it's built from: [exact text there, what goes in]. Each must be there exactly once
export default [
["const line=(S,k,al)=>","let line=(S,k,al)=>"],
["try{SPK=(await api(\"sparks\")).c||{}}","try{const j=await api(\"sparks\");SPK=j.c||{};SPK5=j.k||{}}"],
["let SPK={},spT=0;","let SPK={},SPK5={},spT=0;"],
["<b class=\"${d>=0?\"up\":\"dn\"}\">${px(c,Math.abs(d))} ${d>=0?\"above\":\"below\"}</b> target ${px(c,q.target)}`}</div></div>${SPK[c]","<b class=\"${d>=0?\"up\":\"dn\"}\">${d>=0?\"▲\":\"▼\"} ${px(c,Math.abs(d))} ${d>=0?\"above\":\"below\"}</b><br>target ${px(c,q.target)}`}</div></div>${SPK[c]"],
["${SPK[c]?line(q.spot!=null?[...SPK[c],q.spot]:SPK[c],d!=null&&d<0?\"r\":\"\",c+\" over the last hour\"):\"\"}","${mini(c,q)}"],
["if(T&&T.spark){const S=[...T.spark];if(q.spot!=null)S.push(q.spot);const a=Math.min(...S),b=Math.max(...S)-a||1;sp=line(S,d!=null&&d<0?\"r\":\"\",c+\" over the last hour\")}","sp=mini(c,q);"],
["function morph(a,b){","function morph(a,b){if(a.dataset&&a.dataset.keep&&b.dataset&&a.dataset.keep===b.dataset.keep)return;"],
["if(q&&+t.price>0){q.spot=+t.price;q.sT=Date.now()}","if(q&&+t.price>0){q.spot=+t.price;q.sT=Date.now();s3Tick(c,q.spot)}"],
["q.spot=o[c][1];q.sT=Date.now();","q.spot=o[c][0];q.bs=o[c][1]-o[c][0];q.sT=Date.now();"],
["await hotMerge(j);if(D)","await hotMerge(j);bsCalm(j);if(D)"],
["d=(q.spot-q.target)/q.target*100;if(left>11","d=(q.spot+(q.bs||0)-q.target)/q.target*100;if(left>11"],
["left=ov?900-now()%900:q.closeAt-now(),d=q.spot!=null&&q.target!=null?q.spot-q.target:null","left=ov?900-now()%900:q.closeAt-now(),d=kd(q)"],
["left=q.closeAt?q.closeAt-now():0,d=q.spot!=null&&q.target!=null?q.spot-q.target:null","left=q.closeAt?q.closeAt-now():0,d=kd(q)"],
["d=q.spot!=null&&q.target!=null?Math.abs(q.spot-q.target):null,u=r&&r.u","d=kd(q)==null?null:Math.abs(kd(q)),u=r&&r.u"],
["px=(c,v)=>v==null?\"—\":\"$\"+Number(v).toFixed(c===\"DOGE\"?5:c===\"XRP\"||c===\"NEAR\"||c===\"HYPE\"?4:c===\"SOL\"?3:2),mm=","px=(c,v)=>{if(v==null)return\"—\";const s=Number(v).toFixed(c===\"DOGE\"?5:c===\"XRP\"||c===\"NEAR\"||c===\"HYPE\"?4:c===\"SOL\"?3:2);return\"$\"+(v>=1000?s.replace(/^\\d+/,x=>x.replace(/\\B(?=(\\d{3})+$)/g,\",\")):s)},mm="],
["<meta name=\"theme-color\" content=\"#060A12\">","<meta name=\"theme-color\" content=\"#0a141c\">"],
["rgb(${[20+22*t|0,38+80*t|0,66+178*t|0]})","rgb(${[18+4*t|0,42+82*t|0,56+42*t|0]})"],
["<div class=\"row\" style=\"padding:7px 0\"><span>${n}</span><span class=\"sub\">${x.n} calls</span>","<div class=\"row rc4\" style=\"padding:7px 0\"><span>${n}</span><span class=\"sub\">${x.n} calls</span>"],
[":\"\"}>${s} <b>${ct(v)}</b>",":\"\"}${v!==undefined&&!v?' class=\"ns\"':\"\"}>${s} <b>${ct(v)}</b>"]
];
