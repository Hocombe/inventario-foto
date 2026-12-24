from medir import *
if __name__ == '__main__':
    m = red('s').to(DEV)
    for p in (0, 1): R = examen(m, fotos(p)); pickle.dump(R, open(f'base_s_{p}.pkl', 'wb')); resumen(f'actual s {p}', R)
