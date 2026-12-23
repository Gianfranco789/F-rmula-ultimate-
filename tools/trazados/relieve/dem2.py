# relieve de alta resolución por circuito: H(lon,lat) → m ; guarda dem2/<id>.npz (malla 5 m, coordenadas del juego, bbox+950 m)
import sys,json,os,math,subprocess,numpy as np,io
import rasterio;from rasterio.warp import transform;from rasterio.io import MemoryFile;from rasterio.windows import from_bounds
from scipy.ndimage import map_coordinates
from PIL import Image
from axis import R,T,j2g
os.environ.setdefault('CURL_CA_BUNDLE','/root/.ccr/ca-bundle.crt');os.environ['GDAL_DISABLE_READDIR_ON_OPEN']='EMPTY_DIR'
def get(u,f=None):
    r=subprocess.run(['curl','-s','-L','-m','110','-A','Mozilla/5.0',u],capture_output=True).stdout
    return r
def grid(k,M=950,st=5):
    p=T[k][:,:2];x=np.arange(p[:,0].min()-M,p[:,0].max()+M,st);z=np.arange(p[:,1].min()-M,p[:,1].max()+M,st);X,Z=np.meshgrid(x,z);lo,la=j2g(R[k],np.c_[X.ravel(),Z.ravel()]);return x[0],z[0],st,X.shape,lo,la
def sampler(ds,A,tr,nod,xs,ys):
    c=[(np.asarray(ys)-tr.f)/tr.e-.5,(np.asarray(xs)-tr.c)/tr.a-.5];B=np.where((A==nod)|(A<-500)|(A>6000)|~np.isfinite(A),np.nan,A);return map_coordinates(B,c,order=1,mode='constant',cval=np.nan)
def wcs_tiles(k,url,epsg,step,lo,la,res):
    xs,ys=transform('EPSG:4326',f'EPSG:{epsg}',lo,la);xs,ys=np.array(xs),np.array(ys);out=np.full(len(xs),np.nan)
    a,b=math.floor(xs.min()/step),math.floor(ys.min()/step);c,d=math.floor(xs.max()/step),math.floor(ys.max()/step)
    for i in range(a,c+1):
        for j in range(b,d+1):
            f=f'dl/dem_{k}_{i}_{j}.tif';x0,y0=i*step,j*step
            if not os.path.exists(f) or os.path.getsize(f)<3000:
                open(f,'wb').write(get(url.format(x0=x0-4,x1=x0+step+4,y0=y0-4,y1=y0+step+4,w=int((step+8)/res))))
            m=(xs>=x0)&(xs<x0+step)&(ys>=y0)&(ys<y0+step)
            try:
                with rasterio.open(f) as D:out[m]=sampler(D,D.read(1).astype(float),D.transform,D.nodata,xs[m],ys[m])
            except Exception as e:print('  mal',f,open(f,'rb').read()[:200])
    return out
def cog(url,lo,la):
    with rasterio.open('/vsicurl/'+url) as D:
        xs,ys=transform('EPSG:4326',D.crs,lo,la);w=from_bounds(min(xs)-60*D.res[0]/D.res[0],min(ys)-60,max(xs)+60,max(ys)+60,D.transform) if D.crs.is_projected else from_bounds(min(xs)-.001,min(ys)-.001,max(xs)+.001,max(ys)+.001,D.transform)
        w=w.round_offsets().round_lengths();A=D.read(1,window=w,boundless=True,fill_value=np.nan).astype(float);return sampler(D,A,D.window_transform(w),D.nodata,xs,ys)
def H(k,lo,la):
    lo,la=np.asarray(lo),np.asarray(la)
    if k=='zandvoort':return wcs_tiles(k,'https://service.pdok.nl/rws/ahn/wcs/v1_0?SERVICE=WCS&VERSION=2.0.1&REQUEST=GetCoverage&COVERAGEID=dtm_05m&FORMAT=image/tiff&SUBSET=x({x0},{x1})&SUBSET=y({y0},{y1})&SCALESIZE=x({w}),y({w})',28992,1000,lo,la,1)
    if k=='silverstone':return wcs_tiles(k,'https://environment.data.gov.uk/spatialdata/lidar-composite-digital-terrain-model-dtm-1m/wcs?service=WCS&version=2.0.1&request=GetCoverage&CoverageId=13787b9a-26a4-4775-8523-806d13af58fc__Lidar_Composite_Elevation_DTM_1m&format=image/tiff&subset=E({x0},{x1})&subset=N({y0},{y1})',27700,1000,lo,la,1)
    if k=='albertpark':return wcs_tiles(k,'https://services.ga.gov.au/gis/services/DEM_LiDAR_5m_2025/MapServer/WCSServer?SERVICE=WCS&VERSION=1.0.0&REQUEST=GetCoverage&COVERAGE=1&CRS=EPSG:28355&RESPONSE_CRS=EPSG:28355&BBOX={x0},{y0},{x1},{y1}&WIDTH={w}&HEIGHT={w}&FORMAT=GeoTIFF',28355,2000,lo,la,5)
    if k=='montreal':return cog('https://canelevation-dem.s3.ca-central-1.amazonaws.com/hrdem-mosaic-1m/9_2-mosaic-1m-dtm.tif',lo,la)
    if k in('interlagos','marinabay','sakhir','yasmarina','monza'):
        N,E=math.floor(la.mean()),math.floor(lo.mean());n=f"Copernicus_DSM_COG_10_{'N' if N>=0 else 'S'}{abs(N):02d}_00_{'E' if E>=0 else 'W'}{abs(E):03d}_00_DEM";return cog(f'https://copernicus-dem-30m.s3.amazonaws.com/{n}/{n}.tif',lo,la)
    if k=='suzuka':
        out=np.full(len(lo),np.nan)
        for Z,L in((15,'dem5a_png'),(15,'dem5b_png'),(14,'dem_png')):
            n=2**Z;tx=(lo+180)/360*n;ty=(1-np.arcsinh(np.tan(np.radians(la)))/math.pi)/2*n;fx,fy=np.floor(tx).astype(int),np.floor(ty).astype(int);B={}
            x0,y0,x1,y1=fx.min(),fy.min(),fx.max(),fy.max();A=np.full(((y1-y0+1)*256,(x1-x0+1)*256),np.nan)
            for x in range(x0,x1+1):
                for y in range(y0,y1+1):
                    f=f'dl/gsi_{L}_{Z}_{x}_{y}.png'
                    if not os.path.exists(f):open(f,'wb').write(get(f'https://cyberjapandata.gsi.go.jp/xyz/{L}/{Z}/{x}/{y}.png'))
                    try:a=np.asarray(Image.open(f).convert('RGB')).astype(float)
                    except Exception:continue
                    v=a[...,0]*65536+a[...,1]*256+a[...,2];v=np.where(v==2**23,np.nan,np.where(v>2**23,v-2**24,v)*.01);A[(y-y0)*256:(y-y0+1)*256,(x-x0)*256:(x-x0+1)*256]=v
            h=map_coordinates(A,[(ty-y0)*256-.5,(tx-x0)*256-.5],order=1,cval=np.nan);out=np.where(np.isnan(out),h,out)
        return out
    if k=='montecarlo':
        out=[]
        for i in range(0,len(lo),3000):
            b=json.dumps(dict(lon='|'.join(f'{v:.6f}' for v in lo[i:i+3000]),lat='|'.join(f'{v:.6f}' for v in la[i:i+3000]),resource='ign_rge_alti_wld',delimiter='|',indent='false',measures='false',zonly='true'))
            open('dl/ign.json','w').write(b)
            for t in range(3):
                r=subprocess.run(['curl','-s','-m','60','-A','Mozilla/5.0','-H','Content-Type: application/json','-d','@dl/ign.json','https://data.geopf.fr/altimetrie/1.0/calcul/alti/rest/elevation.json'],capture_output=True).stdout
                try:e=json.loads(r)['elevations'];break
                except Exception:print('  ign',r[:150]);e=[-99999]*len(lo[i:i+3000])
            out+=e
        o=np.array(out,float);return np.where(o<-500,np.nan,o)
if __name__=='__main__':
    os.makedirs('dem2',exist_ok=True)
    for k in sys.argv[1:]:
        st=10 if k=='montecarlo' else 5
        x0,z0,st,sh,lo,la=grid(k,st=st);h=H(k,lo,la).reshape(sh);D=np.load(f'../geo/dem/{k}.npz')
        print(k,sh,'min %.1f max %.1f nan %.3f'%(np.nanmin(h),np.nanmax(h),np.isnan(h).mean()),flush=True);np.savez(f'dem2/{k}.npz',h=h.astype('f4'),x0=x0,z0=z0,st=st)
