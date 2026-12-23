# genera game/js/trackData.js : eje, cotas, anchos, peraltes y relieve
import numpy as np,json,base64,re,sys,os
from scipy.ndimage import gaussian_filter,percentile_filter,minimum_filter,maximum_filter,gaussian_filter1d,map_coordinates
from scipy.spatial import cKDTree
from axis import R
GAME='../../../game/js/';TID={'monza':'it-1922','montecarlo':'mc-1929','silverstone':'gb-1948','spa':'be-1925','suzuka':'jp-1962','interlagos':'br-1940','marinabay':'sg-2008','sakhir':'bh-2002','albertpark':'au-1953','montreal':'ca-1978','zandvoort':'nl-1948','yasmarina':'ae-2009'}
K=json.load(open('k_escala.json'))
F=lambda v,d:(('%.*f'%(d,v)).rstrip('0').rstrip('.') if d else str(int(round(v)))).replace('-0.','-.').lstrip('0') or '0'
def f(v,d):
    s='%.*f'%(d,v);s=s.rstrip('0').rstrip('.') if '.' in s else s
    if s in('-0',''):s='0'
    if s.startswith('0.'):s=s[1:]
    if s.startswith('-0.'):s='-'+s[2:]
    return s
b64=lambda a:base64.b64encode(np.clip(np.round(a),-32768,32767).astype('<i2').tobytes()).decode()
def nz(k):
    D=np.load(f'dem2/{k}.npz' if k!='monza' else 'dem2/monza_tin.npz');h=D['h'].astype(float)
    if k=='silverstone' and np.isnan(h).all():D=np.load('../geo/dem/silverstone.npz');h=D['h'].astype(float)
    return h,float(D['x0']),float(D['z0']),float(D['st'])
def relief(k,P,y):
    h,x0,z0,st=nz(k);n0=np.isnan(h)
    if n0.any():h[n0]=0 if k=='zandvoort' else np.nanmin(h)
    h=np.maximum(h,{'montecarlo':-3,'spa':-999}.get(k,-6))
    if k in('interlagos','sakhir','marinabay','yasmarina'):   # modelos de superficie: apertura para quitar edificios y copas
        w={'interlagos':19,'sakhir':15,'marinabay':61,'yasmarina':51}[k];h=gaussian_filter(maximum_filter(minimum_filter(gaussian_filter(h,1),w),w),w/3)
    elif k=='silverstone':h=gaussian_filter(h,4)
    ST=40 if st<40 else st
    if st<40:h=gaussian_filter(h,ST/st*.38)
    nx=int((h.shape[1]-1)*st//ST)+1;nh=int((h.shape[0]-1)*st//ST)+1;zz,xx=np.meshgrid(np.arange(nh)*ST/st,np.arange(nx)*ST/st,indexing='ij');g=map_coordinates(h,[zz,xx],order=1,mode='nearest')
    if k!='spa':
        # recorte a la caja del trazado + 720 m
        a0=max(0,int((P[:,0].min()-720-x0)//ST));a1=min(nx,int((P[:,0].max()+720-x0)//ST)+2);b0=max(0,int((P[:,1].min()-720-z0)//ST));b1=min(nh,int((P[:,1].max()+720-z0)//ST)+2);g=g[b0:b1,a0:a1];x0+=a0*ST;z0+=b0*ST
    m=y.min();L=np.load(f'dem2/lejos_{k}.npz');l=np.maximum(L['h'],-3 if k!='monza' else -99)
    # el modelo lejano se ajusta en cota al fino (medianas de la zona común)
    lx=L['x0']+np.arange(33)*500;lz=L['z0']+np.arange(33)*500;XX,ZZ=np.meshgrid(lx,lz);i=((ZZ-z0)/ST).round().astype(int);j=((XX-x0)/ST).round().astype(int);o=(i>=0)&(j>=0)&(i<g.shape[0])&(j<g.shape[1]);d=np.median(g[i[o],j[o]]-l[o]);
    if k in('montecarlo','zandvoort'):d=0
    return dict(x0=round(float(x0),1),z0=round(float(z0),1),st=ST,nx=g.shape[1],h=b64((g-m)*10)),dict(x0=round(float(L['x0']),1),z0=round(float(L['z0']),1),st=500,nx=33,h=b64((l+d-m)*10)),g-m
out=[];tot=0
for k in R:
    A=np.load(f'final/{k}.npy');P=A[:,:2];z=np.load(f'alt/{k}.npz');y=z['y'];b=z['b'];n=len(P)
    a=P-np.roll(P,4,0);c=np.roll(P,-4,0)-P;kv=gaussian_filter1d(np.abs(np.arctan2(a[:,0]*c[:,1]-a[:,1]*c[:,0],(a*c).sum(1))/4),5,mode='wrap');kv=np.maximum.reduce([np.roll(kv,s) for s in range(-8,9,4)])
    step=np.clip(np.sqrt(8*.035/np.maximum(kv,1e-6)),3,24);step=np.minimum(step,np.clip(np.sqrt(8*.03/np.maximum(np.abs(np.gradient(np.gradient(y))),1e-6)),8,24)+np.where(kv>.01,-99,0)*0)
    u=np.cumsum(1/step);tot_=int(round(u[-1]));idx=[0]+[int(np.searchsorted(u,q*u[-1]/tot_)) for q in range(1,tot_)]
    rows=[','.join((f(P[i,0]-P[0,0]*0,2),f(P[i,1],2),f(y[i]-y.min(),2),f(A[i,2],1),f(b[i],3))) for i in idx]
    r,l,g=relief(k,P,y);tot+=len(idx)
    out.append(f"  '{TID[k]}': {{ k: {K[k]:.7f}, cota0: {y.min():.1f},\n    p: [{','.join(rows)}],\n    cerca: {{ x0: {r['x0']}, z0: {r['z0']}, st: {r['st']}, nx: {r['nx']}, h: '{r['h']}' }},\n    lejos: {{ x0: {l['x0']}, z0: {l['z0']}, st: 500, nx: 33, h: '{l['h']}' }} }}")
    print(k,len(idx),'pts','relieve',g.shape,g.min().round(1),g.max().round(1))
s='''// GENERADO por tools/trazados/relieve/gen.py — no editar a mano.
// Eje, cotas, ancho y peralte de cada circuito medidos sobre datos reales; relieve del entorno en dos mallas (cerca 40 m, lejos 500 m).
//  p: [x, z, cota, ancho, peralte] por punto (m; peralte = pendiente transversal, + = sube hacia la derecha del piloto)
//  cerca / lejos: alturas en decímetros (int16, base64) sobre la cota más baja de la pista (cota0, m sobre el mar)
//  k: factor con el que se escalaron las coordenadas originales (lo usa el agua definida en tracks.js)
// Ejes: © colaboradores de OpenStreetMap (ODbL). Cotas: AHN (PDOK), IGN RGE ALTI, SPW Wallonie MNT, GSI Japan DEM5A, NRCan HRDEM,
// Geoscience Australia, TINITALY (INGV), Copernicus GLO-30 (ESA) y Terrain Tiles (Mapzen/AWS). Detalle en tools/trazados/FUENTES.txt
export const TRACK_DATA = {
'''+',\n'.join(out)+'\n};\n'
open(GAME+'trackData.js','w').write(s);print(tot,len(s)//1024,'KB')
