# replay.py <scratch> <db.json>  every call Oshi made, at real Kalshi 1-minute prices: what could a person really have paid, and what did the price already know?
import json,sys,math,numpy as np,urllib.request,concurrent.futures as F,time
S=sys.argv[1]+"/";d=json.load(open(sys.argv[2]));T=[t for t in d["trades"] if t and t.get("pnl") is not None and not t.get("test")]
f=lambda v:float(v) if v not in(None,"") else np.nan;fee=lambda p:.07*p*(1-p)
Z={}
for c in("BTC","ETH","SOL","XRP"):
    D=json.load(open(S+("cheap.json" if c=="BTC" else f"cheap_{c}.json")));res={m[0]:m[2] for m in D["m"]}
    for t in T:
        if t["ticker"] in D["c"]:Z[t["ticker"]]=[D["c"][t["ticker"]],res.get(t["ticker"])]
def get(p):
    for k in range(8):
        try:return json.load(urllib.request.urlopen(urllib.request.Request("https://api.elections.kalshi.com/trade-api/v2/"+p,headers={"user-agent":"check"}),timeout=20))
        except Exception:time.sleep(.6*(k+1))
    return {"markets":[]}
need=sorted({(int(t["closeAt"]),t["ticker"]) for t in T if t["ticker"] not in Z});print("saved",len(Z),"to fetch",len(need),flush=True)
for i in range(0,len(need),20):
    B=need[i:i+20];n=",".join(b[1] for b in B);r={m["ticker"]:m.get("result") for m in get("markets?limit=100&tickers="+n)["markets"]}
    for m in get(f"markets/candlesticks?market_tickers={n}&start_ts={B[0][0]-960}&end_ts={B[-1][0]}&period_interval=1").get("markets",[]):
        k=m.get("market_ticker") or m.get("ticker");Z[k]=[m["candlesticks"],r.get(k)]
json.dump(Z,open(S+"replay_c.json","w"));R=[]
for t in T:
    c,res=Z.get(t["ticker"],([],None))
    if res not in("yes","no"):continue
    up=t["side"]=="UP";x=int(t["closeAt"]);C={k["end_period_ts"]:k for k in c};q={}
    for L in range(0,16):
        k=C.get(x-60*L)
        if k:
            a,b=f(k["yes_ask"]["close_dollars"]),f(k["yes_bid"]["close_dollars"]);q[L]=(a,b) if up else (1-b,1-a)
    L=math.floor((x-t["ts"])/60);bef=q.get(L+1);aft=q.get(L)   # minute that ended before her call / the one she called in
    if not aft or not bef:continue
    R.append(dict(t=t,w=up==(res=="yes"),L=L,q=q,aft=aft,bef=bef,plus=t.get("tier")=="plus"))
print("calls",len(T),"replayed",len(R))
def st(n,L,pay):
    G=[];W=[];P=[]
    for r in L:
        p=pay(r)
        if not(p>.01 and p<.99):continue
        G.append(((1 if r["w"] else 0)-p-fee(p))/p);W.append(r["w"]);P.append(p)
    if len(G)<5:return
    G=np.array(G);print(f"{n:44} n{len(G):4} right {np.mean(W)*100:5.1f}% paid {np.mean(P)*100:5.1f}c  per $1 {G.mean()*100:+6.1f}c +/-{196*G.std()/len(G)**.5:4.1f}")
paper=lambda r:r["t"]["ask"]/100;real=lambda r:r["aft"][0]
for nm,L in(("all",R),("ultimate",[r for r in R if r["plus"]]),("classic",[r for r in R if not r["plus"]])):
    st(nm+": her paper price, held",L,paper);st(nm+": price at end of that minute, held",L,real);st(nm+": that price, only if <= hers+2",[r for r in L if real(r)<=paper(r)+.02],real);st(nm+": price ran away (> hers+2)",[r for r in L if real(r)>paper(r)+.02],real)
print("\nby how sure she says (real price):")
for a,b in((.6,.68),(.68,.74),(.74,.8),(.8,1.01)):st(f"p {a}-{b}",[r for r in R if a<=r["t"]["p"]<b],real)
print("by price really paid")
for a,b in((0,.5),(.5,.6),(.6,.7),(.7,.8),(.8,.97)):st(f"paid {a}-{b}",[r for r in R if a<=real(r)<b],real)
print("by flags")
for k in("snipe","lock","calm","agree","cloud","plus"):
    st(k+"=1",[r for r in R if r["t"].get(k)],real);st(k+"=0",[r for r in R if not r["t"].get(k)],real)
half=sorted(r["t"]["closeAt"] for r in R)[len(R)//2]
st("first half",[r for r in R if r["t"]["closeAt"]<half],real);st("second half",[r for r in R if r["t"]["closeAt"]>=half],real)
