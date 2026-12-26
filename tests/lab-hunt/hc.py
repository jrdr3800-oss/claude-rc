import json,time,urllib.request,concurrent.futures as F
S="/tmp/claude-0/s/002277451498/scratchpad/hc/";now=int(time.time())//3600*3600
def one(a):
    c,g,e=a;st=time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime(e-300*g));en=time.strftime("%Y-%m-%dT%H:%M:%SZ",time.gmtime(e-g))
    for k in range(7):
        try:return c,g,json.load(urllib.request.urlopen(urllib.request.Request(f"https://api.exchange.coinbase.com/products/{c}-USD/candles?granularity={g}&start={st}&end={en}",headers={"user-agent":"check"}),timeout=20))
        except Exception:time.sleep(.5+k)
    return c,g,[]
J=[(c,g,now-i*300*g) for c in("BTC","ETH","SOL","XRP") for g,d in((60,21),(300,60),(900,120)) for i in range(int(d*86400/(300*g))+1)]
R={}
with F.ThreadPoolExecutor(5) as x:
    for c,g,r in x.map(one,J):
        for q in r:R.setdefault((c,g),{})[q[0]]=q
for (c,g),v in R.items():json.dump([v[t] for t in sorted(v)],open(f"{S}{c}_{g}.json","w"));print(c,g,len(v))
