# bombeo de Spa: cota a ±.36 del ancho cada 14 m
import json,subprocess,numpy as np
from concurrent.futures import ThreadPoolExecutor
from axis import R,j2g
A=np.load('final/spa.npy');P=A[:,:2];t=np.roll(P,-3,0)-np.roll(P,3,0);t/=np.hypot(*t.T)[:,None];s=np.c_[-t[:,1],t[:,0]];ii=np.arange(0,len(P),14);Q=np.concatenate([P[ii]+g*s[ii]*A[ii,2:]*.36 for g in(-1,1)]);lo,la=j2g(R['spa'],Q)
from spag_q import q
with ThreadPoolExecutor(3) as e:h=np.array(list(e.map(lambda i:q(lo[i],la[i]),range(len(Q))))).reshape(2,-1)
b=(h[1]-h[0])/(A[ii,2]*.72);np.savez('dem2/bank_spa.npz',i=ii,b=b,r=np.zeros(len(ii)),c=h.mean(0));print(np.isnan(b).sum(),[(int(i),round(v*100)) for i,v in zip(ii,b)][::8])
