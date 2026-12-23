import json,sys,numpy as np
sys.path.insert(0,'/home/user/formula-ultimate/apex-gp/tools/trazados')
from regenerar import ID,rs,cat,cum
from scipy.spatial import cKDTree
G={f['properties']['id']:f for f in json.load(open('trz/c.geojson'))['features']};O={}
for t in json.load(open('geo/tr.json')):
    c=np.array(G[ID[t['id']]]['geometry']['coordinates'])[:,:2];lat0,lon0=c[:,1].mean(),c[:,0].mean()
    f=np.radians(lat0);my=111132.92-559.82*np.cos(2*f);mx=111412.84*np.cos(f)-93.5*np.cos(3*f)
    A=np.c_[(c[:,0]-lon0)*mx,-(c[:,1]-lat0)*my]
    if np.hypot(*(A[0]-A[-1]))<2:A=A[:-1]
    A=cat(A);g=np.array(t['p'])[:,:2];g=cat(g);kd=cKDTree(A);best=None
    for a0 in range(0,360,10):
        a=np.radians(a0);R=np.array([[np.cos(a),np.sin(a)],[-np.sin(a),np.cos(a)]]);T=A.mean(0)-(g@R).mean(0);k=1
        for it in range(40):
            q=k*g@R+T;d,i=kd.query(q)
            if it==12 and d.mean()>120:break
            x=g-g.mean(0);y=A[i]-A[i].mean(0);U,s,V=np.linalg.svd(x.T@y);D=np.diag([1,np.sign(np.linalg.det(U@V))]);R=U@D@V;k=(s*np.diag(D)).sum()/(x**2).sum();T=A[i].mean(0)-k*g.mean(0)@R
        if best is None or d.mean()<best[0]:best=(d.mean(),d.max(),k,R,T)
    e,m,k,R,T=best;q=k*g@R+T;lo=q[:,0]/mx+lon0;la=-q[:,1]/my+lat0
    O[t['id']]=dict(lat0=lat0,lon0=lon0,mx=mx,my=my,k=k,R=R.tolist(),T=T.tolist(),bbox=[la.min(),lo.min(),la.max(),lo.max()])
    print(f"{t['id']:12} err med {e:.2f} max {m:.1f} k={k:.4f} giro {np.degrees(np.arctan2(R[0,1],R[0,0])):.1f}")
json.dump(O,open('geo/ref.json','w'))
