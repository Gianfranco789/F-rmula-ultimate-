import json,math,numpy as np
J=json.load(open('../geo/osm/imola.json'))['elements'];rel=[e for e in J if e['type']=='relation'][0]
W={e['id']:[(g['lon'],g['lat']) for g in e['geometry']] for e in J if e['type']=='way' and e['id']!=196368195}
st=next(m for m in rel['members'] if m['role']=='start');print('salida',st)
ini={v[0]:i for i,v in W.items()};cur=next(iter(W));seq=[];u=set()
while cur not in u:u.add(cur);seq+=W[cur][:-1];cur=ini.get(W[cur][-1]);assert cur,'corte'
print(len(u),'de',len(W),[W[i][0] for i in W if i not in u])
ll=np.array(seq);la0,lo0=ll[:,1].mean(),ll[:,0].mean();a=math.radians(la0);mx=111412.84*math.cos(a)-93.5*math.cos(3*a);my=111132.92-559.82*math.cos(2*a)+1.175*math.cos(4*a)
P=np.c_[(ll[:,0]-lo0)*mx,-(ll[:,1]-la0)*my];s=np.array([(st['lon']-lo0)*mx,-(st['lat']-la0)*my])
Q=np.vstack([P,P[:1]]);d=np.r_[0,np.cumsum(np.hypot(*np.diff(Q,axis=0).T))];n=int(round(d[-1]));t=np.arange(n)*d[-1]/n;D=np.c_[np.interp(t,d,Q[:,0]),np.interp(t,d,Q[:,1])]
i=int(np.hypot(*(D-s).T).argmin());print('a la meta',np.hypot(*(D[i]-s)));D=np.roll(D,-i,0);ar=.5*np.sum(D[:,0]*np.roll(D[:,1],-1)-np.roll(D[:,0],-1)*D[:,1]);print('largo',round(d[-1],1),'oficial 4909','sentido','horario' if ar>0 else 'antihorario')
b=[ll[:,1].min(),ll[:,0].min(),ll[:,1].max(),ll[:,0].max()]
json.dump({'imola':dict(lat0=la0,lon0=lo0,mx=mx,my=my,k=1.,R=[[1,0],[0,1]],T=[0,0],bbox=b)},open('../geo/ref.json','w'));json.dump([dict(id='imola',p=[[*p,0] for p in D[::3].tolist()])],open('../geo/tr.json','w'));json.dump({'imola':dict(p=D[::2].tolist())},open('axis.json','w'));json.dump({'imola':dict(p=D[::2].tolist())},open('axis_osm.json','w'))
