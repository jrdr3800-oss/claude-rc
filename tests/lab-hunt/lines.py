# lines.py <dir with m1_*.json>   what price does at a line: 15m high/low and the 1m ceiling/floor. Rules looked for on the older half, scored on the newer half
import json,sys
import numpy as np
S=sys.argv[1];EV=[];CH=[]
def rd(K):  # same rule as round.src.js, with the 24h high/low when there's no swing
    n=len(K);C=K[-1][4];u=np.mean([k[2]-k[1] for k in K[-20:]]);hi=lo=None;mh=max(K[-1][2],K[-2][2]);ml=min(K[-1][1],K[-2][1])
    for i in range(n-3,1,-1):
        x=K[i]
        if hi is None and x[2]>=mh and x[2]>=K[i-1][2] and x[2]>=K[i-2][2] and x[2]-C>=.25*u:hi=x[2]
        if lo is None and x[1]<=ml and x[1]<=K[i-1][1] and x[1]<=K[i-2][1] and C-x[1]>=.25*u:lo=x[1]
        mh=max(mh,x[2]);ml=min(ml,x[1])
        if hi and lo:break
    return hi if hi else max(k[2] for k in K),lo if lo else min(k[1] for k in K),hi is None,lo is None
def cf(H,L,C,u,s): # ceiling (s=1) or floor (s=-1) from the last 60 finished minutes: the nearest price that turned it around, and how many times
    X=H if s>0 else -L;c=C*s;n=len(X);P=[i for i in range(2,n-2) if X[i]>=max(X[i-2:i+3])];best=None
    for i in P[::-1]:
        T=[j for j in P if abs(X[j]-X[i])<=.5*u];lv=np.mean([X[j] for j in T]);a=T[0]
        if lv-c<.0*u:continue
        if best is None or (len(T)>=2 and best[1]<2) or (len(T)>=2)==(best[1]>=2) and lv<best[0]-.01*u:best=(lv,len(T))
    return None if best is None else (best[0]*s,best[1])
for c in("BTC","ETH","SOL","XRP"):
    K=[k for k in json.load(open(f"{S}/m1_{c}.json"))];ix={k[0]:i for i,k in enumerate(K)};A=np.array(K,float) # t l h o c v
    Q={}
    for k in K:
        b=k[0]//900*900
        if b not in Q:Q[b]=[b,k[1],k[2],k[3],k[4]]
        else:q=Q[b];q[1]=min(q[1],k[1]);q[2]=max(q[2],k[2]);q[4]=k[4]
    B=sorted(Q);qi={b:i for i,b in enumerate(B)};mid=(B[0]+B[-1])/2
    for T in B[100:-1]:
        i0=ix.get(T)
        if i0 is None or i0<200 or i0+15>=len(K) or K[i0+14][0]!=T+840 or K[i0-120][0]!=T-7200:continue
        q=[Q[b] for b in B[qi[T]-96:qi[T]]];hi,lo,nh,nl=rd(q);w=A[i0-60:i0];u=(w[-20:,2]-w[-20:,1]).mean();v=w[:,5].mean()
        if not u>0 or not v>0:continue
        tg=A[i0-1,1:5].mean();end=A[i0+14,1:5].mean();R=A[i0:i0+15]
        for m in(2,3,4,5): # choppy start: how much of the walking got anywhere, and how often it crossed the target
            z=R[:m];net=z[-1,4]-z[0,3];path=abs(np.diff(np.r_[z[0,3],z[:,4]])).sum();rng=z[:,2].max()-z[:,1].min();cr=(np.diff(np.sign(np.r_[z[:,4]-tg]))!=0).sum();d=z[-1,4]-tg
            CH.append((T>mid,m,abs(net)/(z[:,2]-z[:,1]).sum() if (z[:,2]-z[:,1]).sum()>0 else 0,cr,abs(d)/u,(end>tg)==(d>0),abs(z[-1,4]-A[i0+14,4])/u,rng/u/m))
        W=A[i0-60:i0];c0=W[-1,4];L=[("15m",1,hi,2 if not nh else 0),("15m",-1,lo,2 if not nl else 0)]
        for s in(1,-1):
            x=cf(W[:,2],W[:,1],c0,u,s)
            if x:L.append(("cf",s,x[0],x[1]))
        for kind,s,lv,taps in L:
            if (c0-lv)*s>0:continue
            for j in range(0,12): # first minute that reaches the line, read when that minute closes
                r=R[j];ext=(r[2] if s>0 else r[1])
                if (ext-lv)*s>=0:
                    cl=(r[4]-lv)*s/u;ov=(ext-lv)*s/u;g=A[i0+j-3:i0+j+1];mo=(r[4]-A[i0+j-3,4])*s/u;h=A[i0+j-60,4];tr=(r[4]-h)*s/u;vol=r[5]/v
                    res=0;
                    F=A[i0+j+1:i0+j+16]
                    for z in F:
                        up=((z[2] if s>0 else z[1])-lv)*s/u;dn=(lv-(z[1] if s>0 else z[2]))*s/u
                        if up>=1.5 and dn>=1.5:res=0;break
                        if up>=1.5:res=1;break
                        if dn>=1.5:res=-1;break
                    nx=(A[i0+j+1,4]-lv)*s/u
                    EV.append((T>mid,kind,s,taps,j,cl,ov,mo,tr,vol,res,nx,(end-r[4])*s/u,T,c,lv,r[4]));break
import pickle;pickle.dump((EV,CH),open(f"{S}/lines.pkl","wb"));print(len(EV),len(CH))
