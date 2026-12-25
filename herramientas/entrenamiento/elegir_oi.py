"""Escoge fotos de Open Images por clase y escribe oi.pkl (mismo formato que datos2.pkl) y la lista de descarga."""
import csv, pickle, collections, random, sys, numpy as np
from preparar import *
sys.stdout.reconfigure(encoding='utf-8'); random.seed(3)
COD = {r[0]: r[1] for r in csv.reader(open('descargas/oi/oidv7-class-descriptions-boxable.csv', encoding='utf8'))}
C = {k: OI[n] for k, n in COD.items() if n in OI}; C1 = {k: OI1[n] for k, n in COD.items() if n in OI1}
D = pickle.load(open('datos2.pkl', 'rb'))['train']; lv = collections.Counter(c for f in D.values() for c in {b[0] for b in f['cajas']}); del D
def grupo(k, meta):
    P = collections.defaultdict(set)
    for r in csv.reader(open(f'descargas/oi/{k}-bbox.csv')):
        if r[2] in C: P[C[r[2]]].add(r[0])
    S = set(); n = collections.Counter(); donde = collections.defaultdict(list)
    for c, L in P.items():
        for i in L: donde[i].append(c)
    for c in sorted(P, key=lambda c: len(P[c])):
        L = sorted(P[c] - S); random.shuffle(L); falta = meta(c) - n[c]
        for i in L[:max(0, falta)]:
            S.add(i)
            for q in donde[i]: n[q] += 1
    F = {i: dict(ruta=f'oi/{k}/{i}.jpg', neg=set(), pos=set(), dudosa=set(), cajas=[]) for i in S}
    for r in csv.reader(open(f'descargas/oi/{k}-bbox.csv')):
        if r[0] in F and r[2] in C:
            f, c = F[r[0]], C[r[2]]
            if r[10] == '1' or r[11] == '1': f['dudosa'].add(c); continue   # montón o dibujo
            b = (c, *(float(r[q]) for q in (4, 6, 5, 7)))
            for o in f['cajas']:
                if o[0] == c:
                    w = min(o[3], b[3]) - max(o[1], b[1]); h = min(o[4], b[4]) - max(o[2], b[2])
                    if w > 0 and h > 0 and w * h / ((o[3]-o[1])*(o[4]-o[2]) + (b[3]-b[1])*(b[4]-b[2]) - w*h) > .8: break
            else: f['cajas'].append(b)
    for r in csv.reader(open(f'descargas/oi/{k}-labels.csv')):
        if r[0] in F:
            if r[3] == '0' and r[2] in C1: F[r[0]]['neg'].add(C1[r[2]])
            elif r[3] == '1' and r[2] in C: F[r[0]]['pos'].add(C[r[2]])
    for f in F.values():
        c = {b[0] for b in f['cajas']}; f['comp'] = c - f['dudosa']; f['neg'] -= f.pop('pos') | c | f['dudosa']; f['rel'] = True
    print(k, 'fotos', len(F), 'cajas', sum(len(f['cajas']) for f in F.values()), 'clases', len(n), 'escasas', [(V[c], len(P[c])) for c in P if len(P[c]) < 40][:60], flush=True)
    return F
if __name__ == '__main__':
    pickle.dump({'train': grupo('train', lambda c: int(np.clip(600 - lv[c], 100, 450))), 'val': grupo('val', lambda c: 12), 'test': grupo('test', lambda c: 12)}, open('oi.pkl', 'wb'))
