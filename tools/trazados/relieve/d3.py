from dem2 import *
import sys
k='albertpark';x0,z0,st,sh,lo,la=grid(k)
a,b,c,d=min(lo)-.001,min(la)-.001,max(lo)+.001,max(la)+.001;w=int((c-a)/5.5e-5);h=int((d-b)/5.16e-5);f='dl/dem_ap.tif'
open(f,'wb').write(get(f'https://services.ga.gov.au/gis/services/DEM_LiDAR_5m_2025/MapServer/WCSServer?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=1&CRS=EPSG:4283&RESPONSE_CRS=EPSG:4283&BBOX={a},{b},{c},{d}&WIDTH={w}&HEIGHT={h}&FORMAT=GeoTIFF'))
with rasterio.open(f) as D:H_=sampler(D,D.read(1).astype(float),D.transform,D.nodata,lo,la).reshape(sh)
print(k,np.nanmin(H_),np.nanmax(H_),np.isnan(H_).mean());np.savez(f'dem2/{k}.npz',h=H_.astype('f4'),x0=x0,z0=z0,st=st)
k='monza';x0,z0,st,sh,lo,la=grid(k);xs,ys=transform('EPSG:4326','EPSG:32632',lo,la);a,b,c,d=[int(v//10*10) for v in(min(xs)-50,min(ys)-50,max(xs)+50,max(ys)+50)];f='dl/dem_mz.tif'
open(f,'wb').write(get(f'https://tinitaly.pi.ingv.it/TINItaly_1_1/wcs?service=WCS&version=1.0.0&request=GetCoverage&coverage=TINItaly_1_1:tinitaly_dem&crs=EPSG:32632&bbox={a},{b},{c},{d}&width={(c-a)//10}&height={(d-b)//10}&format=GeoTIFF'))
try:
    with rasterio.open(f) as D:H_=sampler(D,D.read(1).astype(float),D.transform,D.nodata,xs,ys).reshape(sh)
    print(k,np.nanmin(H_),np.nanmax(H_),np.isnan(H_).mean());np.savez('dem2/monza_tin.npz',h=H_.astype('f4'),x0=x0,z0=z0,st=st)
except Exception as e:print(e,open(f,'rb').read()[:400])
