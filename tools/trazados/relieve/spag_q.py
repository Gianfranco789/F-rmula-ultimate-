import json,subprocess
def q(lo,la):
    u=f'https://geoservices.wallonie.be/arcgis/rest/services/RELIEF/WALLONIE_MNT_2021_2022/MapServer/identify?geometry={lo:.7f},{la:.7f}&geometryType=esriGeometryPoint&sr=4326&layers=all&tolerance=1&mapExtent={lo-.002:.5f},{la-.002:.5f},{lo+.002:.5f},{la+.002:.5f}&imageDisplay=800,800,96&returnGeometry=false&f=json'
    for _ in range(3):
        try:return float(json.loads(subprocess.run(['curl','-s','-m','20','-A','Mozilla/5.0',u],capture_output=True).stdout)['results'][0]['attributes']['Stretch.Pixel Value'])
        except Exception:pass
    return float('nan')
