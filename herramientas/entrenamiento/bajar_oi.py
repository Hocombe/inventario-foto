"""Descarga las fotos elegidas y las guarda a 1024 px de lado mayor."""
import pickle, pathlib, sys, time, cv2, numpy as np, urllib.request
from concurrent.futures import ThreadPoolExecutor
R = pickle.load(open('oi.pkl', 'rb')); cv2.setNumThreads(1); L = [f['ruta'] for k in ('val', 'test', 'train') for f in R[k].values()]
for k in R: pathlib.Path('fotos/oi', k).mkdir(parents=True, exist_ok=True)
def uno(r):
    d = pathlib.Path('fotos', r)
    if d.exists(): return 0
    u = 'https://open-images-dataset.s3.amazonaws.com/' + r[3:].replace('val/', 'validation/')
    for q in range(4):
        try:
            im = cv2.imdecode(np.frombuffer(urllib.request.urlopen(u, timeout=30).read(), np.uint8), 1); h, w = im.shape[:2]; k = 1024 / max(h, w)
            if k < 1: im = cv2.resize(im, (round(w * k), round(h * k)), interpolation=cv2.INTER_AREA)
            t = d.with_suffix('.tmp'); t.write_bytes(cv2.imencode('.jpg', im, [1, 88])[1].tobytes()); t.replace(d); return 0
        except Exception as e: err = e; time.sleep(2 ** q)
    return 1
t = time.time(); mal = 0
with ThreadPoolExecutor(32) as ex:
    for i, e in enumerate(ex.map(uno, L), 1):
        mal += e
        if i % 5000 == 0: print(i, 'de', len(L), f'{(time.time()-t)/60:.0f} min', 'fallan', mal, flush=True)
print('FIN', len(L), 'fallan', mal)
