# fresh.py <scratch> <db...>  how old were the candles she judged on, and would fresh ones have picked better calls?
import json,sys,time,urllib.request,numpy as np,concurrent.futures as F
S=sys.argv[1]+"/";iso=lambda t:time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime(t))
def g(u):
    for k in range(9):
        try:return json.load(urllib.request.urlopen(urllib.request.Request(u,headers={"user-agent":"check"}),timeout=20))
        except Exception:time.sleep(.5+k*.5)
    return []
for DB in sys.argv[2:]:
    T=[t for t in json.load(open(S+DB))["trades"] if t and t.get("pnl") is not None and not t.get("test")];lo=min(t["ts"] for t in T)-1200;hi=max(t["ts"] for t in T)+60;C={}
    J=[(c,a) for c in("BTC","ETH","SOL","XRP") for a in range(int(lo),int(hi),17400)]
    with F.ThreadPoolExecutor(4) as x:
        for (c,_),r in zip(J,x.map(lambda j:g(f"https://api.exchange.coinbase.com/products/{j[0]}-USD/candles?granularity=60&start={iso(j[1])}&end={iso(j[1]+17400)}"),J)):
            for k in r:C[(c,k[0])]=k
    fl=lambda k:sum((a[4]>=a[3])!=(b[4]>=b[3]) for a,b in zip(k,k[1:]))
    n=0;age={};R=[]
    for t in T:
        m=int(t["ts"]//60*60);W=lambda d,n:[C.get((t["coin"],m-60*(d+i))) for i in range(n-1,-1,-1)]
        if t.get("flips") is not None:
            ms=[d for d in range(0,7) if None not in W(d,12) and fl(W(d,12))==t["flips"]]
            if ms:n+=1;[age.__setitem__(d,age.get(d,0)+1/len(ms)) for d in ms]
        k=W(1,8);tgt=t.get("target")
        if None in k or not tgt:continue
        ys=np.array([x[4] for x in k]);sl=np.polyfit(range(8),ys,1)[0];up=t["side"]=="UP";R.append((t,(sl>0)==up,(k[-1][4]>=tgt)==up))
    print("==",DB,"calls",len(T),"| candle age that best explains her saved choppy number (minutes: share)",{d:round(v/max(1,n),2) for d,v in sorted(age.items())},"n",n)
    def st(nm,L):
        if len(L)<12:print(" ",nm,len(L),"too few");return
        held=[(t.get("heldWon") if t.get("sold") else t.get("won")) for t in L];r=np.array([t["pnl"]/(t["n"]*t["ask"]/100) for t in L]);print(f"  {nm:44} n{len(L):4} side right at end {100*np.mean([bool(h) for h in held]):.0f}% paper per $1 {100*r.mean():+.1f}c +/-{196*r.std()/len(r)**.5:.0f}")
    for tn,f in(("Ultimate",lambda t:t.get("tier")=="plus"),("Classic",lambda t:t.get("tier")!="plus")):
        L=[x for x in R if f(x[0])];st(tn+": fresh trend agrees",[x[0] for x in L if x[1]]);st(tn+": fresh trend is AGAINST the call",[x[0] for x in L if not x[1]])
