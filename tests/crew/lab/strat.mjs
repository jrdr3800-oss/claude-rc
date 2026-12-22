// one shared definition of every strategy. x = {S spot, K target, left min, sg per-minute vol (fraction), ya, na asks in cents, h: history helpers}
const Phi=z=>{const t=1/(1+.2316419*Math.abs(z)),d=.3989423*Math.exp(-z*z/2),p=d*t*(.3193815+t*(-.3565638+t*(1.781478+t*(-1.821256+t*1.330274))));return z>0?1-p:p};
export const fair=x=>Phi(Math.log(x.S/x.K)/(x.sg*Math.sqrt(Math.max(.4,x.left-.35))));
const val=(x,e,lo,hi,a,b,pm=0)=>{if(x.left<a||x.left>b)return null;const p=fair(x)*100;for(const [s,q,k] of [["UP",p,x.ya],["DOWN",100-p,x.na]])if(k>=lo&&k<=hi&&q-k>=e&&q>=pm)return s;return null};
const px=(x,lo,hi,a,b)=>x.left<a||x.left>b?null:x.ya>=lo&&x.ya<=hi?"UP":x.na>=lo&&x.na<=hi?"DOWN":null;
const dir=(x,d,lo,hi)=>{if(!d)return null;const s=d>0?"UP":"DOWN",k=s==="UP"?x.ya:x.na;return k>=lo&&k<=hi?s:null};
export const STR={
 oshi:["Oshi Classic rules",x=>val(x,8,40,69,3,7,60)],
 ult:["Oshi Ultimate rules",x=>val(x,10,40,69,3,7,62)],
 value:["Value any time",x=>val(x,8,25,75,2,13)],
 big:["Big value only",x=>val(x,15,20,75,2,13)],
 fav:["Favorite 70-85c",x=>px(x,70,85,3,6)],
 safe:["Late safe 86-94c",x=>px(x,86,94,1.5,4)],
 dog:["Underdog 15-30c",x=>px(x,15,30,5,10)],
 lean:["Follow the crowd 55-68c",x=>px(x,55,68,7,9)],
 mom:["Momentum (3 min)",x=>x.left<4||x.left>12?null:Math.abs(x.r3)>1.5?dir(x,x.r3,40,68):null],
 fade:["Fade big move (5 min)",x=>x.left<4||x.left>12?null:Math.abs(x.r5)>2?dir(x,-x.r5,25,55):null],
 dip:["Buy the Kalshi dip",x=>x.left<4||x.left>12||x.dy==null?null:x.dy<=-18?dir(x,1,25,50):x.dy>=18?dir(x,-1,25,50):null],
 chase:["Follow the Kalshi jump",x=>x.left<4||x.left>12||x.dy==null?null:x.dy>=15?dir(x,1,50,75):x.dy<=-15?dir(x,-1,50,75):null],
 btc:["BTC moves first",x=>x.left<3||x.left>12||x.b2==null?null:Math.abs(x.b2)>1.2&&Math.abs(x.r2)<.6?dir(x,x.b2,35,65):null],
 btcA:["BTC agrees + value",x=>{const s=val(x,5,35,69,3,12);return s&&x.b5!=null&&(s==="UP"?x.b5>.5:x.b5<-.5)?s:null}],
 stF:["Follow the streak (3)",x=>x.left<12?null:Math.abs(x.st)>=3?dir(x,x.st,35,60):null],
 stR:["Bet against the streak (3)",x=>x.left<12?null:Math.abs(x.st)>=3?dir(x,-x.st,35,60):null],
 trend:["Hour trend",x=>x.left<11?null:Math.abs(x.r60)>1.3?dir(x,x.r60,38,62):null],
 flip:["Coin flip (control)",x=>x.left<7||x.left>9?null:x.rnd<.5?"UP":"DOWN"]};
