# mide bordes del asfalto en la imagen aérea respecto al eje OSM (metro 0 = línea de meta del juego); escribe edges/<id>.npz e imagen de control
import sys,json,os,numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import gaussian_filter1d,gaussian_filter,median_filter
from axis import R,T,dens
from strip import sample
S=lambda a,s:gaussian_filter1d(a,s,axis=0,mode='wrap')
def base(k):
    if os.path.exists(f'manual/{k}.json'):P=np.array(json.load(open(f'manual/{k}.json')))
    else:P=np.array(json.load(open('axis.json'))[k]['p'])
    p=dens(P,1.);o=T[k][0,:2];i0=int(np.hypot(*(p-o).T).argmin());p=np.roll(p,-i0,0);p=S(p,2.2)
    p=dens(p,1.);t=S(np.roll(p,-1,0)-np.roll(p,1,0),1.5);t/=np.hypot(*t.T)[:,None];return p,np.c_[-t[:,1],t[:,0]],t
HW=15;ST=.2;lat=np.arange(-HW,HW+1e-6,ST)
def dp(E,mx=1,pen=.6):   # E[m,l] a maximizar
    n,L=E.shape;C=E[0].copy();B=np.zeros((n,L),int)
    for m in range(1,n):
        c=[np.pad(C,(abs(d),abs(d)),constant_values=-1e9)[abs(d)+d:abs(d)+d+L]-pen*abs(d) for d in range(-mx,mx+1)];c=np.array(c);b=c.argmax(0);C=c[b,np.arange(L)]+E[m];B[m]=np.arange(L)+b-mx
    o=np.zeros(n,int);o[-1]=C.argmax()
    for m in range(n-1,0,-1):o[m-1]=B[m,o[m]]
    return o
def run(k,wmin=3.5,wmax=9.):
    p,s,t=base(k);n=len(p);f=f'edges/{k}_img.npy';os.makedirs('edges',exist_ok=True)
    sig=float(p.sum());
    if os.path.exists(f) and abs(np.load(f'edges/{k}_sig.npy')-sig)<1e-3:I=np.load(f)
    else:
        I=np.clip(sample(k,p[:,None,:]+s[:,None,:]*lat[None,:,None]),0,255).astype('u1');np.save(f,I);np.save(f'edges/{k}_sig.npy',sig)
    F=gaussian_filter(I.astype(float),(3,1.2,0),mode=('wrap','nearest','nearest'))
    c=np.abs(lat)<2.6;ref=np.median(F[:,c],axis=1)[:,None,:];D=np.sqrt((((F-ref))**2).sum(-1))
    g=np.gradient(D,axis=1);cc=len(lat)//2;CI=np.zeros_like(D);CI[:,cc:]=np.maximum.accumulate(D[:,cc:],1);CI[:,:cc+1]=np.maximum.accumulate(D[:,cc::-1],1)[:,::-1];g_=g;lo=OV.get(k,[]);out=[]
    for sg in(-1,1):
        sh=3*sg;ci=np.roll(CI,sh,1);E=np.clip(sg*g,-3,9)-np.clip((ci-TH.get(k,14))*.35,0,9);l=sg*lat;pr=-np.where(l<wmin,(wmin-l)*6,0)-np.where(l>wmax,(l-wmax)*6,0)-np.abs(l-WREF[k]/2)*.9
        W=pr[None].repeat(n,0)
        for m0,m1,side,v,*w in lo:
            if side==sg:
                m=np.arange(m0,m1)%n;W[m]=-np.abs(l-v)*(w[0] if w else 14)
        E2=E+W;E3=np.vstack([E2[-200:],E2,E2[:200]]);o=dp(E3)[200:-200];out.append(lat[o]+sg*.1)
    L,Rr=[S(median_filter(e,15,mode='wrap'),4) for e in out];L-=.25;Rr+=.25;L,Rr=man(k,L,Rr);np.savez(f'edges/{k}.npz',p=p,s=s,L=L,R=Rr)
    return I,L,Rr
TH={}
OV=json.load(open('ov.json')) if os.path.exists('ov.json') else {}
WREF_=dict(monza=11,montecarlo=10,silverstone=14,spa=11,suzuka=12,interlagos=13,marinabay=11,sakhir=14.5,albertpark=12,montreal=11,zandvoort=11,yasmarina=14)
WREF=dict(monza=10,montecarlo=10,silverstone=13.4,spa=10.4,suzuka=10.6,interlagos=12.5,marinabay=11,sakhir=14,albertpark=11.5,montreal=11,zandvoort=10.5,yasmarina=13.6)
def man(k,L,Rr):
    n=len(L)
    for side,A in((0,L),(1,Rr)):
        for seg in MAN.get(k,{}).get('LR'[side],[]):
            a=np.array(seg,float);m=np.arange(int(a[0,0]),int(a[-1,0])+1);v=(a[:,1]-162*((a[:,0].astype(int)%3600)//450)-12)/5-15;A[m%n]=np.interp(m,a[:,0],v)
    return S(L,3),S(Rr,3)
MAN=json.load(open('man.json')) if os.path.exists('man.json') else {}
def ctl(k,I,L,Rr,a=0,b=None,LL=450):
    n=len(L);b=min(b or n,n);rows=[]
    for m0 in range(a,b,LL):
        m1=min(m0+LL,b);J=np.transpose(I[m0:m1],(1,0,2));im=Image.fromarray(J).resize(((m1-m0)*2,150));q=Image.new('RGB',(LL*2,162));q.paste(im,(0,12));d=ImageDraw.Draw(q)
        for e,c in((L,(0,255,255)),(Rr,(255,80,255))):d.line([((m-m0)*2,12+(e[m]+HW)*5) for m in range(m0,m1)],fill=c)
        for m in range(-(-m0//50)*50,m1,50):d.text(((m-m0)*2+2,0),f'{m}',fill=(255,255,0));d.line([((m-m0)*2,8),((m-m0)*2,12)],fill=(255,255,0));d.text(((m-m0)*2+34,0),f'{Rr[m]-L[m]:.1f}',fill=(120,255,120))
        rows.append(q)
    W=Image.new('RGB',(900,162*len(rows)))
    for i,r in enumerate(rows):W.paste(r,(0,162*i))
    return W
if __name__=='__main__' and len(sys.argv)>2:
    # recentrado: el eje pasa a ser el centro medido (se guarda en manual/)
    for k in sys.argv[1].split(','):
        z=np.load(f'edges/{k}.npz');c=S((z['L']+z['R'])/2,5);p=z['p']+z['s']*c[:,None];json.dump(dens(p,3.).round(3).tolist(),open(f'manual/{k}.json','w'))
elif __name__=='__main__':
    for k in sys.argv[1].split(','):
        I,L,Rr=run(k);n=len(L);w=Rr-L;c=(L+Rr)/2
        print(k,n,'ancho med %.1f min %.1f max %.1f  desvío eje med %.2f p95 %.2f'%(w.mean(),w.min(),w.max(),np.abs(c).mean(),np.percentile(np.abs(c),95)))
        for j,a in enumerate(range(0,n,3600)):ctl(k,I,L,Rr,a,a+3600).save(f'edges/{k}_{j}.jpg',quality=84)
