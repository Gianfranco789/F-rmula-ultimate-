import numpy as np,math,subprocess,os
from PIL import Image
from scipy.ndimage import map_coordinates,gaussian_filter
from axis import R,j2g,T
Z=10
def tile(x,y):
    f=f'dl/tt_{Z}_{x}_{y}.png'
    if not os.path.exists(f):subprocess.run(['curl','-s','-m','40','-A','Mozilla/5.0','-o',f,f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png'])
    a=np.asarray(Image.open(f).convert('RGB')).astype(float);return a[...,0]*256+a[...,1]+a[...,2]/256-32768
for k in R:
    P=np.load(f'final/{k}.npy')[:,:2];c=(P.min(0)+P.max(0))/2;st=500;g=np.arange(-16,17)*st;X,Zz=np.meshgrid(c[0]+g,c[1]+g);lo,la=j2g(R[k],np.c_[X.ravel(),Zz.ravel()]);n=2**Z
    tx=(lo+180)/360*n*256-.5;ty=(1-np.arcsinh(np.tan(np.radians(la)))/math.pi)/2*n*256-.5;x0,x1,y0,y1=int(tx.min()//256),int((tx.max()+1)//256),int(ty.min()//256),int((ty.max()+1)//256)
    M=np.vstack([np.hstack([tile(x,y) for x in range(x0,x1+1)]) for y in range(y0,y1+1)]);M=gaussian_filter(M,1.2);h=map_coordinates(M,[ty-y0*256,tx-x0*256],order=1).reshape(X.shape);np.savez(f'dem2/lejos_{k}.npz',h=h,x0=X[0,0],z0=Zz[0,0],st=st);print(k,h.min().round(),h.max().round())
