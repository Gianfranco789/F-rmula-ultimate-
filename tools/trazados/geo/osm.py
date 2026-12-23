import json,subprocess,math,os,sys,time
R=json.load(open('geo/ref.json'))
for k in sys.argv[1:]:
    f=f'geo/osm/{k}.json'
    if os.path.exists(f) and os.path.getsize(f)>5000: continue
    a,b,c,d=R[k]['bbox'];m=700/111000;ml=m/math.cos(math.radians(a));bb=f'{a-m:.5f},{b-ml:.5f},{c+m:.5f},{d+ml:.5f}'
    q=f'[out:json][timeout:90][bbox:{bb}];(way[building];relation[building];way["building:part"];way[highway];way[natural];relation[natural];way[landuse];relation[landuse];way[leisure];way[water];relation[water];way[waterway];node[natural=tree];way[barrier];way[man_made];node[man_made];way[tourism];node[tourism];way[attraction];node[attraction];way[railway];way[bridge];way[tunnel];way[area];);out body geom;'
    for n in range(3):
        subprocess.run(['curl','-s','-m','100','-A','Mozilla/5.0','-o',f,'--data-urlencode','data='+q,'https://maps.mail.ru/osm/tools/overpass/api/interpreter'])
        try: j=json.load(open(f));print(k,len(j['elements']),os.path.getsize(f)//1024,'KB',flush=True);break
        except Exception as e: print(k,'fallo',open(f,errors='ignore').read()[:150] if os.path.exists(f) else e,flush=True);time.sleep(4)
