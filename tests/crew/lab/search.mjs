import fs from "fs";import {GRID,fire} from "./grid.mjs";const c=process.argv[2],D=JSON.parse(fs.readFileSync("d60/"+c+".json")),BT=JSON.parse(fs.readFileSync("d60/BTC.json"));
const mk=S=>{const m=new Map(S.map(k=>[k[0]+60,k[4]]));return(t,n=c==="GOLD"?12:4)=>{for(let i=0;i<n;i++){const v=m.get(t-60*i);if(v)return v}return null}},P=mk(D.S),B=mk(BT.S);
const sig=(P,t)=>{let s=0,k=0,p=null;for(let i=0;i<=45;i++){const v=P(t-60*i);if(v&&p){s+=Math.log(p/v)**2;k++}p=v||p}return k>20&&s>0?Math.sqrt(s/k):null},fee=a=>7*a/100*(1-a/100);
const M=D.M.filter(m=>m.k>0&&(m.r==="yes"||m.r==="no")).sort((a,b)=>a.c-b.c),N=GRID.length,R=GRID.map(()=>[]);let st=0,lc=0,seed=c.charCodeAt(0)*999;const rnd=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;let used=0;
for(const m of M){const res=m.r==="yes";if(m.c-lc!==900)st=0;const T0=m.c-900,p0=P(T0),q=new Map(m.q.map(a=>[a[0],a])),done=new Uint8Array(N),base=c==="GOLD"&&p0?m.k/p0:1;let u=0;
 for(let i=1;i<=13;i++){const t=T0+60*i,a=q.get(t),f=q.get(t+60);if(!a||!f||!(a[1]>0)||!(f[1]>0))continue;const ps=P(t),S=ps*base,sg=sig(P,t),bs=sig(B,t),bp=B(t);if(!ps||!sg||!bs||!bp)continue;const left=15-i,ya=a[1]*100,na=100-a[2]*100;if(ya+na>108)continue;u=1;
  const rr=(F,s,cur,ns)=>Object.fromEntries(ns.map(n=>{const v=F(t-60*n);return[n,v?Math.log(cur/v)/(s*Math.sqrt(n)):0]})),a2=q.get(t-120),a5=q.get(t-300);
  const x={S,K:m.k,left,sg,ya,na,z:Math.log(S/m.k)/(sg*Math.sqrt(Math.max(.4,left-.35))),r:rr(P,sg,ps,[2,3,5,15,60,180]),b:rr(B,bs,bp,[2,5,15]),dy2:a2?(a[1]-a2[1])*100:null,dy5:a5?(a[1]-a5[1])*100:null,st,h:new Date(t*1e3).getUTCHours(),rnd:0};
  for(let g=0;g<N;g++){if(done[g])continue;if(GRID[g][0]==="C")x.rnd=rnd();const s=fire(GRID[g],x);if(!s)continue;done[g]=1;const up=s==="UP",w=up===res,A=up?ya:na,F=up?f[1]*100:100-f[2]*100;R[g].push(m.c,(w?100-A:-A)-fee(A),(w?100-F:-F)-fee(F))}}
 used+=u;st=res?(st>0?st+1:1):(st<0?st-1:-1);lc=m.c}
fs.writeFileSync("d60/R_"+c+".json",JSON.stringify(R));console.log(c,"rounds",M.length,"usable",used,"from",new Date(M[0].c*1e3).toISOString().slice(0,10),"trades",R.reduce((a,b)=>a+b.length/3,0));
