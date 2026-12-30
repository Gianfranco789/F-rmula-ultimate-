from dem2 import *
k='imola';x0,z0,st,sh,lo,la=grid(k);xs,ys=transform('EPSG:4326','EPSG:32632',lo,la);a,b,c,d=[int(v//10*10) for v in(min(xs)-50,min(ys)-50,max(xs)+50,max(ys)+50)];f='dl/dem_im.tif'
open(f,'wb').write(get(f'https://tinitaly.pi.ingv.it/TINItaly_1_1/wcs?service=WCS&version=1.0.0&request=GetCoverage&coverage=TINItaly_1_1:tinitaly_dem&crs=EPSG:32632&bbox={a},{b},{c},{d}&width={(c-a)//10}&height={(d-b)//10}&format=GeoTIFF'))
with rasterio.open(f) as D:H_=sampler(D,D.read(1).astype(float),D.transform,D.nodata,xs,ys).reshape(sh)
print('tinitaly',np.nanmin(H_),np.nanmax(H_),np.isnan(H_).mean());np.savez('dem2/imola.npz',h=H_.astype('f4'),x0=x0,z0=z0,st=st)
