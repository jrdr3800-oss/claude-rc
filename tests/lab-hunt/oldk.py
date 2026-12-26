import json,time,sys,urllib.request,urllib.parse,concurrent.futures as F
from datetime import datetime
c=sys.argv[1];B="https://api.elections.kalshi.com/trade-api/v2";S="/tmp/claude-0/s/002277451498/scratchpad/old/"
def g(p,**q):
    for k in range(12):
        try:return json.load(urllib.request.urlopen(urllib.request.Request(B+p+"?"+urllib.parse.urlencode(q),headers={"user-agent":"check"}),timeout=25))
        except urllib.error.HTTPError as e:
            if e.code!=429 and e.code<500:print(c,e.code,e.read()[:150]);return None
        except Exception:pass
        time.sleep(.5*(k+1))
end=json.load(open("/tmp/claude-0/s/002277451498/scratchpad/cheap.json"))["m"][0][1]-1;M=[];cur=None
while 1:
    q=dict(series_ticker=f"KX{c}15M",status="settled",limit=1000,min_close_ts=end-42*86400,max_close_ts=end)
    if cur:q["cursor"]=cur
    r=g("/markets",**q)
    if not r:break
    M+=r["markets"];cur=r.get("cursor")
    if not cur or not r["markets"]:break
M=[m for m in M if m.get("result") in("yes","no")]
for m in M:m["x"]=int(datetime.fromisoformat(m["close_time"].replace("Z","+00:00")).timestamp())
M.sort(key=lambda m:m["x"]);print(c,"markets",len(M),flush=True);out={}
C=[M[i:i+20] for i in range(0,len(M),20)]
with F.ThreadPoolExecutor(2) as x:
    for r in x.map(lambda ms:g("/markets/candlesticks",market_tickers=",".join(m["ticker"] for m in ms),start_ts=ms[0]["x"]-960,end_ts=ms[-1]["x"],period_interval=1),C):
        for m in (r or {}).get("markets",[]):out[m.get("market_ticker") or m.get("ticker")]=m["candlesticks"]
json.dump({"m":[[m["ticker"],m["x"],m["result"]] for m in M],"c":out},open(S+("cheap.json" if c=="BTC" else f"cheap_{c}.json"),"w"));print(c,"got",len(out),"first",datetime.fromtimestamp(M[0]["x"]).isoformat() if M else None)
