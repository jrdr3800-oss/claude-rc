// real markets, about 2.5 minutes, paper only
import fs from "fs";const T=new URL("./_live.mjs",import.meta.url);fs.writeFileSync(T,fs.readFileSync(process.argv[2],"utf8")+"\nexport {labRun,labView};");const m=await import(T.href);fs.unlinkSync(T);const K={},env={LAB:{async get(k){return K[k]||null},async put(k,v){K[k]=v}}};
for(let i=0;i<3;i++){const a=Date.now(),s=await m.labRun(env);console.log("run",i+1,((Date.now()-a)/1e3).toFixed(0)+"s","fail:",s.fail,"last",JSON.stringify(s.last),"open",Object.values(s.open).map(t=>[t.s,t.c,t.sd,t.a,t.f].join(" ")).join("; "));await new Promise(r=>setTimeout(r,Math.max(0,45000-(Date.now()-a))))}
const c0=process.cpuUsage();const v=await m.labView(env);console.log(JSON.stringify(v.coins));process.exit(0);
