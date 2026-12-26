// node swingstudy.mjs <candles dir>   what happened after each swing mark, on real past candles
import fs from "fs";const D=process.argv[2],f=new Function(fs.readFileSync(new URL("./swing.js.txt",import.meta.url),"utf8")+";return swingsOf")();
for(const g of[60,300,900]){const s=900/g,R={conf:[0,0],maybeReal:[0,0],maybeDir:[0,0],UP:[0,0],DOWN:[0,0],brk:[0,0]};
for(const c of["BTC","ETH","SOL","XRP"]){const k=JSON.parse(fs.readFileSync(`${D}/${c}_${g}.json`)).map(([t,l,h,o,x])=>({time:t,low:l,high:h,open:o,close:x})),pend=new Map();let last=0,lb=-99,lz=-99;
for(let i=150;i<k.length-s;i++){if(k[i].time-k[i-149].time!==149*g||k[i+s].time-k[i].time!==900)continue;const x=f(k.slice(i-149,i+1)),mv=k[i+s].close-k[i].close,l=x.z[x.z.length-1];
 for(const [t,h] of pend){if(x.z.some(y=>y.t===t&&y.h===h)){R.maybeReal[1]++;pend.delete(t)}else if(k[i].time-t>=5*g)pend.delete(t)}
 if(l&&l.t!==last&&l.i>=145){last=l.t;if(mv){R.conf[0]++;R.conf[1]+=(l.h?mv<0:mv>0)}}
 if(x.mb&&x.mb.t!==lb){lb=x.mb.t;pend.set(x.mb.t,x.mb.h);R.maybeReal[0]++;if(mv){R.maybeDir[0]++;R.maybeDir[1]+=(x.mb.h?mv<0:mv>0)}}
 if(mv&&i%s===0&&(x.st==="UP"||x.st==="DOWN")){R[x.st][0]++;R[x.st][1]+=x.st==="UP"?mv>0:mv<0}
}}console.log(g/60+"m",Object.entries(R).filter(x=>x[1][0]).map(([a,[n,w]])=>`${a} ${(w/n*100).toFixed(1)}% of ${n}`).join(" | "))}
