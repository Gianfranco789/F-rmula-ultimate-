# copas de árbol en la vista aérea a menos de 130 m del eje → nodos natural=tree
import json,numpy as np
from PIL import Image
from scipy.ndimage import uniform_filter,gaussian_filter,maximum_filter
from scipy.spatial import cKDTree
from strip import sample
P=np.load('final/imola.npy')[:,:2];r=json.load(open('../geo/ref.json'))['imola'];st=1.;D=130
x0,z0=P.min(0)-D;x1,z1=P.max(0)+D;nx,nz=int(x1-x0),int(z1-z0);T=cKDTree(P);W=np.load('final/imola.npy')[:,2];M=np.zeros((nz,nx,3))
for j in range(0,nz,200):
    X,Z=np.meshgrid(x0+np.arange(nx),z0+np.arange(j,min(j+200,nz)));M[j:j+200]=sample('imola',np.stack([X,Z],-1),(18,'w'))
R,G,B=[uniform_filter(M[...,k],3) for k in range(3)];L=(R+G+B)/3
sd=np.sqrt(np.maximum(0,uniform_filter(L*L,11)-uniform_filter(L,11)**2));v=(L<66)&(G>R*1.04)&(G>B*.98)&(sd>9);v=uniform_filter(v.astype(float),5)
X,Z=np.meshgrid(x0+np.arange(nx),z0+np.arange(nz));d,i=T.query(np.c_[X.ravel(),Z.ravel()]);d=d.reshape(X.shape);ok=(d<D)&(d>W[i].reshape(X.shape)/2+7)
c=gaussian_filter(v,2.4)+np.random.default_rng(1).random(v.shape)*1e-6;p=(c==maximum_filter(c,7))&(c>.45)&ok&(v>.4);jz,ix=np.nonzero(p);q=np.c_[x0+ix,z0+jz];print(len(q),v[ok].mean())
I=np.clip(M,0,255).astype('u1').copy()
for a,b in zip(jz,ix):I[max(0,a-1):a+2,max(0,b-1):b+2]=(255,60,220)
Image.fromarray(I[::1,::1]).resize((1500,int(1500*nz/nx))).save('arb.jpg',quality=85)
f='../ent/imola.json';J=json.load(open(f));J['elements']=[e for e in J['elements'] if e['id']<9e14]
for n,(x,z) in enumerate(q):J['elements'].append(dict(type='node',id=int(9e14+n),lat=r['lat0']-z*r['k']/r['my'],lon=r['lon0']+x*r['k']/r['mx'],tags=dict(natural='tree')))
json.dump(J,open(f,'w'))
