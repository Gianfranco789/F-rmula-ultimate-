import re,sys,json,numpy as np
from PIL import Image,ImageDraw
from scipy.ndimage import label
R='/home/user/formula-ultimate/apex-gp/game/'
t=open(R+'js/sponsors.js').read().split('export const EMBLEMAS')[0]
L={};cur=None
for l in t.splitlines():
  m=re.match(r"\s*'([\w-]+)': \[",l)
  if m: cur=m[1];L[cur]={}
  for q in re.findall(r"\['([^']+)', '([^']*)', ([-\d., ]+), '(\w*)', (\d+), (\d+), (\d+), (\d+)\]",l): L[cur][q[0]]=(q[3],*map(int,q[4:]))
# pecho/espalda, segundo, pecho izq, pecho der, abdomen, pierna
P={'mercedes':'petronas snapdragon crowdstrike microsoft teamviewer iwc','ferrari':'unicredit shell puma hp ceva richardmille','redbull':'oracle redbull 1password rokt carlyle hardrock','mclaren':'mastercard okx workday dropbox allwyn okx',
'racingbulls':'visa cashapp octave hugo redbull hugo','alpine':'bwt eni msc modo moser avature','haas':'gr ruckus castore orion180 haas orion180','audi':'revolut bp castrol nexo ninjaone audi','williams':'atlassian komatsu2 duracell kraken barclays stephens',
'astonmartin':'aramco honda valvoline boss coinbase maaden','cadillac':'twg corescientific ifs twggm crest corescientific',
'f2-aix':'advance metro afs adif virtex pirelli','f2-art':'aas cti pirelli yacco afteryou afteryou','f2-campos':'alessandros fipresta pirelli blinker heraldo2 griffincore','f2-dams':'erho volito pirelli t633 lucasoil pirelli','f2-hitech':'twg ifs pirelli claro gainbridge corescientific',
'f2-invicta':'ueno paraguay pirelli inpasa kotinos kotinos','f2-mp':'rofgo adac pirelli itq panoro rofgo','f2-prema':'saga ravenol pirelli claro quimicolor pony','f2-rodin':'allroad pirelli ptc pirelli pirelli allroad','f2-trident':'safin waterford pirelli zeus rockinroma sts','f2-var':'corporativo acct pirelli hrx claro acct'}
def desk(im):
  a=np.asarray(im)[...,3].astype(float);h,w=a.shape;ys,xs=np.nonzero(a>90);best=(-1,0)
  if w/h<2: return im,0
  for s in np.arange(-.3,.301,.01):
    b=np.bincount((ys-s*xs+w).astype(int),minlength=h+2*w);v=(np.diff(b.astype(float))**2).sum()
    if v>best[0]: best=(v,s)
  s=best[1]
  if abs(s)<.015: return im,0
  H=int(h+abs(s)*w)+2;o=im.convert('RGBa').transform((w,H),Image.AFFINE,(1,0,0,s,1,-s*w if s>0 else 0),Image.BICUBIC).convert('RGBA');return o,s
def trim(im):
  a=np.asarray(im)[...,3]>40;lb,n=label(a)
  if n>1:
    sz=np.bincount(lb.ravel());sz[0]=0;from scipy.ndimage import find_objects
    for i,o_ in enumerate(find_objects(lb),1):
      h_=o_[0].stop-o_[0].start;w_=o_[1].stop-o_[1].start
      if w_/h_>3.2 and sz[i]<sz.max()*.5 and h_<a.shape[0]*.2: sz[i]=0
    a=np.isin(lb,np.nonzero(sz>max(6,sz.max()*.004))[0])
    d=np.asarray(im).copy();from scipy.ndimage import binary_dilation;d[...,3]=d[...,3]*binary_dilation(a,iterations=2);im=Image.fromarray(d)
  y=np.where(a.any(1))[0];x=np.where(a.any(0))[0];return im.crop((x[0],y[0],x[-1]+1,y[-1]+1))
out=[]
q=Image.open('soc2/pirelli.png').convert('RGBA');A=np.asarray(q).astype(int);m=(np.abs(A[...,:3]-255).sum(-1)>60);y=np.where(m.any(1))[0];x=np.where(m.any(0))[0];PZ=q.crop((x[0],y[0],x[-1]+1,y[-1]+1)).resize((300,round(300*(y[-1]-y[0]+1)/(x[-1]-x[0]+1))),Image.LANCZOS)
for tm,p in P.items():
  sh=Image.open(R+f'assets/sponsors/{tm}.webp').convert('RGBA')
  for n in p.split():
    k,x,y,w,h=L[tm][n]
    if any(o[0]==tm and o[1]==n for o in out): continue
    if n=='pirelli' and k=='':
      im=PZ;s=0;out.append((tm,n,k,im,s));continue
    im,s=desk(sh.crop((x,y,x+w,y+h)));im=trim(im);out.append((tm,n,k,im,s))
if __name__=='__main__':
  o=Image.new('RGB',(1560,1900),'#777');d=ImageDraw.Draw(o)
  for i,(tm,n,k,im,s) in enumerate(out):
    c=im.copy();c.thumbnail((185,75));X,Y=i%8*195,i//8*110
    d.text((X+2,Y),f'{tm} {n} {s:.2f}',fill='yellow');o.paste(c,(X+4,Y+16),c)
  o.save('rev/mn.png');print(len(out))

  # lámina de monos: filas, alto máx 72, ancho máx 300
  X=Y=0;rowh=0;W=2048;pos={};uniq={};items=[]
  for tm,n,k,im,s_ in out:
    key='pirelli' if im is PZ else tm+n
    if key in uniq: pos.setdefault(tm,{})[n]=uniq[key];continue
    f=min(1,300/im.width,84/im.height);im=im.convert('RGBa').resize((max(1,round(im.width*f)),max(1,round(im.height*f))),Image.LANCZOS).convert('RGBA');items.append((tm,n,k,im,key))
  items.sort(key=lambda q:-q[3].height);cv=Image.new('RGBA',(W,1024),(0,0,0,0))
  for tm,n,k,im,key in items:
    if X+im.width+4>W: X=0;Y+=rowh+4;rowh=0
    cv.paste(im,(X,Y));uniq[key]=[k,X,Y,im.width,im.height];X+=im.width+4;rowh=max(rowh,im.height)
  cv=cv.crop((0,0,W,Y+rowh));cv.save(R+'assets/sponsors/monos.webp',quality=88,method=6,alpha_quality=90)
  T={tm:[uniq['pirelli' if (n=='pirelli' and L[tm][n][0]=='') else tm+n] for n in p.split()] for tm,p in P.items()}
  T['f2-hitech'][0]=['o']+T['cadillac'][0][1:]
  json.dump(T,open('monos.json','w'));print(cv.size,Y+rowh)
