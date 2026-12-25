"""Entrena el contador. Uso: contador_entrenar.py nombre horas [s|m] [pesos de partida]"""
from contador import *; import time
S = 512; B = 24
class Datos(Dataset):
    def __init__(s, fsc, nuestras): s.f = fsc; s.n = nuestras; s.N = 10 ** 7
    def __len__(s): return s.N
    def __getitem__(s, i):
        r = random.Random(i * 7919 + 13); g = np.random.default_rng(i)
        for _ in range(20):
            if r.random() < .5:
                f = r.choice(s.f); im = leer(f['ruta']); ej = list(r.choice(f['ej'])); P = f['pt'].copy(); ig = np.zeros((0, 4), np.float32); tam = None
            else:
                ruta, rel, c, b = r.choice(s.n); im = leer(ruta); b = b * np.float32([im.shape[1], im.shape[0]] * 2) if rel else b; l = np.sqrt(np.maximum((b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1]), 1)); k = r.randrange(len(b))
                if l[k] < 14: continue
                ej = list(b[k]); q = (l > l[k] / 2.2) & (l < l[k] * 2.2); P = (b[q][:, :2] + b[q][:, 2:]) / 2; ig = b[~q]; tam = np.stack([b[q][:, 2] - b[q][:, 0], b[q][:, 3] - b[q][:, 1]], 1)
            w, h = ej[2] - ej[0], ej[3] - ej[1]
            if w >= 4 and h >= 4: break
        ej = [ej[0] + w * g.uniform(-.1, .1), ej[1] + h * g.uniform(-.1, .1), ej[2] + w * g.uniform(-.1, .1), ej[3] + h * g.uniform(-.1, .1)]
        meta = META * math.exp(g.uniform(-.7, .75)); o = math.sqrt((ej[2] - ej[0]) * (ej[3] - ej[1])); k = min(meta / o, 5 * S / max(im.shape[:2])); meta = k * o; L = S / k
        E, t = recorte_ejemplo(im, ej, min(meta, LE * .75)); c = P[g.integers(len(P))]; x0, y0 = c[0] - L * g.uniform(.1, .9), c[1] - L * g.uniform(.1, .9)
        if L < im.shape[1]: x0 = min(max(x0, 0), im.shape[1] - L)
        if L < im.shape[0]: y0 = min(max(y0, 0), im.shape[0] - L)
        q = recorte(im, x0, y0, L, L, S, S); n = S // 4; y = np.zeros((n, n), np.float32); m = np.ones((n, n), np.float32); X = (np.arange(n) + .5) * 4; w, h = (ej[2] - ej[0]) * k, (ej[3] - ej[1]) * k
        for a, b, c_, d in (ig - np.float32([x0, y0, x0, y0])) * k: m[max(0, int(b / 4)):max(0, math.ceil(d / 4)), max(0, int(a / 4)):max(0, math.ceil(c_ / 4))] = 0
        for j, (a, b) in enumerate((P - np.float32([x0, y0])) * k):
            if -8 < a < S + 8 and -8 < b < S + 8:
                ww, hh = (w, h) if tam is None else tam[j] * k; e = np.exp(-((X - a) ** 2)[None] / (2 * max(ww * .11, 3) ** 2) - ((X - b) ** 2)[:, None] / (2 * max(hh * .11, 3) ** 2)); y = np.maximum(y, e); xi, yi = int(a / 4), int(b / 4)
                if 0 <= xi < n and 0 <= yi < n: y[yi, xi] = 1; m[yi, xi] = 1
        if g.random() < .5: q = q[:, ::-1]; E = E[:, ::-1]; y = y[:, ::-1]; m = m[:, ::-1]
        if g.random() < .3: q = q[::-1]; E = E[::-1]; y = y[::-1]; m = m[::-1]
        a, b, c3 = g.uniform(.7, 1.3), g.uniform(-25, 25), g.uniform(.9, 1.1, 3); q, E = ((np.clip((z.astype(np.float32) - 114) * a * c3 + 114 + b, 0, 255)).astype(np.uint8) for z in (q, E))
        return tensor(q), tensor(E), torch.from_numpy(t), torch.from_numpy(y.copy()), torch.from_numpy(m.copy())
def perdida(p, y, m):
    p = p.float()[:, 0]; lp = Fn.logsigmoid(p); ln = Fn.logsigmoid(-p); s = p.sigmoid(); pos = (y >= .999).float(); n = pos.sum().clamp(min=1)
    return -(pos * (1 - s) ** 2 * lp + (1 - pos) * (1 - y) ** 4 * s ** 2 * ln * m).sum() / n
if __name__ == '__main__':
    nombre, horas = sys.argv[1], float(sys.argv[2]); t = (sys.argv + ['s'])[3] if len(sys.argv) > 3 else 's'; torch.manual_seed(0)
    base = cargar(red(t), f'mas_{t}.pt'); m = Contador(base).to(DEV)
    if len(sys.argv) > 4: m.load_state_dict(torch.load(sys.argv[4], map_location=DEV))
    F = lista_fsc('train'); N = pickle.load(open('contador.pkl', 'rb')); N = [x for x in N if os.path.exists('fotos/' + x[0])]; print('fsc', len(F), 'propias', len(N), flush=True)
    dl = torch.utils.data.DataLoader(Datos(F, N), batch_size=B, num_workers=8, pin_memory=True, persistent_workers=True, prefetch_factor=3)
    for q in m.modules():
        if isinstance(q, nn.BatchNorm2d): q.eval()
    bp = [p for n, p in m.named_parameters() if n.startswith('base')]; op = torch.optim.AdamW([dict(params=bp, lr=1.2e-4), dict(params=[p for n, p in m.named_parameters() if not n.startswith('base')], lr=8e-4)], weight_decay=.02); lr = [g['lr'] for g in op.param_groups]
    for p in bp: p.requires_grad_(True)
    ema = copy.deepcopy(m); sc = torch.amp.GradScaler('cuda'); T0 = time.time(); T = horas * 3600; ac = 0; val = lista_fsc('val'); random.Random(4).shuffle(val)
    for i, lote in enumerate(dl):
        a = (time.time() - T0) / T
        if a >= 1: break
        for g, l in zip(op.param_groups, lr): g['lr'] = l * min(1, (i + 1) / 300) * (.5 + .5 * math.cos(math.pi * a) + .01)
        x, e, tt, y, k = (z.to(DEV, non_blocking=True) for z in lote)
        with torch.autocast('cuda'): p = m(x.float() / 255, e.float() / 255, tt)
        L = perdida(p, y, k); op.zero_grad(set_to_none=True); sc.scale(L).backward(); sc.unscale_(op); nn.utils.clip_grad_norm_(m.parameters(), 5.); sc.step(op); sc.update(); ac += L.item()
        with torch.no_grad():
            d = min(.999, (i + 10) / (i + 100))
            for u, v in zip(ema.state_dict().values(), m.state_dict().values()):
                if u.dtype.is_floating_point: u.lerp_(v, 1 - d)
                else: u.copy_(v)
        if i % 200 == 199: print(i + 1, f'{a:.1%} {(time.time()-T0)/(i+1)*1000:.0f} ms pérdida {ac/200:.3f} {torch.cuda.max_memory_allocated()/1e9:.1f} GB', flush=True); ac = 0
        if i % 2500 == 2499: examen(ema, val[:80], 1, f'  val {i+1}'); torch.save(ema.state_dict(), nombre + '.pt')
    torch.save(ema.state_dict(), nombre + '.pt'); del dl; examen(ema, val[:300], 1, 'FINAL val'); print('FIN', i)
