import json,os,sys,numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import gaussian_filter1d,median_filter
from axis import T,dens,R
from rmin import fix
G=lambda a,s:gaussian_filter1d(a,s,axis=0,mode='wrap')
LEN={'monza':5793,'montecarlo':3337,'silverstone':5891,'spa':7004,'suzuka':5807,'interlagos':4309,'marinabay':4927,'sakhir':5412,'albertpark':5278,'montreal':4361,'zandvoort':4259,'yasmarina':5281}
RMIN={'montecarlo':10.5}
CIU=dict(marinabay=[(1385,1450),(1690,1790),(1885,1960),(2330,2425),(2470,2530),(2690,2860),(3215,3310),(4030,4170)])
# anchos aproximados donde la imagen no deja ver el borde: [m0,m1,ancho] sobre el eje medido
APX=dict(montecarlo=[(0,60,11.5),(60,130,11),(130,480,10.5),(480,600,11),(600,900,10.5),(900,1080,10),(1080,1280,10.5),(1280,1360,10),(1360,1800,10.5),(1800,1960,10.5),(1960,2060,9.5),(2060,2420,10.5),(2420,2680,10),(2680,2820,10.5),(2820,2930,9.8),(2930,3040,9.8),(3040,3347,11.5)],
 marinabay=[(330,900,11),(900,1360,11.5),(1360,4180,11.5)])
# asfalto ampliado en el interior de la curva (reforma de 2021), no detectado por edges.py: [metro, semilongitud, ampliación a la derecha]
WID=dict(albertpark=[(1862,46,9),(3405,60,6)])
def curv(p,h=4):a=p-np.roll(p,h,0);b=np.roll(p,-h,0)-p;return np.arctan2(a[:,0]*b[:,1]-a[:,1]*b[:,0],(a*b).sum(1))/h
def fin(k):
    z=np.load(f'edges/{k}.npz');p,s,L,Rr=z['p'],z['s'],z['L'],z['R'];n=len(p);c,w=(L+Rr)/2,Rr-L
    if k in APX:
        W=w.copy()
        for a,b,v in APX[k]:W[a:b]=v
        w=G(W,12)
        if k=='montecarlo':c=np.clip(c,-.6,.6)
        else:
            m=np.zeros(n);m[330:4180]=1;m=G(m,15);c=c*(1-m)
    for m0,h,e in WID.get(k,[]):
        q=np.arange(n)-m0;q=np.where(np.abs(q)<h,np.cos(q/h*np.pi/2)**2,0)*e;c=c+q/2;w=w+np.abs(q)
    c=G(c,5);P=p+s*c[:,None];w=G(w,7);W=np.clip(w,8.4,19)
    if k in CIU:
        old=dens(T[k][:,:2],1.)
        for a,b in CIU[k]:
            i=cKDTree(P).query(old[a])[1];j=cKDTree(P).query(old[b])[1];seg=old[a:b+1];m=len(seg);u=np.linspace(0,1,m);d0,d1=P[i]-old[a],P[j]-old[b];f=lambda x:np.clip(x,0,1)**2*(3-2*np.clip(x,0,1))
            seg=seg+d0*(1-f(u*m/25))[:,None]+d1*f((u-1)*m/25+1)[:,None]
            P=np.vstack([P[:i],seg,P[j+1:]]);W=np.r_[W[:i],np.linspace(W[i],W[j],m),W[j+1:]]
    Q=np.c_[P,W];Q=dens(Q,1.);P,W=Q[:,:2],Q[:,2];P=G(P,2.5)
    # curvatura sin ondas de medida: suavizado fuerte sólo en rectas
    kk=G(np.abs(curv(G(P,6),10)),12);m=np.clip((.0035-kk)/.0025,0,1);m=G(m,10)[:,None];P=P*(1-m)+G(P,22)*m
    Q=dens(np.c_[P,W],1.);P,W=Q[:,:2],Q[:,2]
    P=fix(P,RMIN.get(k,11))
    Q=dens(np.c_[P,W],1.);o=T[k][0,:2];i=int(np.hypot(*(Q[:,:2]-o).T).argmin());Q=np.roll(Q,-i,0);return Q
if __name__=='__main__':
    os.makedirs('final',exist_ok=True)
    for k in sys.argv[1:] or R:
        Q=fin(k);np.save(f'final/{k}.npy',Q);P=Q[:,:2];L=np.hypot(*(np.roll(P,-1,0)-P).T).sum();r=1/np.abs(curv(P)).max();d=cKDTree(P).query(dens(T[k][:,:2],1.))[0];e=cKDTree(P).query(dens(np.array(json.load(open('axis_osm.json'))[k]['p']),1.))[0]
        print(f"{k:12} L real {L*R[k]['k']:.0f} (oficial {LEN[k]}) rmin {r:.1f} ancho {Q[:,2].min():.1f}/{Q[:,2].mean():.1f}/{Q[:,2].max():.1f} meta {Q[0,2]:.1f} | cambio vs juego med {d.mean():.1f} max {d.max():.1f} | vs OSM crudo med {e.mean():.1f} max {e.max():.1f}")
