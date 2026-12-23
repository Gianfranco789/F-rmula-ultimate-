# Genera los clips del relato con Chatterbox Multilingual (MIT) a partir de voces argentinas de licencia abierta (refs.py).
# python generar.py banco.json salida/ — reanudable: salta los que ya existen. El control de calidad lo hace revisar.py.
import json,sys,os,re,random,torch,numpy as np,soundfile as sf
torch.set_num_threads(int(os.environ.get('HILOS','2')))
from chatterbox.mtl_tts import ChatterboxMultilingualTTS
L=json.load(open(sys.argv[1])); out=sys.argv[2]; os.makedirs(out,exist_ok=True)
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'ref')
CFG={('relator',0):('ar07508_c',.5,.4),('relator',1):('ar07508_c',.55,.4),('relator',2):('ar07508_v',.65,.35),('relator',3):('ar07508_v',.8,.35),
     ('comentarista',0):('ar07049_c',.5,.4),('comentarista',1):('ar07049_c',.55,.4),('ingeniero',0):('ar08784_c',.4,.5)}
m=ChatterboxMultilingualTTS.from_pretrained(device='cpu')
L.sort(key=lambda x:({'relator':0,'comentarista':1,'ingeniero':2}[x['voz']],-x['e']))      # lo más emocionante primero; misma referencia seguida
last=None
for x in L:
    f=f"{out}/{x['id']}.wav"
    if os.path.exists(f): continue
    k,ex,cfg=CFG.get((x['voz'],x['e']),CFG[(x['voz'],0)] if (x['voz'],0) in CFG else CFG[('relator',2)])
    if last!=(k,ex): m.prepare_conditionals(f'{R}/{k}.wav',exaggeration=ex); last=(k,ex)
    try: w=m.generate(x['t'],language_id='es',exaggeration=ex,cfg_weight=cfg,temperature=.7).squeeze(0).numpy()
    except Exception as e: print('ERR',x['id'],e,flush=True); continue
    sf.write(f+'.tmp',w,m.sr,format='WAV'); os.replace(f+'.tmp',f); print(x['id'],round(len(w)/m.sr,1),flush=True)
print('FIN')
