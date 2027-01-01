// ---------- lines on the chart: same rules as before, word for word ----------
const avgH=K=>K.length?K.reduce((a,x)=>a+x.h-x.l,0)/K.length:0;
const hl15=k=>{const n=k.length;if(n<20)return null;const C=k[n-1].c,u=avgH(k.slice(-20));let hi=null,lo=null,mh=Math.max(k[n-1].h,k[n-2].h),ml=Math.min(k[n-1].l,k[n-2].l);
for(let i=n-3;i>=2&&(hi==null||lo==null);i--){const x=k[i];if(hi==null&&x.h>=mh&&x.h>=k[i-1].h&&x.h>=k[i-2].h&&x.h-C>=.25*u)hi=x.h;if(lo==null&&x.l<=ml&&x.l<=k[i-1].l&&x.l<=k[i-2].l&&C-x.l>=.25*u)lo=x.l;mh=Math.max(mh,x.h);ml=Math.min(ml,x.l)}
return{hi:hi==null?Math.max(...k.map(x=>x.h)):hi,lo:lo==null?Math.min(...k.map(x=>x.l)):lo,dh:hi==null?1:0,dl:lo==null?1:0}};
const turnAt=(K,s,u)=>{const X=K.map(x=>s>0?x.h:-x.l),c=K[K.length-1].c*s,n=X.length,P=[];for(let i=2;i<n-2;i++)if(X[i]>=Math.max(X[i-2],X[i-1],X[i+1],X[i+2]))P.push(i);let b=null;
for(let j=P.length-1;j>=0;j--){const T=P.filter(q=>Math.abs(X[q]-X[P[j]])<=.5*u),lv=T.reduce((a,q)=>a+X[q],0)/T.length;if(lv<c)continue;const two=T.length>1;if(!b||two&&b.n<2||two===b.n>1&&lv<b.v-.01*u)b={v:lv,n:T.length,t:K[T[0]].t}}
if(!b){let m=0;for(let i=1;i<n;i++)if(X[i]>=X[m])m=i;b={v:X[m],n:1,t:K[m].t}}return{p:b.v*s,n:b.n,t:b.t}};
const lineSt=(R,p,s,u)=>{const hit=R.some(x=>((s>0?x.h:x.l)-p)*s>=0);if(!R.length)return{st:"no",x:null};const x=(R[R.length-1].c-p)*s/u;return{st:!hit?"no":x>=.7?"broke":x<=-.5?"held":"mid",x}};
const roundRead=(q,k,T,now)=>{const Q=q.filter(x=>x.t<T).slice(-96),B=k.filter(x=>x.t<T).slice(-60),R=k.filter(x=>x.t>=T&&x.t+60<=now);if(B.length<30||!B.length||T-B[B.length-1].t>300)return null;const u=avgH(B.slice(-20));if(!(u>0))return null;
const h=Q.length&&T-Q[Q.length-1].t<=1800?hl15(Q):null,o={T,u,m:R.length,hi:h?h.hi:null,lo:h?h.lo:null,dh:h?h.dh:0,dl:h?h.dl:0,ev:null};if(h){o.hs=lineSt(R,h.hi,1,u);o.ls=lineSt(R,h.lo,-1,u)}
for(const [id,s] of [["ce",1],["fl",-1]]){let L=turnAt(B,s,u),a=0;for(let i=0;i<R.length;i++)if((R[i].c-L.p)*s/u>=.7){o.ev=!o.ev||o.ev.at<=R[i].t+60?{id,p:L.p,n:L.n,t:L.t,at:R[i].t+60}:o.ev;L=turnAt(B.concat(R.slice(0,i+1)).slice(-60),s,u);a=i+1}o[id]=L;o[id].s=lineSt(R.slice(a),L.p,s,u)}
const z=R.slice(0,7),w=z.reduce((a,x)=>a+x.h-x.l,0);o.sm=z.length;o.ef=w>0?Math.abs(z[z.length-1].c-z[0].o)/w:null;o.start=z.length<3?"early":o.ef==null||o.ef<=.25?"chop":o.ef>.5?"straight":"mixed";return o};
const gapsOf=(k,px,lv)=>{const n=k.length,G=[];if(n<24)return G;for(let i=Math.max(21,n-160);i<n-1;i++){const a=k[i-1],b=k[i+1];let u=0;for(let j=i-20;j<i;j++)u+=k[j].high-k[j].low;u/=20;for(const d of [1,-1]){let hi=d>0?b.low:a.low,lo=d>0?a.high:b.high;if(!(u>0&&hi-lo>=.25*u))continue;
for(let j=i+2;j<n&&hi>lo;j++)if(d>0){if(k[j].low<hi)hi=k[j].low}else if(k[j].high>lo)lo=k[j].high;{const y=lv?lv[d>0?0:1]:px;if(d>0?y<hi:y>lo){if(d>0)hi=y;else lo=y}}if(hi-lo>=.1*u)G.push({d,hi,lo,t:k[i].time})}}
if(lv)px=k[n-1].close;const far=g=>px>g.hi?px-g.hi:px<g.lo?g.lo-px:0;return G.sort((x,y)=>far(x)-far(y)).slice(0,4)};
