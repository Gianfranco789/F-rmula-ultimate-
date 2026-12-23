# eje OSM → coordenadas del juego, emparejado con el eje actual
import json,heapq,numpy as np,sys,collections
from scipy.spatial import cKDTree
R=json.load(open('../geo/ref.json'));T={t['id']:np.array(t['p']) for t in json.load(open('../geo/tr.json'))}
def g2j(r,lo,la):
    q=np.c_[(np.asarray(lo)-r['lon0'])*r['mx'],-(np.asarray(la)-r['lat0'])*r['my']];M=np.array(r['R']);return (q-np.array(r['T']))@M.T/r['k']
def j2g(r,g):
    q=r['k']*np.asarray(g)[:,:2]@np.array(r['R'])+np.array(r['T']);return q[:,0]/r['mx']+r['lon0'],-q[:,1]/r['my']+r['lat0']
def dens(p,st=2.,closed=True):
    q=np.vstack([p,p[:1]]) if closed else p;d=np.r_[0,np.cumsum(np.hypot(*np.diff(q,axis=0).T))];n=max(2,int(round(d[-1]/st)));t=np.linspace(0,d[-1],n,endpoint=not closed);return np.c_[[np.interp(t,d,q[:,i]) for i in range(q.shape[1])]].T
EXCL={'zandvoort':(23285808,),'spa':(1134119259,126807525),'silverstone':(227820537,),'sakhir':(187123422,881756731,1487133866,562936458),'suzuka':(120917578,411296898)}
def ways(k):
    W={}
    J=json.load(open(f'dl/rel_{k}.json'))['elements'];mem=set()
    for e in J:
        if e['type']=='relation' and e['tags'].get('type') in('circuit','track') and 'ePrix' not in e['tags'].get('name',''):
            for m in e['members']:
                if m['type']=='way' and 'geometry' in m: W[m['ref']]=dict(geometry=m['geometry'],tags={},role=m.get('role'));mem.add(m['ref'])
    for e in J+[x for x in json.load(open(f'../geo/osm/{k}.json'))['elements'] if x.get('tags',{}).get('highway') and (x['id'] in mem or k in('montecarlo','marinabay','albertpark') and x['tags']['highway'] not in('footway','steps','cycleway','path','corridor','pedestrian'))]:
        if e['type']=='way' and 'geometry' in e and 'karting' not in e['tags'].get('sport',''): W[e['id']]=dict(geometry=e['geometry'],tags=e['tags'],role=W.get(e['id'],{}).get('role'))
    global mem_;mem_=mem
    return {i:w for i,w in W.items() if i not in EXCL.get(k,())}
def match(k,way_pts=7):
    r=R[k];W=ways(k);cur=dens(T[k][:,:2],1.);kd=cKDTree(cur);n=len(cur)
    tan=np.roll(cur,-3,0)-np.roll(cur,3,0);tan/=np.hypot(*tan.T)[:,None]
    A=collections.defaultdict(list);X={}
    for i,w in W.items():
        t=w['tags'];g=w['geometry'];P=g2j(r,[a['lon'] for a in g],[a['lat'] for a in g]);key=[(round(a['lon'],7),round(a['lat'],7)) for a in g]
        pit='pit' in (t.get('name','')+t.get('service','')+(w['role'] or '')).lower()
        for a,b,p,q in zip(key,key[1:],P,P[1:]):
            X[a]=p;X[b]=q;L=np.hypot(*(q-p));m=np.linspace(p,q,max(2,int(L/8)));d,ix=kd.query(m);c=(1 if i in mem_ or t.get('highway')=='raceway' else 2.5)*L*(1+(d.mean()/4)**2)*(60 if pit else 1)
            s=float((q-p)@tan[ix[len(ix)//2]])
            if s>0: A[a].append((b,c,i))
            else: A[b].append((a,c,i))
    K=list(X);KP=np.array([X[a] for a in K]);kt=cKDTree(KP)
    # sólo nudos con salidas y entradas
    np_=set()                      # nudos de vías que no son de boxes
    for i,w in W.items():
        t=w['tags']
        if 'pit' in (t.get('name','')+t.get('service','')+(w['role'] or '')).lower() or 'stands' in t.get('name','') or t.get('highway')=='service' and k not in('albertpark',):continue
        np_|={(round(a['lon'],7),round(a['lat'],7)) for a in w['geometry']}
    dd,ii=kd.query(KP);wp=[];nw=way_pts
    for j in range(nw):
        c=[(dd[q],q) for q in range(len(K)) if K[q] in np_ and K[q] in A and j*n/nw<=ii[q]<(j+.6)*n/nw and dd[q]<8 and (k!='monza' or 1)]
        if c:wp.append(K[min(c)[1]])
    path=[];used=[]
    def dij(s,t):
        D={s:0};B={};Q=[(0,s)]
        while Q:
            d,u=heapq.heappop(Q)
            if u==t:break
            if d>D[u]:continue
            for v,c,i in A[u]:
                if d+c<D.get(v,1e18):D[v]=d+c;B[v]=(u,i);heapq.heappush(Q,(d+c,v))
        if t not in B:return None
        o=[];
        while t!=s:u,i=B[t];o.append((t,i));t=u
        return o[::-1]
    i=0;fail=[];cu=wp[0];first=cu
    for w in wp[1:]+[first]:
        if w==cu:continue
        o=dij(cu,w)
        if o is None:fail.append((tuple(np.round(X[cu])),tuple(np.round(X[w]))));continue
        path+=o;cu=w
    if not path:print('sin camino',len(wp));path=[(a,0) for a in wp];W[0]=dict(tags={})
    P=np.array([X[a] for a,_ in path]);I=[i for _,i in path];
    return P,I,W,fail,cur
if __name__=='__main__':
    out={}
    for k in (sys.argv[1:] or R):
        P,I,W,fail,cur=match(k);L=np.hypot(*np.diff(np.vstack([P,P[:1]]),axis=0).T).sum()
        a=dens(P,2.);d,ix=cKDTree(dens(cur,.5)).query(a);d2,_=cKDTree(dens(P,.5)).query(cur);print([W[i]['tags'].get('name') or i for n_,i in enumerate(I) if not n_ or I[n_-1]!=i])
        print(f"{k:12} L={L*R[k]['k']:.0f} m reales ({L:.0f} juego, oficial≈{len(cur)}) sep med {d.mean():.1f} p95 {np.percentile(d,95):.1f} max {d.max():.1f}/{d2.max():.1f} fallos {fail[:4]} dup {len(P)-len(set(map(tuple,P)))}")
        b=np.where(d2>3)[0];g=np.split(b,np.where(np.diff(b)>30)[0]+1) if len(b) else []
        print('    >3m en', [(int(x[0]),int(x[-1]),round(float(d2[x].max()),1)) for x in g][:25])
        out[k]=dict(p=P.tolist(),w=I)
    old=json.load(open('axis.json')) if len(sys.argv)>1 else {};old.update(out);json.dump(old,open('axis.json','w'))
