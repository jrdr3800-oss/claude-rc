import json,sys,time,urllib.request,concurrent.futures as F
from datetime import datetime,timezone
c=sys.argv[1];D=sys.argv[2];end=int(time.time())//300*300;iso=lambda t:datetime.fromtimestamp(t,timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
def g(a):
    for k in range(8):
        try:return json.load(urllib.request.urlopen(urllib.request.Request(f"https://api.exchange.coinbase.com/products/{c}-USD/candles?granularity=300&start={iso(a)}&end={iso(a+299*300)}",headers={"user-agent":"check"}),timeout=20))
        except Exception:time.sleep(.5*(k+1))
    return []
with F.ThreadPoolExecutor(2) as x:R={r[0]:r for q in x.map(g,range(end-180*86400,end,90000)) for r in q}
json.dump(sorted(R.values()),open(f"{D}/{c}.json","w"));print(c,len(R),"of",180*288)
