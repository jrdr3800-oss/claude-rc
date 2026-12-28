import pickle,sys
import numpy as np
EV,CH=pickle.load(open(sys.argv[1]+"/lines.pkl","rb"))
def sh(n,f):
    o=[]
    for half in(0,1):
        X=[e for e in EV if e[0]==half and f(e) and e[10]];k=len(X);o.append(f"{np.mean([e[10]>0 for e in X])*100:.0f}% broke ({k})" if k else "-")
    print(f"{n:58s} old {o[0]:22s} new {o[1]}")
for k in("15m","cf"):
    print("==",k);K=lambda f,k=k:(lambda e:e[1]==k and f(e))
    sh("all touches",K(lambda e:1));sh("up side",K(lambda e:e[2]>0));sh("down side",K(lambda e:e[2]<0))
    for a,b in((-9,-1),(-1,-.5),(-.5,-.2),(-.2,0),(0,.3),(.3,.7),(.7,1.5)):sh(f"  touch minute closed {a}..{b} candles past",K(lambda e:a<=e[5]<b))
    for a,b in((0,1),(1,2),(2,3),(3,4),(4,99)):sh(f"  taps {a}",K(lambda e:a<=e[3]<b))
    for a,b in((0,.7),(.7,1.5),(1.5,3),(3,99)):sh(f"  volume {a}-{b}x, closed inside",K(lambda e:a<=e[9]<b and e[5]<0));sh(f"  volume {a}-{b}x, closed past",K(lambda e:a<=e[9]<b and 0<=e[5]<1.5))
    for a,b in((-9,1),(1,2.5),(2.5,99)):sh(f"  3-min push {a}..{b}, closed inside",K(lambda e:a<=e[7]<b and e[5]<0));sh(f"  3-min push {a}..{b}, closed past",K(lambda e:a<=e[7]<b and 0<=e[5]<1.5))
    for a,b in((-99,-3),(-3,3),(3,99)):sh(f"  hour trend {a}..{b}, closed inside",K(lambda e:a<=e[8]<b and e[5]<0));sh(f"  hour trend {a}..{b}, closed past",K(lambda e:a<=e[8]<b and 0<=e[5]<1.5))
    for a,b in((0,3),(3,7),(7,12)):sh(f"  minute {a}-{b}",K(lambda e:a<=e[4]<b))
print("== choppy start: did the side in front win?")
for m in(3,5):
    for nm,f in(("straight >.5",lambda e:e[2]>.5),(".25-.5",lambda e:.25<e[2]<=.5),("choppy <.25",lambda e:e[2]<=.25),("choppy <.1",lambda e:e[2]<=.1),("crossed target 0x",lambda e:e[3]==0),("1x",lambda e:e[3]==1),("2x+",lambda e:e[3]>=2),("within .5 candle",lambda e:e[4]<.5),("within 1",lambda e:e[4]<1),("1-2",lambda e:1<=e[4]<2),("2-4",lambda e:2<=e[4]<4),("4+",lambda e:e[4]>=4),("1-2 & choppy",lambda e:1<=e[4]<2 and e[2]<=.25),("1-2 & straight",lambda e:1<=e[4]<2 and e[2]>.5),("2-4 & choppy",lambda e:2<=e[4]<4 and e[2]<=.25),("2-4 & straight",lambda e:2<=e[4]<4 and e[2]>.5)):
        r=[]
        for half in(0,1):
            X=[e[5] for e in CH if e[0]==half and e[1]==m and f(e)];r.append(f"{np.mean(X)*100:.0f}% ({len(X)})" if X else "-")
        print(f"min {m} {nm:20s} old {r[0]:14s} new {r[1]}")
