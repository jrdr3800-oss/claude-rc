import fs from "fs";import {STR} from "./strat.mjs";const DELAY=+(process.argv[2]||0),coins=(process.argv[3]||"DOGE,ZEC,HYPE,BNB,NEAR").split(","),L=c=>JSON.parse(fs.readFileSync(c+".json"));
const mk=S=>{const m=new Map(S.map(k=>[k[0]+60,k[3+1]]));return t=>{for(let i=0;i<4;i++){const v=m.get(t-60*i);if(v)return v}return null}};
const sig=(P,t,n=45)=>{let s=0,k=0,p=null;for(let i=0;i<=n;i++){const v=P(t-60*i);if(v&&p){s+=Math.log(p/v)**2;k++}p=v||p}return k>20?Math.sqrt(s/k):null};
const B=mk(L("BTC").S),R={};let rs=12345;const rnd=()=>(rs=(rs*1103515245+12345)%2147483648)/2147483648;const fee=a=>7*a/100*(1-a/100);
for(const c of coins){const D=L(c),P=mk(D.S);let st=0,lastc=0;const mid=D.M[D.M.length>>1].c;
 for(const m of D.M){const res=m.r==="yes"?1:0,done={};if(m.c-lastc>900)st=0;const q=new Map(m.q.map(a=>[a[0],a]));
  for(let i=1;i<=14;i++){const t=m.c-900+60*i,a=q.get(t),f=q.get(t+60*DELAY);if(!a||!(a[1]>0)||!(a[2]>=0))continue;const S=P(t),sg=sig(P,t),bs=sig(B,t);if(!S||!sg||!bs)continue;
   const rr=(p,n,s)=>{const v=p(t-60*n);return v?Math.log(p(t)/v)/(s*Math.sqrt(n)):0},b=q.get(t-120);
   const x={S,K:m.k,left:15-i,sg,ya:a[1]*100,na:100-a[2]*100,r2:rr(P,2,sg),r3:rr(P,3,sg),r5:rr(P,5,sg),r60:rr(P,60,sg),b2:rr(B,2,bs),b5:rr(B,5,bs),dy:b?(a[1]-b[1])*100:null,st,rnd:rnd()};
   for(const id in STR){if(done[id])continue;const s=STR[id][1](x);if(!s)continue;if(!f||!(f[1]>0))continue;const ask=s==="UP"?f[1]*100:100-f[2]*100;if(ask<3||ask>97)continue;done[id]=1;const w=(s==="UP")===(res===1);((R[id]??={})[c]??=[]).push([m.c,ask,w?100-ask-fee(ask):-ask-fee(ask),w,m.c<mid?0:1])}}
  st=res?(st>0?st+1:1):(st<0?st-1:-1);lastc=m.c}}
const s=a=>{const n=a.length,co=a.reduce((x,y)=>x+y[1],0),p=a.reduce((x,y)=>x+y[2],0),mu=p/n,sd=Math.sqrt(a.reduce((x,y)=>x+(y[2]-mu)**2,0)/n);return{n,w:Math.round(a.filter(y=>y[3]).length/n*100),roi:p/co*100,c:mu,se:sd/Math.sqrt(n)}};const g=x=>(x>=0?"+":"")+x.toFixed(1);
console.log("delay",DELAY,"min; cents per contract after fees");console.log("strategy".padEnd(28),"n".padStart(6),"win%","avg".padStart(6),"±1se","  t   | half1 half2 |",coins.map(c=>c.padStart(11)).join(""));
for(const id of Object.keys(STR)){const A=coins.flatMap(c=>R[id]?.[c]||[]);if(!A.length)continue;const z=s(A),h=[0,1].map(k=>s(A.filter(y=>y[4]===k)).c);console.log(STR[id][0].padEnd(28),String(z.n).padStart(6),String(z.w).padStart(3)+"%",g(z.c).padStart(6),z.se.toFixed(1),g(z.c/z.se).padStart(6),"|",g(h[0]).padStart(5),g(h[1]).padStart(5),"|",coins.map(c=>{const y=R[id][c];if(!y)return "".padStart(11);const q=s(y);return (g(q.c)+"/"+q.n).padStart(11)}).join(""))}
