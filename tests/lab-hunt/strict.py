# strict.py: runs replay.py's data, then asks if Oshi's confidence adds anything to Kalshi's price, and scores a few fixed strict rules on early/late halves.
import sys,io,contextlib,os
b=io.StringIO()
with contextlib.redirect_stdout(b):exec(open(os.path.join(os.path.dirname(os.path.abspath(__file__)),"replay.py")).read())
lg=lambda p:np.log(p/(1-p));R=[r for r in R if .02<r["aft"][0]<.98 and .01<r["aft"][1]];R.sort(key=lambda r:r["t"]["closeAt"])
m=np.array([(r["aft"][0]+r["aft"][1])/2 for r in R]).clip(.02,.98);p=np.array([r["t"]["p"] for r in R]).clip(.02,.98);y=np.array([float(r["w"]) for r in R]);n=len(R);h=n//2
def fit(F,off,Y):
    w=np.zeros(F.shape[1])
    for _ in range(30):
        q=1/(1+np.exp(-(off+F@w)));H=(F*(q*(1-q))[:,None]).T@F+1e-6*np.eye(len(w));w+=np.linalg.solve(H,F.T@(Y-q))
    return w,np.sqrt(np.diag(np.linalg.inv(H)))
F=np.stack([np.ones(n),lg(p)-lg(m)],1);w,se=fit(F,lg(m),y);print("n",n,"extra weight on her opinion beyond the price: %.2f +/- %.2f (0 = adds nothing, 1 = trust her fully); shift %.2f +/- %.2f"%(w[1],1.96*se[1],w[0],1.96*se[0]))
bs=lambda q:np.mean((q-y)**2);print("miss score (lower better): her",round(bs(p),4),"Kalshi price",round(bs(m),4))
w1,_=fit(F[:h],lg(m[:h]),y[:h]);cal=1/(1+np.exp(-(lg(m)+F@w1)));print("learned on the first half, late half: corrected",round(np.mean((cal[h:]-y[h:])**2),4),"price",round(np.mean((m[h:]-y[h:])**2),4))
def exitpnl(r,cash):
    a=r["aft"][0];
    if cash:
        for M in range(r["L"]-1,0,-1):
            q=r["q"].get(M)
            if q and q[1]>=cash:return (q[1]-a-fee(a)-fee(q[1]))/a
    return ((1 if r["w"] else 0)-a-fee(a))/a
def show(nm,sel):
    for ex,c in(("hold",0),("cash at 90",.9),("cash at 95",.95)):
        o=[]
        for a,b in((0,h),(h,n)):
            g=np.array([exitpnl(R[i],c) for i in range(a,b) if sel(i)]);o.append(f"n{len(g):3} {g.mean()*100:+6.1f}c +/-{196*g.std()/max(1,len(g))**.5:4.1f} won{(g>0).mean()*100:3.0f}%" if len(g)>4 else f"n{len(g)} too few")
        print(f"{nm:42} {ex:11} early {o[0]} | late {o[1]}")
A=lambda i:R[i]["aft"][0]
show("every call, price a person gets",lambda i:1);show("ultimate",lambda i:R[i]["plus"]);show("price 60-90c",lambda i:.6<=A(i)<=.9);show("60-90c and her edge still > 0 after fees",lambda i:.6<=A(i)<=.9 and p[i]-A(i)-fee(A(i))>0);show("60-90c, price moving her way first",lambda i:.6<=A(i)<=.9 and A(i)>R[i]["bef"][0]+.05);show("60-90c, 2 or more minutes later still ahead",lambda i:.6<=A(i)<=.9 and R[i]["bef"][0]>=.6);show("corrected odds beat price by 3c+fee",lambda i:cal[i]-A(i)-fee(A(i))>.03)
print("\nneighbours of the one rule that held up (a real effect should not depend on exact numbers)")
J=lambda i:A(i)-R[i]["bef"][0]
for lo,hi in((.55,.85),(.6,.85),(.6,.9),(.65,.9),(.7,.9)):
    for j in(.03,.05,.08):show(f"{lo*100:.0f}-{hi*100:.0f}c, jumped {j*100:.0f}c+",lambda i:lo<=A(i)<=hi and J(i)>=j)
show("Ultimate only, 60-90, 5c+",lambda i:R[i]["plus"] and .6<=A(i)<=.9 and J(i)>=.05)
show("Classic only, 60-90, 5c+",lambda i:not R[i]["plus"] and .6<=A(i)<=.9 and J(i)>=.05)
