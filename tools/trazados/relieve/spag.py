import json,subprocess,numpy as np
from concurrent.futures import ThreadPoolExecutor
from axis import R,j2g
P=np.load('final/spa.npy')[:,:2];st=85
x=np.arange(P[:,0].min()-650,P[:,0].max()+650+st,st);z=np.arange(P[:,1].min()-650,P[:,1].max()+650+st,st);X,Z=np.meshgrid(x,z);lo,la=j2g(R['spa'],np.c_[X.ravel(),Z.ravel()])
def q(i):
    u=f'https://geoservices.wallonie.be/arcgis/rest/services/RELIEF/WALLONIE_MNT_2021_2022/MapServer/identify?geometry={lo[i]:.7f},{la[i]:.7f}&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=1&mapExtent={lo[i]-.002:.5f},{la[i]-.002:.5f},{lo[i]+.002:.5f},{la[i]+.002:.5f}&imageDisplay=800,800,96&returnGeometry=false&f=json'
    for _ in range(3):
        try:return float(json.loads(subprocess.run(['curl','-s','-m','20','-A','Mozilla/5.0',u],capture_output=True).stdout)['results'][0]['attributes']['Stretch.Pixel Value'])
        except Exception:pass
    return float('nan')
print(X.shape,flush=True)
with ThreadPoolExecutor(3) as e:h=np.array(list(e.map(q,range(X.size)))).reshape(X.shape)
print(np.isnan(h).sum(),np.nanmin(h),np.nanmax(h));np.savez('dem2/spa.npz',h=h,x0=x[0],z0=z[0],st=st)
