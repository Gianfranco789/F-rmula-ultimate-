import sys;from dem2 import *
from scipy.ndimage import gaussian_filter1d
def lat(k,F,st=2):
    A=np.load(f'final/{k}.npy');P=A[:,:2];t=np.roll(P,-3,0)-np.roll(P,3,0);t/=np.hypot(*t.T)[:,None];s=np.c_[-t[:,1],t[:,0]];ii=np.arange(0,len(P),st);fr=np.linspace(-.42,.42,7);Q=np.concatenate([P[ii]+s[ii]*(A[ii,2]*f)[:,None] for f in fr]);lo,la=j2g(R[k],Q);h=H(k,lo,la).reshape(7,-1);L=fr[:,None]*A[ii,2];b=np.full(len(ii),np.nan);r=b.copy();c=b.copy()
    for j in range(len(ii)):
        m=np.isfinite(h[:,j])
        if m.sum()>=5:q=np.polyfit(L[m,j],h[m,j],1);b[j]=q[0];c[j]=q[1];r[j]=np.std(h[m,j]-np.polyval(q,L[m,j]))
    np.savez(f'dem2/bank_{k}.npz',i=ii,b=b,r=r,c=c);return ii,b,r,c
for k in sys.argv[1:]:
    ii,b,r,c=lat(k,None);bb=np.where(np.isnan(b)|(r>.25),0,b);g=gaussian_filter1d(bb,5,mode='wrap');print(k,'nan',np.isnan(b).sum(),'res med %.3f'%np.nanmedian(r))
    print(' '.join(f'{ii[j]}:{g[j]*100:.0f}' for j in range(0,len(ii),20)))
    p=[j for j in range(len(g)) if abs(g[j])==np.abs(g[max(0,j-25):j+26]).max() and abs(g[j])>.05];print('  picos %',[(int(ii[j]),round(float(g[j]*100),1)) for j in p])
