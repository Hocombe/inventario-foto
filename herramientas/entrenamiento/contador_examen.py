"""Examen del contador. Uso: contador_examen.py pesos fsc | auto [n]
fsc: fotos de prueba de FSC-147 (clases que no ha visto), con un solo ejemplo. auto: completar recuentos en fotos corrientes de LVIS val."""
from contador import *; import pickle
m = Contador(cargar(red('s'), 'mas_s.pt')); m.load_state_dict(torch.load(sys.argv[1], map_location='cpu')); m = m.to(DEV).eval()
if sys.argv[2] == 'fsc':
    L = lista_fsc('test'); a = int(sys.argv[3]) if len(sys.argv) > 3 else len(L); random.seed(0); random.shuffle(L); L = L[:a]; N, G = examen(m, L, 1, 'test')
    for t, z in (('hasta 40', G <= 40), ('41-150', (G > 40) & (G <= 150)), ('más de 150', G > 150)): print(t, z.sum(), 'error mediano por umbral', [f'{np.median(np.abs(N[z, j] - G[z]) / G[z]):.0%}' for j in range(N.shape[1])])
else:
    D = pickle.load(open('datos2.pkl', 'rb'))['val']; K = list(D.values()); random.seed(4); random.shuffle(K); n = int(sys.argv[3]) if len(sys.argv) > 3 else 250; Q = []
    for f in K:
        for c in f['comp']:
            b = np.float32([q[1:] for q in f['cajas'] if q[0] == c])
            if len(b) >= 5 and len(Q) < n:   # como si el reconocedor hubiera visto solo los mayores, el 70 %
                ar = np.sqrt((b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1])); o = np.argsort(-ar); k = max(4, int(len(b) * .7)); u, r = b[o[:k]], b[o[k:]]; md = np.median(ar[o[:k]]); im = leer(f['ruta']); V = []
                ej = [x for x in u if md / 1.4 < math.sqrt((x[2] - x[0]) * (x[3] - x[1])) < md * 1.4][:3]
                for e in ej:
                    p = mirar(m, im, e); p = p.reshape(-1, 3); den = lambda B: ((p[:, None, 0] > B[None, :, 0]) & (p[:, None, 0] < B[None, :, 2]) & (p[:, None, 1] > B[None, :, 1]) & (p[:, None, 1] < B[None, :, 3])).any(1) if len(B) else np.zeros(len(p), bool)
                    s = ~den(u); V.append((p[s, 2], den(r)[s]))
                if V: Q.append((k, len(b), V))
    print('casos', len(Q))
    for mn in (4, 8, 12, 20):
        for u in (.2, .3, .4, .5, .6):
            E0, E1, B, F = [], [], 0, 0; z = [q for q in Q if q[0] >= mn]
            for k, g, V in z:
                s = sorted(((p >= u).sum(), ((p >= u) & d).sum()) for p, d in V)[len(V) // 2]; E0.append(abs(k - g) / g); E1.append(abs(k + s[0] - g) / g); B += s[1]; F += s[0] - s[1]
            print(f'mín {mn} umbral {u}: {len(z)} casos, error medio {np.mean(E0):.0%} -> {np.mean(E1):.0%}, mediano {np.median(E0):.0%} -> {np.median(E1):.0%}, acertados {B}, de más {F}')
