# perfil de cotas y peralte por metro → alt/<id>.npz (y, b)
import numpy as np,os,sys
from scipy.ndimage import gaussian_filter1d,minimum_filter1d,maximum_filter1d,median_filter,percentile_filter
from scipy.spatial import cKDTree
from prof import smp
from axis import R
G=lambda a,s:gaussian_filter1d(a,s,mode='wrap')
def bridge(h,a,b):
    h=h.copy();n=len(h);i=np.arange(a,b+1);u=(i-a)/(b-a);sa=(h[a]-h[a-25])/25*.3;sb=(h[(b+25)%n]-h[b])/25*.3;L=b-a
    h[i%n]=(2*u**3-3*u**2+1)*h[a]+(u**3-2*u**2+u)*L*sa+(-2*u**3+3*u**2)*h[b%n]+(u**3-u**2)*L*sb;return h
def opened(h,w,s):  # quita copas de árboles y edificios de un modelo de superficie
    lo=percentile_filter(h,12,w,mode='wrap');o=maximum_filter1d(minimum_filter1d(h,w,mode='wrap'),w,mode='wrap');return G(np.minimum(np.maximum(o,lo),h),s)
def alt(k):
    P=np.load(f'final/{k}.npy')[:,:2];n=len(P);fino=f'dem2/{k}.npz';b=np.zeros(n)
    if k=='spa':
        S=np.load('dem2/spa_eje.npz');s=np.arange(len(S['h']))*5;d,i=cKDTree(S['p']).query(P);h=G(S['h'][i],9)
    elif k=='monza':h=G(smp('dem2/monza_tin.npz',P),40)
    elif k=='silverstone':h=G(smp('../geo/dem/silverstone.npz' if np.isnan(np.load(fino)['h']).all() else fino,P),35)
    elif k in('zandvoort','montreal','albertpark'):h=smp(fino,P);m=np.isnan(h);h[m]=np.interp(np.flatnonzero(m),np.flatnonzero(~m),h[~m]);h=G(median_filter(h,31,mode='wrap'),{'albertpark':25}.get(k,9))
    elif k=='suzuka':
        h=median_filter(smp(fino,P),31,mode='wrap')
        for a,q in((70,170),(1745,1840),(4640,4780),(5095,5165)):h=bridge(h,a,q)
        h=G(h,14)
    elif k=='montecarlo':
        h=smp(fino,P);h=median_filter(h,21,mode='wrap');h=bridge(h,1385,1812);h=G(h,11)
    elif k=='interlagos':h=opened(smp(fino,P,1),90,38)
    elif k=='sakhir':h=opened(smp(fino,P,1),70,45)
    else:h=opened(smp(fino,P,1.5),{'marinabay':420,'yasmarina':320}[k],{'marinabay':60,'yasmarina':70}[k])
    f=f'dem2/bank_{k}.npz'
    if os.path.exists(f):
        B=np.load(f);lim=.05 if k=='montecarlo' else .4;q=np.where(np.isnan(B['b'])|(B['r']>(.09 if k=='montecarlo' else .25)),0,B['b']);q=np.clip(q,-lim,lim)
        if k=='montecarlo':q[(B['i']>1380)&(B['i']<2300)]=0
        b=G(np.interp(np.arange(n),B['i'],q,period=n),9)
        if k not in('montecarlo','spa'):c=B['c'];ok=np.isfinite(c)&(B['r']<.25);h=G(median_filter(np.interp(np.arange(n),B['i'][ok],c[ok],period=n),25,mode='wrap'),9)
        if k=='montreal':h=G(bridge(h,2085,2175),6)
    return h,b
PUB={'monza':12.8,'montecarlo':42,'silverstone':11.3,'spa':102.2,'suzuka':40.4,'interlagos':43,'marinabay':5.3,'sakhir':16.9,'albertpark':2.6,'montreal':5.2,'zandvoort':8.9,'yasmarina':10.7}
if __name__=='__main__':
    import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
    fig,ax=plt.subplots(6,2,figsize=(20,22));os.makedirs('alt',exist_ok=True)
    for a,k in zip(ax.ravel(),R):
        h,b=alt(k);np.savez(f'alt/{k}.npz',y=h,b=b);g=(np.roll(h,-5)-np.roll(h,5))/10;kv=np.abs(np.roll(g,-10)-np.roll(g,10))/20
        print(f'{k:12} dif {np.ptp(h):6.1f} (ref. {PUB[k]}) pend max +{g.max()*100:.1f}% {g.min()*100:.1f}%  Rv min {1/kv.max():.0f} m  peralte {b.min()*100:.0f}..{b.max()*100:.0f}% ymin {h.min():.1f}');a.plot(h);a.set_title(k);a.grid()
    plt.tight_layout();plt.savefig('alt.png',dpi=55)
