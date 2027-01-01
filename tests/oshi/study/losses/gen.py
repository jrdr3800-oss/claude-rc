import json,random,sys,time
C=json.load(open('candles.json')); fee=lambda p:.07*p*(1-p); net=lambda b:(lambda p:p-fee(p))(max(.1,b)/100)
km=json.load(open('../road/km.json')); M={"JAN":1,"FEB":2,"MAR":3,"APR":4,"MAY":5,"JUN":6,"JUL":7,"AUG":8,"SEP":9,"OCT":10,"NOV":11,"DEC":12}; import calendar
def close(tk):
    s=tk.split('-')[1]; return calendar.timegm((2000+int(s[:2]),M[s[2:5]],int(s[5:7]),int(s[7:9]),int(s[9:11]),0))+18000
def outcome(tk):
    k=C[tk]['k']; x=[y for y in k if y[0]<close(tk)+1]
    if not x: return None
    a=x[-1]; p=[y for y in x if y[0]<close(tk)-1]; b,s=a[4],a[8]
    if b>=90: return 1
    if 0<s<=10: return 0
    return None
same=dif=0
for tk,v in km.items():
    if tk in C:
        o=outcome(tk)
        if o is not None: same+=(o==(v[4]=='yes')); dif+=(o!=(v[4]=='yes'))
print('outcome read from the last price: right',same,'wrong',dif)
Y={}
for tk in C:
    o=km[tk][4]=='yes' if tk in km and km[tk][4] in('yes','no') else outcome(tk)
    if o is not None: Y[tk]=int(o)
print('rounds with a result',len(Y),'of',len(C))
def side(k,up): return {x[0]:([x[1],x[2],x[3],x[4],x[8]] if up else [100-x[5],100-x[7],100-x[6],100-x[8],100-x[4]]) for x in k}   # open high low close of the selling price, and the buying price at the close
S=[]
for tk,y in Y.items():
    E=close(tk); k=C[tk]['k']
    for L in(6,5,4):
        for up in(1,0):
            q=side(k,up); e=E-60*L
            if e not in q: continue
            b,a=q[e][3],q[e][4]
            if not(40<=a<=69) or a-b>3: continue
            S.append((E,a,[q[x] for x in range(e+60,E-1,60) if x in q],y==up,L,tk))
def val(s,stop=None,hold=1,tp=None,slip=1):
    E,a,P,w,L,tk=s; c=a/100; cost=c+fee(c)
    for o,h,l,cl,_ in P:
        if stop is not None and l<=a-stop: return (net(min(a-stop,o)-slip)-cost)/cost
        if tp is not None and h>=min(97,a+tp): return (net(min(97,a+tp))-cost)/cost
    return (float(w)-cost)/cost
def ci(X,r):
    g={}
    for s,x in zip(X,r): z=g.setdefault(s[0],[0,0]); z[0]+=x; z[1]+=1
    R=list(g.values()); random.seed(4); B=[]
    for _ in range(400):
        q=random.choices(R,k=len(R)); B.append(sum(a for a,_ in q)/sum(n for _,n in q))
    B.sort(); return 100*B[10],100*B[389]
def line(n,X,**k):
    r=[val(s,**k) for s in X]; q=ci(X,r); W=[x for x in r if x>0]; Lo=[x for x in r if x<=0]; print('%-34s n=%5d green %2.0f%% win %+3.0f loss %+4.0f | per $1 %+5.1f (%+.1f to %+.1f)'%(n,len(r),100*len(W)/len(r),100*sum(W)/max(1,len(W)),100*sum(Lo)/max(1,len(Lo)),100*sum(r)/len(r),*q))
print('\nany buy at 40-69¢ with 6, 5 or 4 minutes left'); line('hold to the end',S)
for x in(10,15,20,25,30): line('out at %d¢ down'%x,S,stop=x)
for x in(10,15,20): line('cash out at +%d¢'%x,S,tp=x)
for x in(15,20): line('cash out +15, out at %d¢ down'%x,S,tp=15,stop=x)
print(); [line('hold, paid %d-%d¢'%(a,b-1),[s for s in S if a<=s[1]<b]) for a,b in((40,50),(50,55),(55,60),(60,65),(65,70))]
