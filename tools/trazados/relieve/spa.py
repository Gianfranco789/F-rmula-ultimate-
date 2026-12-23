import json,subprocess,numpy as np
from concurrent.futures import ThreadPoolExecutor
from edges import base
from axis import R,j2g
p,s,t=base('spa');P=p[::5];lo,la=j2g(R['spa'],P)
def q(i):
    u=f'https://geoservices.wallonie.be/arcgis/rest/services/RELIEF/WALLONIE_MNT_2021_2022/MapServer/identify?geometry={lo[i]:.7f},{la[i]:.7f}&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=1&mapExtent={lo[i]-.002:.5f},{la[i]-.002:.5f},{lo[i]+.002:.5f},{la[i]+.002:.5f}&imageDisplay=800,800,96&returnGeometry=false&f=json'
    for _ in range(3):
        try:return float(json.loads(subprocess.run(['curl','-s','-m','20','-A','Mozilla/5.0',u],capture_output=True).stdout)['results'][0]['attributes']['Stretch.Pixel Value'])
        except Exception:pass
    return float('nan')
with ThreadPoolExecutor(4) as e:h=list(e.map(q,range(len(P))))
h=np.array(h);print(np.isnan(h).sum(),np.nanmin(h),np.nanmax(h));np.savez('dem2/spa_eje.npz',p=P,h=h)
