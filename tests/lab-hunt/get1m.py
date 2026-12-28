# get1m.py <out dir> <days>   Coinbase one-minute candles for the four coins, oldest first
import json,sys,time,urllib.request,concurrent.futures as F
O,D=sys.argv[1],int(sys.argv[2]);iso=lambda t:time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime(t));N=int(time.time()//86400*86400)
def g(j):
    c,a=j
    for k in range(12):
        try:return c,json.load(urllib.request.urlopen(urllib.request.Request(f"https://api.exchange.coinbase.com/products/{c}-USD/candles?granularity=60&start={iso(a)}&end={iso(a+17940)}",headers={"user-agent":"check"}),timeout=20))
        except Exception:time.sleep(.4+k*.4)
    return c,[]
J=[(c,a) for c in("BTC","ETH","SOL","XRP") for a in range(N-D*86400,N,18000)];R={}
with F.ThreadPoolExecutor(6) as x:
    for c,r in x.map(g,J):R.setdefault(c,{}).update({k[0]:k for k in r})
for c in R:
    L=[R[c][t] for t in sorted(R[c])];json.dump(L,open(f"{O}/m1_{c}.json","w"));print(c,len(L),"of",D*1440)
