import numpy as np
from scipy.optimize import least_squares
def kv(p,h=4):a=p[h:-h]-p[:-2*h];b=p[2*h:]-p[h:-h];return np.arctan2(a[:,0]*b[:,1]-a[:,1]*b[:,0],(a*b).sum(1))/h
def fix(P,R,ex=1.07):
    # cada horquilla con radio < R se sustituye por la curva más cercana al original que cumple el radio
    P=P.copy();n=len(P)
    for _ in range(10):
        a=P-np.roll(P,4,0);b=np.roll(P,-4,0)-P;k=np.abs(np.arctan2(a[:,0]*b[:,1]-a[:,1]*b[:,0],(a*b).sum(1))/4);i=int(k.argmax())
        if k[i]<=1/R:return P
        w=56;idx=(np.arange(i-w,i+w+1))%n;S=P[idx];m=len(S);fr=slice(10,m-10);km=1/(R*ex)
        def full(v):q=S.copy();q[fr]=v.reshape(-1,2);return q
        def res(v):
            q=full(v);c=kv(q);d=np.hypot(*(q[1:]-q[:-1]).T);return np.r_[.05*(q-S).ravel(),200*np.maximum(0,np.abs(c)-km)/km,30*np.diff(c),.6*(d-d.mean())]
        P[idx]=full(least_squares(res,S[fr].ravel(),max_nfev=14).x)
    return P
