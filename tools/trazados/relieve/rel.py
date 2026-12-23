import json,subprocess,time
R=json.load(open('../geo/ref.json'))
qs=[]
for k in ['montecarlo','albertpark','marinabay','montreal','yasmarina','monza','spa','suzuka','silverstone','interlagos','sakhir','zandvoort']:
    a,b,c,d=R[k]['bbox'];bb=f'{a-.002:.5f},{b-.002:.5f},{c+.002:.5f},{d+.002:.5f}'
    q=f'[out:json][timeout:60];(relation({bb})[type=circuit];relation({bb})[sport=motor];relation({bb})[name~"ircuit|Grand Prix|GP",i];way({bb})[highway=raceway];);out body geom;'
    f=f'dl/rel_{k}.json'
    for t in range(4):
        subprocess.run(['curl','-s','-m','80','-A','Mozilla/5.0','-o',f,'--data-urlencode','data='+q,'https://maps.mail.ru/osm/tools/overpass/api/interpreter'])
        try: j=json.load(open(f));break
        except Exception: time.sleep(3);j=None
    print(k,None if j is None else [(e['id'],e['tags'].get('name'),e['tags'].get('type'),len(e['members'])) for e in j['elements'] if e['type']=='relation'],flush=True)
