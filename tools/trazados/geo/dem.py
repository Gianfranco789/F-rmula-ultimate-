import json,math,subprocess,numpy as np,io,os
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
from scipy.ndimage import map_coordinates
R=json.load(open('geo/ref.json'));T={t['id']:t['p'] for t in json.load(open('geo/tr.json'))};Z=15
def tile(x,y):
    f=f'geo/dem/{Z}_{x}_{y}.png'
    if not os.path.exists(f): subprocess.run(['curl','-s','-m','20','-A','Mozilla/5.0','-o',f,f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png'])
    a=np.asarray(Image.open(f).convert('RGB')).astype(float);return a[...,0]*256+a[...,1]+a[...,2]/256-32768
def do(k):
    r=R[k];M=np.array(r['R']);p=np.array(T[k]);M700=900
    x0,z0=p[:,:2].min(0)-M700;x1,z1=p[:,:2].max(0)+M700;st=10
    X,Z_=np.meshgrid(np.arange(x0,x1,st),np.arange(z0,z1,st));g=np.c_[X.ravel(),Z_.ravel()]
    q=r['k']*g@M+np.array(r['T']);lo=q[:,0]/r['mx']+r['lon0'];la=np.radians(-q[:,1]/r['my']+r['lat0'])
    n=2**Z;u=(lo+180)/360*n;v=(1-np.arcsinh(np.tan(la))/math.pi)/2*n
    a,b,c,d=int(u.min()),int(v.min()),int(u.max())+1,int(v.max())+1
    with ThreadPoolExecutor(8) as ex: L=list(ex.map(lambda t:tile(*t),[(x,y) for y in range(b,d) for x in range(a,c)]))
    W=c-a;big=np.vstack([np.hstack(L[i*W:(i+1)*W]) for i in range(d-b)])
    h=map_coordinates(big,[(v-b)*256-.5,(u-a)*256-.5],order=1,mode='nearest').reshape(X.shape)
    np.savez(f'geo/dem/{k}.npz',h=h.astype('f4'),x0=x0,z0=z0,st=st)
    i=((p[:,1]-z0)/st,(p[:,0]-x0)/st);e=map_coordinates(h,i,order=1);return f"{k:12} terreno {h.min():.0f}..{h.max():.0f}  pista desnivel {e.max()-e.min():.1f} (juego {np.ptp(p[:,2]):.1f}) cotas {e.min():.1f}..{e.max():.1f}"
for k in R: print(do(k),flush=True)
