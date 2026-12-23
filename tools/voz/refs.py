# referencias humanas: Google crowdsourced es-AR (OpenSLR 61, CC BY-SA 4.0, hablantes anónimos que grabaron para síntesis de voz)
import glob,numpy as np,parselmouth,soundfile as sf
def info(f):
    a=parselmouth.Sound(f).convert_to_mono(); p=a.to_pitch(pitch_floor=70,pitch_ceiling=350).selected_array['frequency'];p=p[p>0]
    x=a.values[0]; t=np.where(np.abs(x)>.02*np.abs(x).max())[0]; x=x[max(0,t[0]-1200):t[-1]+2400]
    return dict(x=x,sr=a.sampling_frequency,st=np.std(12*np.log2(p/np.median(p))),med=np.median(p),p90=np.percentile(p,90),d=len(x)/a.sampling_frequency)
for s in ['02484','07508','08421','07049','08784']:
    L=[info(f) for f in sorted(glob.glob(f'../../../ruta/al/dataset/arm_{s}_*.wav'))]; L=[l for l in L if 2.5<l['d']<7]; m=np.median([l['med'] for l in L])
    L=[l for l in L if l['st']<5.5]                       # descarta fallos de octava
    for tag,key in [('v',lambda l:-l['p90']),('c',lambda l:abs(l['med']-m)-l['st']*2)]:   # v=vivo, c=calmo
        o,d=[],0
        for l in sorted(L,key=key):
            o+=[l['x']/np.abs(l['x']).max()*.8,np.zeros(int(.3*l['sr']))]; d+=l['d']
            if d>10: break
        sf.write(f'ref/ar{s}_{tag}.wav',np.concatenate(o),int(l['sr']))
