import json,sys,bisect
from collections import defaultdict
K=defaultdict(list);P=defaultdict(list);B=defaultdict(dict)
for l in open(sys.argv[1]):
    try:o=json.loads(l)
    except: continue
    k=(o['c'],o['w'])
    if o['s']=='k':K[k].append(o)
    elif o['s']=='p':P[k].append(o)
    elif o['pt']:B[k][o['pt']]=o
fk=lambda p:0.07*p*(1-p)
def near(T,t,mx):
    i=bisect.bisect_left(T,t);c=[j for j in(i-1,i) if 0<=j<len(T)]
    if not c:return None
    j=min(c,key=lambda j:abs(T[j]-t));return j if abs(T[j]-t)<=mx else None
def edges(x,b,a,th):
    # x: Kalshi book, b/a: Polymarket YES bid/ask -> (UP on Kalshi + DOWN on Polymarket, the other way)
    fp=lambda p:th*p*(1-p);e=[None,None]
    if x['n'] and b:ya=1-x['n'][0][0];e[0]=1-(ya+1-b+fk(ya)+fp(b))
    if x['y'] and a:na=1-x['y'][0][0];e[1]=1-(na+a+fk(na)+fp(a))
    return e
RO=sorted({k[1] for k in K if k in P});print('rounds seen',len(RO),'minutes %.0f'%((max(x['b'] for L in K.values() for x in L)-min(x['b'] for L in K.values() for x in L))/6e4))
g=defaultdict(list)
for k,V in B.items():
    L=P[k];T=[x['b'] for x in L]
    for pt,o in V.items():
        if not(o['bid'] and o['ask']):continue
        for lag in range(-3000,6001,1000):
            j=near(T,pt+lag,800)
            if j is not None and L[j]['bid'] and L[j]['ask']: g[lag].append(abs(L[j]['bid']+L[j]['ask']-o['bid'][0][0]-o['ask'][0][0])/2)
print('freshness: gap between the live quote and the stamped book, by delay in s',{k//1000:'%.2f¢ (%d)'%(100*sum(v)/len(v),len(v)) for k,v in sorted(g.items())})
for th in(0.0695,0.095):
    tot=[0]*6;ep=0;held=0;money=0;st=[0]*4;best=-9;rows=[]
    for k in K:
        if k[0]=='XRP' or k not in P:continue
        KT=[x['b'] for x in K[k]];PT=[x['b'] for x in P[k]];last=[-1e18,-1e18]
        for x in P[k]:
            j=near(KT,x['b'],700)
            if j is None:continue
            e=edges(K[k][j],x['bid'],x['ask'],th);m=max([y for y in e if y is not None],default=None)
            if m is None:continue
            tot[0]+=1;tot[1]+=m>0;tot[2]+=m>.01;tot[3]+=m>.02;best=max(best,m)
            for d in(0,1):
                if e[d] is not None and e[d]>.005:
                    if x['b']-last[d]>8000:
                        ep+=1;t2=x['b']+1000;a=bisect.bisect_left(PT,t2);b=bisect.bisect_left(KT,t2)
                        if a<len(PT) and b<len(KT):
                            z=edges(K[k][b],P[k][a]['bid'],P[k][a]['ask'],th)[d];z=-9 if z is None else z
                            held+=z>0;rows.append((k[0],round((k[1]+900)-x['b']/1e3),round(100*e[d],1),round(100*z,1)))
                    last[d]=x['b']
        for pt,o in B[k].items():
            j=near(KT,pt,700)
            if j is None:continue
            e=edges(K[k][j],o['bid'][0][0] if o['bid'] else None,o['ask'][0][0] if o['ask'] else None,th);m=max([y for y in e if y is not None],default=None)
            if m is None:continue
            st[0]+=1;st[1]+=m>0;st[2]+=m>.01
    print(f'\nPolymarket fee {th}: live looks {tot[0]}, both sides under $1 {tot[1]} ({100*tot[1]/max(1,tot[0]):.1f}%), by over 1¢ {tot[2]}, over 2¢ {tot[3]}, best {100*best:.1f}¢ | stamped books {st[0]}: under $1 {st[1]}, over 1¢ {st[2]}');print(' separate chances',ep,'still there ~1 s later',held,'sum if bought then, 1 each: %.1f¢'%sum(r[3] for r in rows if r[3]>-900));print(' ',rows[:14])
# cheaper app for one normal buy
sv=[];n=0
for k in K:
    if k[0]=='XRP' or k not in P:continue
    KT=[x['b'] for x in K[k]]
    for x in P[k]:
        j=near(KT,x['b'],700)
        if j is None or not x['bid'] or not x['ask']:continue
        y=K[k][j]
        for ka,pa in((1-y['n'][0][0] if y['n'] else None,x['ask']),(1-y['y'][0][0] if y['y'] else None,1-x['bid'])):
            if ka and .3<=ka<=.85:a=ka+fk(ka);b=pa+.0695*pa*(1-pa);sv.append(max(0,a-b));n+=b<a-1e-9
if sv:print('\nsame call, cheaper app: Polymarket cheaper %.0f%% of looks, average saving over Kalshi alone %.2f¢'%(100*n/len(sv),100*sum(sv)/len(sv)),len(sv))
# who moves first
import math
cc=defaultdict(list)
for k in K:
    if k not in P or len(P[k])<60:continue
    t0=max(K[k][0]['b'],P[k][0]['b'])//1000+1;t1=min(K[k][-1]['b'],P[k][-1]['b'])//1000
    def ser(L,f):
        o=[];i=0;v=None
        for t in range(t0,t1):
            while i<len(L) and L[i]['b']<=t*1000:
                z=f(L[i]);v=z if z is not None else v;i+=1
            o.append(v)
        return o
    a=ser(K[k],lambda x:(x['y'][0][0]+1-x['n'][0][0])/2 if x['y'] and x['n'] else None);b=ser(P[k],lambda x:(x['bid']+x['ask'])/2 if x['bid'] and x['ask'] else None)
    for lag in range(-6,7):
        for i in range(8,len(a)-8):
            q=[a[i],a[i-2],b[i+lag],b[i+lag-2]]
            if None not in q:cc[lag].append((q[0]-q[1],q[2]-q[3]))
def co(v):
    n=len(v);mx=sum(x for x,_ in v)/n;my=sum(y for _,y in v)/n;sx=sum((x-mx)**2 for x,_ in v);sy=sum((y-my)**2 for _,y in v);return sum((x-mx)*(y-my) for x,y in v)/math.sqrt(sx*sy) if sx and sy else 0
print('\nwho moves first (+ = Polymarket follows Kalshi by that many seconds)',{l:round(co(v),2) for l,v in sorted(cc.items()) if len(v)>100})
