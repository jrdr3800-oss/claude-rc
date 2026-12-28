// node readtest.mjs [dir with m1_*.json]   the read's rules, on hand-made candles, then on real ones against the study's own numbers
import fs from "fs";let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log((c?"  ok  ":"  FAIL ")+m)};
const {roundRead,hl15,turnAt,lineSt}=new Function(fs.readFileSync(new URL("./read.js.txt",import.meta.url),"utf8")+";return{roundRead,hl15,turnAt,lineSt}")();
const T=900*2e6,bar=(t,o,h,l,c)=>({t,o,h,l,c,v:1}),q=Array.from({length:96},(_,i)=>{const b=100+Math.sin(i/5)*8;return bar(T-(96-i)*900,b,b+1,b-1,b)}),wave=Array.from({length:60},(_,i)=>{const p=100+3*Math.sin(i/10*Math.PI);return bar(T-(60-i)*60,p,p+.5,p-.5,p)});
let r=roundRead(q,wave,T,T+1);ok(r&&r.hi>q[95].c&&r.lo<q[95].c,"at second 1 of a round both 15m lines are there: "+r.hi.toFixed(2)+" / "+r.lo.toFixed(2));
ok(r.ce.n===3&&Math.abs(r.ce.p-103.5)<.1&&r.fl.n===3&&Math.abs(r.fl.p-96.5)<.1,`ceiling x${r.ce.n} ${r.ce.p.toFixed(2)}, floor x${r.fl.n} ${r.fl.p.toFixed(2)}`);ok(r.start==="early"&&r.m===0,"nothing finished yet: just watch");
const run=a=>roundRead(q,wave.concat(a.map((x,i)=>bar(T+i*60,...x))),T,T+a.length*60+1);
r=run([[100,102,99.8,102],[102,103.7,102,103],[103,103.1,101.4,101.5]]);ok(r.ce.s.st==="held","touched the ceiling, closed well under: HELD");ok(!r.ev,"nothing broke");
r=run([[100,102,99.8,102],[102,105,102,104.8]]);ok(r.ev&&r.ev.id==="ce"&&Math.abs(r.ev.p-103.5)<.1&&r.ce.p>=104.8,"closed clean above it: BROKE, and the next ceiling up takes over at "+r.ce.p.toFixed(2));
r=run([[100,102,99.8,102],[102,103.8,102,103.6]]);ok(r.ce.s.st==="mid"&&!r.ev,"closed right on it: can't tell");
r=run([[100,102,99.8,102],[102,102.4,101.9,102.1]]);ok(r.ce.s.st==="no","never reached it: nothing to say");
r=run([[100,101,99,100.6],[100.6,101,99,99.4],[99.4,101,99,100.5],[100.5,101,99,100.1]]);ok(r.start==="chop","back and forth: CHOPPY");r=run([[100,101,99.9,101],[101,102,100.9,102],[102,103,101.9,103],[103,104,102.9,104]]);ok(r.start==="straight","one way: STRAIGHT");
r=run([[100,100,100,100],[100,100,100,100],[100,100,100,100]]);ok(r.start==="chop"&&r.ef===null,"no movement at all: treated as choppy, no crash");
const up=q.map((x,i)=>bar(x.t,i,i+1,i-1,i+1));r=roundRead(up,wave,T,T+1);ok(r.dh===1&&r.hi===Math.max(...up.map(x=>x.h)),"price at its 24-hour high: the line is the 24-hour high, never missing");
ok(roundRead([],wave,T,T+1).hi===null&&roundRead([],wave,T,T+1).ce.p>0,"no 15m candles yet: ceiling and floor still work");ok(roundRead(q,[],T,T)===null&&roundRead(q,wave.slice(0,9),T,T)===null,"not enough candles: says nothing instead of guessing");
ok(roundRead(q,wave.map(x=>({...x,t:x.t-3600})),T,T+1)===null,"hour-old candles are refused");
if(process.argv[2]){const J=c=>JSON.parse(fs.readFileSync(process.argv[2]+"/m1_"+c+".json")).map(x=>({t:x[0],l:x[1],h:x[2],o:x[3],c:x[4]}));let n=0,miss=0,bad=0,flip=0;for(const c of ["BTC","XRP"]){const K=J(c).slice(-20000),ix=new Map(K.map((x,i)=>[x.t,i])),Q=[];for(const x of K){const b=Math.floor(x.t/900)*900,l=Q[Q.length-1];if(!l||l.t!==b)Q.push({t:b,...x,t:b});else{l.h=Math.max(l.h,x.h);l.l=Math.min(l.l,x.l);l.c=x.c}}
for(let i=100;i<Q.length-1;i++){const T=Q[i].t,a=ix.get(T);if(a==null||a<900||!K[a+14])continue;let f=null;for(let m=0;m<=14;m++){const r=roundRead(Q.slice(0,i+1),K.slice(a-900,a+m),T,T+m*60+1);n++;if(!r||r.hi==null||r.lo==null||!(r.ce.p>0)||!(r.fl.p>0)){miss++;continue}const c0=K[a+m-1].c;if(r.hi<r.lo||r.fl.p>r.ce.p+1e-9)bad++;const k=r.hi+"|"+r.lo;if(f&&f!==k)flip++;f=k}}}
ok(n>30000&&miss===0,`real candles: ${n} looks, both 15m lines, ceiling and floor there every time (${miss} missing)`);ok(!bad,"floor is never above the ceiling ("+bad+")");ok(!flip,"the 15m lines never move inside a round ("+flip+")")}
console.log(fail?"FAILED "+fail:"ALL PASS "+pass);process.exit(fail?1:0);
