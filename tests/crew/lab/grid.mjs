// 500 strategies as plain data + one function that runs any of them. The live Lab uses this same function.
// x: S,K,left,sg,ya,na,z(distance), r{2,3,5,15,60,180}, b{2,5,15}, dy2,dy5 (Kalshi UP price change in cents), st streak, h hour UTC, rnd
export const Phi=z=>{const t=1/(1+.2316419*Math.abs(z)),d=.3989423*Math.exp(-z*z/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return z>0?1-p:p};
export const fire=(g,x)=>{const [f,a,b]=g;if(x.left<a-.01||x.left>b+.01)return null;let d=0,lo=g[3],hi=g[4];const p=g[5],q=g[6],s=g[7];
 if(f==="V"){const u=Phi(x.z)*100;d=u-x.ya>=p&&x.ya>=lo&&x.ya<=hi?1:100-u-x.na>=p&&x.na>=lo&&x.na<=hi?-1:0;if(!d)return null;if(q==="with"&&x.r[3]*d<.5||q==="anti"&&x.r[3]*d>-.5||q==="hour"&&x.r[60]*d<.5||q==="btc"&&x.b[5]*d<.5||q==="t0"&&x.h>=6||q==="t1"&&(x.h<6||x.h>=12)||q==="t2"&&(x.h<12||x.h>=18)||q==="t3"&&x.h<18)return null}
 else if(f==="P"){d=x.ya>=lo&&x.ya<=hi?1:x.na>=lo&&x.na<=hi?-1:0}
 else if(f==="M"){const r=x.r[p];d=Math.abs(r)>=q?Math.sign(r)*s:0}
 else if(f==="J"){const r=p===2?x.dy2:x.dy5;d=r!=null&&Math.abs(r)>=q?Math.sign(r)*s:0}
 else if(f==="B"){const r=x.b[p];d=Math.abs(r)>=q&&(!g[8]||x.r[p===15?15:p]*Math.sign(r)<.4)?Math.sign(r)*s:0}
 else if(f==="S"){d=Math.abs(x.st)>=p?Math.sign(x.st)*s:0}
 else if(f==="Z"){d=Math.abs(x.z)>=p&&Math.abs(x.z)<q?Math.sign(x.z)*s:0}
 else if(f==="C"){d=x.rnd<.5?1:-1}
 if(!d)return null;const k=d>0?x.ya:x.na;return k>=lo&&k<=hi?(d>0?"UP":"DOWN"):null};
export const GRID=(()=>{const G=[];const T4=[[2,5],[5,9],[9,13],[3,7]];
 for(const e of [5,8,12,16])for(const [a,b] of T4)for(const [l,h] of [[25,45],[40,60],[55,75]])for(const q of ["","with","anti","hour"])G.push(["V",a,b,l,h,e,q]);
 for(const e of [5,8])for(const [a,b] of [[3,7],[7,13]])for(const q of ["t0","t1","t2","t3"])G.push(["V",a,b,30,70,e,q]);
 for(const r of [2,3,5,15])for(const t of [1,1.5,2])for(const s of [1,-1])for(const [a,b] of [[3,6],[7,10],[10,13]])G.push(["M",a,b,25,72,r,t,s]);
 for(const r of [60,180])for(const t of [.7,1.3])for(const s of [1,-1])for(const [a,b] of [[3,7],[10,13]])G.push(["M",a,b,30,70,r,t,s]);
 for(const r of [2,5])for(const t of [10,15,25])for(const s of [1,-1])for(const [a,b] of [[3,6],[7,10],[10,12]])G.push(["J",a,b,20,80,r,t,s]);
 for(const [l,h] of [[10,20],[20,30],[30,38],[38,45],[55,62],[62,70],[70,80],[80,90],[90,96]])for(const [a,b] of [[2,4],[4,7],[7,10],[10,13]])G.push(["P",a,b,l,h]);
 for(const r of [2,5,15])for(const t of [1,1.5])for(const s of [1,-1])for(const lag of [0,1])for(const [a,b] of [[3,7],[7,12]])G.push(["B",a,b,25,72,r,t,s,lag]);
 for(const n of [2,3,4,5])for(const s of [1,-1])for(const [l,h] of [[30,50],[50,65]])G.push(["S",11,13,l,h,n,0,s]);
 for(const [p,q] of [[.3,.7],[.7,1.2],[1.2,2]])for(const s of [1,-1])for(const [a,b] of [[2,4],[4,7],[7,10]])for(const [l,h] of [[8,50],[50,92]])G.push(["Z",a,b,l,h,p,q,s]);
 const n=500-G.length;for(let i=0;i<n;i++)G.push(["C",7+i%3,9+i%3,20,80,i]);return G})();
