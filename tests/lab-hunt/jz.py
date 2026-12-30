# jz.py <dir with cheap*.json> <dir with m1_*.json>   three plays from a trading video, as fixed rules, on Kalshi one-minute quotes (Dec 4-26 2026), fees in
# Read at each finished minute with 12 to 4 minutes left, bought at that minute's ask, first signal of a round only. Nothing here was tuned.
import json,sys,random
A,B=sys.argv[1:3]; fee=lambda p:.07*p*(1-p); T=[]
def val(a,g): c=a+fee(a); return (g-c)/c
for coin,f in(("BTC","cheap.json"),("ETH","cheap_ETH.json"),("SOL","cheap_SOL.json"),("XRP","cheap_XRP.json")):
    d=json.load(open(f"{A}/{f}")); M={k[0]:k for k in json.load(open(f"{B}/m1_{coin}.json"))}
    for tk,x,res in d["m"]:
        q={}
        for k in d["c"].get(tk) or []:
            try: q[k["end_period_ts"]]=(float(k["yes_bid"]["close_dollars"]),float(k["yes_ask"]["close_dollars"]),float(k["yes_bid"]["high_dollars"]),float(k["yes_ask"]["low_dollars"]))
            except Exception: pass
        done=set()
        for left in range(12,3,-1):
            t=x-left*60
            if t not in q: continue
            C=[M.get(t-60*i) for i in range(1,61)]
            if any(c is None for c in C[:45]): continue
            C=[c for c in C if c]; last=C[0]; px=last[4]; W=C[:30]; hi=max(c[2] for c in W); lo=min(c[1] for c in W); R=hi-lo
            if R<=0: continue
            pos=(px-lo)/R; vq=sum(c[5] for c in C[:3])/3; v30=sum(c[5] for c in W)/30; quiet=vq<.6*v30
            ihi=min(i for i,c in enumerate(W) if c[2]==hi); ilo=min(i for i,c in enumerate(W) if c[1]==lo); yb,ya=q[t][:2]; up,dn=ya,1-yb; S=[]
            # 1 the dip before the breakout: pulled back from the high to the bottom of the range, volume gone quiet, that side still cheap
            if quiet and pos<=.25 and ihi>ilo and .1<up<=.45: S.append(("1 dip before breakout","U",up))
            if quiet and pos>=.75 and ilo>ihi and .1<dn<=.45: S.append(("1 dip before breakout","D",dn))
            # 1 flipped: same quiet spot, bought the other way, for the break through the line
            if quiet and pos<=.25 and .1<dn<=.65: S.append(("1 flipped, quiet then break","D",dn))
            if quiet and pos>=.75 and .1<up<=.65: S.append(("1 flipped, quiet then break","U",up))
            # 1 squeeze: the 8 minutes before this one had under a third of the range of the 30 before; this one closed outside them
            Q=C[1:9]; qh=max(c[2] for c in Q); ql=min(c[1] for c in Q); P=C[9:39]
            if len(P)==30 and qh-ql<(max(c[2] for c in P)-min(c[1] for c in P))/3:
                if px>qh and .1<up<=.65: S+=[("1 squeeze breaks","U",up)]
                if px<ql and .1<dn<=.65: S+=[("1 squeeze breaks","D",dn)]
            # 2 the bounce: slammed into the hour's low (or high), then a candle closes back the other way on more volume than the one before
            H=C[1:]; l60=min(c[1] for c in H[3:]); h60=max(c[2] for c in H[3:]); l3=min(c[1] for c in C[:4]); h3=max(c[2] for c in C[:4]); tol=.12*(h60-l60); g=last[4]>last[3]
            if abs(l3-l60)<=tol and g and last[5]>C[1][5] and C[6][4]-l3>.25*(h60-l60) and .1<up<=.65: S.append(("2 bounce","U",up))
            if abs(h3-h60)<=tol and not g and last[5]>C[1][5] and h3-C[6][4]>.25*(h60-l60) and .1<dn<=.65: S.append(("2 bounce","D",dn))
            # 3 quick scalp: buy the side that just broke the last 15 minutes
            h15=max(c[2] for c in C[1:16]); l15=min(c[1] for c in C[1:16])
            if px>h15 and .1<up<=.65: S.append(("3 breaks 15-minute line","U",up))
            if px<l15 and .1<dn<=.65: S.append(("3 breaks 15-minute line","D",dn))
            for n,s,a in S:
                if n in done: continue
                done.add(n); w=1.0 if (res=="yes")==(s=="U") else 0.0; o={"hold":val(a,w)}
                for g_ in(.10,.20):
                    tp=round(a+g_,2); e=w
                    for u in range(t+60,x,60):
                        if u in q and tp<.99 and (q[u][2] if s=="U" else 1-q[u][3])>=tp: e=tp-fee(tp); break
                    o[f"+{int(g_*100)}c"]=val(a,e)
                T.append((n,x,a,w,o))
mid=sorted(z[1] for z in T)[len(T)//2]; random.seed(3)
for n in sorted({z[0] for z in T}):
    L=[z for z in T if z[0]==n]; print(f"{n}: {len(L)} trades, paid {100*sum(z[2] for z in L)/len(L):.0f}c, right side {100*sum(z[3] for z in L)/len(L):.0f}%")
    for e in("hold","+10c","+20c"):
        r=[z[4][e] for z in L]; g={}
        for z in L: g.setdefault(z[1],[]).append(z[4][e])
        G=[(sum(v),len(v)) for v in g.values()]; b=sorted((lambda q:sum(a for a,_ in q)/sum(k for _,k in q))(random.choices(G,k=len(G))) for _ in range(400)); h=[[z[4][e] for z in L if (z[1]<mid)==k] for k in(True,False)]
        print(f"   {e:5s} green {100*sum(v>0 for v in r)//len(r)}%  per $1 {100*sum(r)/len(r):+.1f}c  95% {100*b[10]:+.0f}..{100*b[389]:+.0f}  halves {100*sum(h[0])/max(1,len(h[0])):+.0f} / {100*sum(h[1])/max(1,len(h[1])):+.0f}")
