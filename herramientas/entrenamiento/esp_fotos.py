"""Fotos recientes (2026) de España en iNaturalist, con licencia CC0 o CC BY, para medir el identificador con fotos que no pudo ver."""
import json, urllib.request, time, os, sys, collections
from concurrent.futures import ThreadPoolExecutor
C = {' '.join(k.split('_')[6:]) for k in json.load(open('especies/clases.json', encoding='utf8'))}
H = {'User-Agent': 'prueba-personal/1.0'}; os.makedirs('especies/fotos', exist_ok=True); L = []; total = 0; n = collections.Counter()
for ic in ('Aves', 'Plantae', 'Insecta', 'Mammalia', 'Reptilia', 'Amphibia', 'Actinopterygii', 'Fungi', 'Mollusca', 'Arachnida'):
    u = f'https://api.inaturalist.org/v1/observations?place_id=6774&quality_grade=research&photo_license=cc0,cc-by&d1=2025-06-01&per_page=100&iconic_taxa={ic}&order_by=random'
    R = json.load(urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=60))['results']; time.sleep(1.2)
    for o in R:
        s = ' '.join(o['taxon']['name'].split()[:2]); total += 1
        if n[s] < 3 and o['photos']: n[s] += 1; L.append((ic, s, s in C, o['id'], o['photos'][0]['url'].replace('square', 'medium')))
def baja(x):
    p = f'especies/fotos/{x[3]}.jpg'
    try: open(p, 'wb').write(urllib.request.urlopen(urllib.request.Request(x[4], headers=H), timeout=40).read()); return x
    except Exception as e: return None
with ThreadPoolExecutor(4) as ex: L = [x for x in ex.map(baja, L) if x]
json.dump(L, open('especies/fotos.json', 'w')); print(len(L), 'fotos;', sum(x[2] for x in L), 'de especies que conoce')
