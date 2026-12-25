"""Examen con fotos val2017 que no se usan para entrenar. Solo puntúa clases comprobadas en cada foto."""
import sys, time, pickle, numpy as np, torch, torchvision, cv2, collections
from concurrent.futures import ThreadPoolExecutor
from comun import *
IGUAL = {V.index('office chair'): V.index('chair')}
UM = np.arange(.1, .65, .05)
def examen(m, F, rama=0, S=640):
    m.eval(); A = np.zeros((len(UM), NC)); E = A.copy(); G = np.zeros(NC); ids = [f for f in F if f['comp'] or f['neg']]
    def prep(f):
        im = leer(f['ruta']); h, w = im.shape[:2]; k = S / max(h, w); f['esc'] = (w, h, w, h) if f.get('rel') else (1, 1, 1, 1); q = np.full((S, S, 3), 114, np.uint8); r = cv2.resize(im, (round(w * k), round(h * k))); q[:r.shape[0], :r.shape[1]] = r; return q[:, :, ::-1].transpose(2, 0, 1).copy(), k
    with ThreadPoolExecutor(6) as ex, torch.inference_mode(), torch.autocast('cuda'):
        for i in range(0, len(ids), 16):
            L = ids[i:i + 16]; P = list(ex.map(prep, L)); x = torch.from_numpy(np.stack([p[0] for p in P])).to(DEV).float() / 255
            B, C = decodificar(m, salidas(m, x)[rama])
            for f, (_, k), b, c in zip(L, P, B, C):
                v, cl = c.max(1); z = v > UM[0] - 1e-6; b, v, cl = b[z].float() / k, v[z].float(), cl[z]
                o = torchvision.ops.nms(b, v, .6)[:300]; b, v, cl = b[o], v[o].cpu().numpy(), np.array([IGUAL.get(int(q), int(q)) for q in cl[o]])
                val = f['comp'] | f['neg']; g = [q for q in f['cajas'] if q[0] in f['comp']]
                for q in g: G[q[0]] += 1
                I = torchvision.ops.box_iou(b, torch.tensor([[a * e for a, e in zip(q[1:], f['esc'])] for q in g], device=DEV, dtype=torch.float32)).cpu().numpy() if g and len(b) else None
                gc = np.array([q[0] for q in g]); usados = np.zeros(len(g), bool)
                for j in range(len(v)):   # de más a menos seguro: el emparejamiento no depende del umbral
                    if cl[j] not in val: continue
                    n = np.searchsorted(UM, v[j], 'right'); ok = False
                    if I is not None:
                        q = I[j] * (gc == cl[j]) * ~usados
                        if q.max() >= .5: usados[q.argmax()] = True; ok = True
                    (A if ok else E)[:n, cl[j]] += 1
    return A, E, G
def resumen(n, R):
    A, E, G = R; con = G >= 10
    for i, u in enumerate(UM):
        a, e, g = A[i].sum(), E[i].sum(), G.sum(); f = 2 * A[i] / np.maximum(G + A[i] + E[i], 1)
        if i % 2 == 0 or abs(u - .35) < .01 or abs(u-.25)<.01: print(f'{n} umbral {u:.2f}: encuentra {a/g:.1%} acierta {a/max(a+e,1):.1%} F1 {2*a/(g+a+e):.3f} | media por objeto F1 {f[con].mean():.3f}')
def fotos(parte):
    F = [f for f in pickle.load(open('datos2.pkl', 'rb'))['val'].values() if f['ruta'].startswith('val2017')]
    F.sort(key=lambda f: f['ruta']); return F[parte::2]   # 0: para elegir; 1: examen final
def fotos_oi(parte):
    return list(pickle.load(open('oi.pkl', 'rb'))[('val', 'test')[parte]].values())
def tramos(n, R):
    """Por separado: las 128 de siempre y las nuevas."""
    A, E, G = R
    for q, s in (('de siempre', slice(0, VIEJAS)), ('nuevas', slice(VIEJAS, None))):
        for i in (2, 4, 6):
            a, e, g = A[i, s].sum(), E[i, s].sum(), G[s].sum(); c = G[s] >= 8; f = 2 * A[i, s] / np.maximum(G[s] + A[i, s] + E[i, s], 1); r = A[i, s] / np.maximum(G[s], 1)
            print(f'{n:14} {q:10} umbral {UM[i]:.2f}: encuentra {a/max(g,1):.1%} acierta {a/max(a+e,1):.1%} | por objeto ({c.sum()}) encuentra {r[c].mean():.1%} F1 {f[c].mean():.3f}', flush=True)
