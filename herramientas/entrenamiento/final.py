"""Examen final (mitad 1) contra el modelo actual. Uso: final.py s|m pesos"""
import medir; from comun import *; from medir import *
if __name__ == '__main__':
    t, w = sys.argv[1:3]; n = red(t); n.load_state_dict(torch.load(w)); n.to(DEV)
    A = pickle.load(open('base_s_1.pkl' if t == 's' else 'base_1_0.pkl', 'rb')); B = examen(n, fotos(1)); pickle.dump(B, open(f'final_{t}.pkl', 'wb')); resumen('actual', A); resumen('nuevo', B)
    k = 4; f = lambda R: 2 * R[0][k] / np.maximum(R[2] + R[0][k] + R[1][k], 1); g = B[2] >= 10; d = f(B) - f(A); o = [i for i in np.argsort(d) if g[i]]
    print('umbral', UM[k], 'mejoran', sum(d[i] > .02 for i in o), 'empeoran', sum(d[i] < -.02 for i in o), 'de', len(o))
    for i in o[:12] + o[-14:]: print(f'  {V[i]:18} {f(A)[i]:.2f} -> {f(B)[i]:.2f} ({int(B[2][i])})')
    from preparar import PRIMERA
    sin = [i for i in range(NC) if i not in PRIMERA]; a = red(t).to(DEV); S = collections.Counter(); N = collections.Counter(); C = collections.Counter()
    if t == 's':
        for q, m in (('actual', a), ('nuevo', n)): print('--- a 480'); resumen(q, examen(m, fotos(1), 0, 480))
    with torch.inference_mode(), torch.autocast('cuda'):
        for q in fotos(1)[:1200]:
            im = leer(q['ruta']); h, w = im.shape[:2]; z = np.full((640, 640, 3), 114, np.uint8); z[:h, :w] = im[:640, :640]; x = torch.from_numpy(z[:, :, ::-1].transpose(2, 0, 1).copy())[None].to(DEV).float() / 255; r = []
            for m in (a, n):
                b, c = decodificar(m, salidas(m, x)[0]); v, l = c[0].max(1); y = v > .3; b, v, l = b[0][y].float(), v[y].float(), l[y]; j = torchvision.ops.nms(b, v, .6); r.append((b[j], l[j]))
            for c in sin:
                X, Y = r[0][0][r[0][1] == c], r[1][0][r[1][1] == c]; S[c] += len(X); N[c] += len(Y)
                if len(X) and len(Y): C[c] += int((torchvision.ops.box_iou(X, Y).max(1)[0] > .5).sum())
    print('sin etiquetas (actual / nuevo / coinciden):', {V[c]: (S[c], N[c], C[c]) for c in sin if S[c] or N[c]})
