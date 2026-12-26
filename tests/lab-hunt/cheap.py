import json,time,urllib.request,urllib.parse,sys,concurrent.futures as F
B="https://api.elections.kalshi.com/trade-api/v2";S="/tmp/claude-0/s/002277451498/scratchpad/"
def g(p,**q):
    for k in range(9):
        try:return json.load(urllib.request.urlopen(urllib.request.Request(B+p+"?"+urllib.parse.urlencode(q),headers={"user-agent":"check"}),timeout=25))
        except urllib.error.HTTPError as e:
            if e.code!=429 and e.code<500:print(e.code,e.read()[:200]);return None
        except Exception:pass
        time.sleep(.6*(k+1))
now=int(time.time());M=[];cur=None
while 1:
    q=dict(series_ticker="KXBTC15M",status="settled",limit=1000,min_close_ts=now-21*86400)
    if cur:q["cursor"]=cur
    r=g("/markets",**q)
    if not r:break
    M+=r["markets"];cur=r.get("cursor")
    if not cur or not r["markets"]:break
M=[m for m in M if m.get("result") in("yes","no")];print("markets",len(M))
from datetime import datetime
for m in M:m["x"]=int(datetime.fromisoformat(m["close_time"].replace("Z","+00:00")).timestamp())
M.sort(key=lambda m:m["x"]);out={}
def ch(ms):
    r=g("/markets/candlesticks",market_tickers=",".join(m["ticker"] for m in ms),start_ts=ms[0]["x"]-960,end_ts=ms[-1]["x"],period_interval=1)
    return r
C=[M[i:i+20] for i in range(0,len(M),20)]
r=ch(C[0]);print(json.dumps(r)[:900])
with F.ThreadPoolExecutor(3) as x:
    for r in x.map(ch,C):
        for m in (r or {}).get("markets",[]):out[m.get("market_ticker") or m.get("ticker")]=m["candlesticks"]
json.dump({"m":[[m["ticker"],m["x"],m["result"]] for m in M],"c":out},open(S+"cheap.json","w"));print("got",len(out))
