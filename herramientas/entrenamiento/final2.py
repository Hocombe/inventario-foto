"""Examen final 1.3.0 contra 1.2.0, en las mismas fotos (LVIS mitad 1 y Open Images test). Uso: final2.py m|s"""
from medir import *
if __name__ == '__main__':
    t = sys.argv[1]; W, T = ('inv2.pt', (960, 640)) if t == 'm' else ('invs.pt', (640, 480)); R = {}
    M = {'v120': red_vieja(t, W).to(DEV), 'v130': cargar(red(t), f'mas_{t}.pt').to(DEV)}
    for c, F in (('lvis', fotos(1)), ('oi', fotos_oi(1))):
        for S in T:
            for n, m in M.items():
                a = time.time(); r = R[c, S, n] = examen(m, F, 0, S); print(f'--- {c} {len(F)} fotos a {S} {n} {time.time()-a:.0f}s'); tramos(n, r)
                pickle.dump(R, open(f'final2_{t}.pkl', 'wb'))
    print('FIN')
