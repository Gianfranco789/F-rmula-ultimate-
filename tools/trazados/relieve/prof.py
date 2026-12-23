import numpy as np,json,os
from scipy.ndimage import map_coordinates,gaussian_filter1d,gaussian_filter
from scipy.spatial import cKDTree
from axis import R
import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as plt
def smp(f,P,sg=0):
    D=np.load(f,allow_pickle=True);h=D['h'].astype(float);st=float(D['st']);
    if sg:h=gaussian_filter(np.where(np.isnan(h),0,h),sg)/np.maximum(gaussian_filter((~np.isnan(h)).astype(float),sg),1e-3)
    return map_coordinates(h,[(P[:,1]-D['z0'])/st,(P[:,0]-D['x0'])/st],order=1,mode='nearest')
if __name__=='__main__':
    fig,ax=plt.subplots(6,2,figsize=(20,24))
    for a,k in zip(ax.ravel(),R):
        P=np.load(f'final/{k}.npy')[:,:2]
        for n,f in(('TT',f'../geo/dem/{k}.npz'),('fino',f'dem2/{k}.npz'),('tin','dem2/monza_tin.npz')):
            if os.path.exists(f) and (n!='tin' or k=='monza'):
                h=smp(f,P);print(k,n,'%.1f..%.1f = %.1f'%(np.nanmin(h),np.nanmax(h),np.ptp(h[~np.isnan(h)]) if (~np.isnan(h)).any() else 0),'nan',np.isnan(h).sum());a.plot(h,lw=1,label=n)
        if k=='spa':
            S=np.load('dem2/spa_eje.npz');d,i=cKDTree(S['p']).query(P);a.plot(S['h'][i],lw=1,label='MNT 50cm')
        a.set_title(k);a.legend();a.grid()
    plt.tight_layout();plt.savefig('prof.png',dpi=60)
