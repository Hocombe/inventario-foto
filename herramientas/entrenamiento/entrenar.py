"""Afina YOLOE-26m con LVIS. Uso: entrenar.py nombre horas_max s|m [avance_inicial pesos] [--ensayo]
Clase comprobada en la foto: aprende de la etiqueta. Sin comprobar: imita al modelo original para no olvidar."""
import gc, queue, threading, copy, json, math, random, sys, time, types, collections, pathlib
from comun import *
from torch.utils.data import DataLoader, WeightedRandomSampler
S = 640
class Fotos(Dataset):
    def __init__(s, F): s.F = F
    def __len__(s): return len(s.F)
    def __getitem__(s, i):
        f = s.F[i]; im = leer(f['ruta']); h, w = im.shape[:2]; c = np.array(f['cajas'], np.float32).reshape(-1, 5) * ([1, w, h, w, h] if f.get('rel') else 1); c = c.astype(np.float32)
        k = S / max(h, w) * (random.uniform(.6, 1) if random.random() < .35 else random.uniform(1, 1.6)); H, W = round(h * k), round(w * k)
        im = cv2.resize(im, (W, H)); q = np.full((S, S, 3), 114, np.uint8)
        dx, dy = random.randint(min(0, S - W), max(0, S - W)), random.randint(min(0, S - H), max(0, S - H))
        x1, y1, x2, y2 = max(dx, 0), max(dy, 0), min(dx + W, S), min(dy + H, S); q[y1:y2, x1:x2] = im[y1 - dy:y2 - dy, x1 - dx:x2 - dx]
        b = c[:, 1:] * k + [dx, dy, dx, dy]; ar = (b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1]); r = b.clip(0, S); ar2 = (r[:, 2] - r[:, 0]) * (r[:, 3] - r[:, 1])
        ok = (ar2 > .3 * ar) & ((r[:, 2:] - r[:, :2]).min(1) > 3) if len(c) else np.zeros(0, bool)
        M = np.zeros(NC, np.float32); M[list(f['comp'] | f['neg'])] = 1
        M[list(set(c[~ok, 0].astype(int)))] = 0   # recortado a medias: ni sí ni no
        r, cl = r[ok], c[ok, 0]
        if random.random() < .5: q = q[:, ::-1]; r = r.copy(); r[:, [0, 2]] = S - r[:, [2, 0]]
        if random.random() < .8:
            z = cv2.cvtColor(q.copy(), cv2.COLOR_BGR2HSV).astype(np.int16); z[..., 0] = (z[..., 0] + random.randint(-3, 3)) % 180
            z[..., 1] = z[..., 1] * random.uniform(.5, 1.5); z[..., 2] = z[..., 2] * random.uniform(.55, 1.4); q = cv2.cvtColor(np.clip(z, 0, 255).astype(np.uint8), cv2.COLOR_HSV2BGR)
        x = np.c_[(r[:, 0] + r[:, 2]) / 2, (r[:, 1] + r[:, 3]) / 2, r[:, 2] - r[:, 0], r[:, 3] - r[:, 1]] / S
        return torch.from_numpy(q[:, :, ::-1].transpose(2, 0, 1).copy()), torch.from_numpy(cl.astype(np.float32)), torch.from_numpy(x.astype(np.float32)), torch.from_numpy(M)
def juntar(L):
    return dict(img=torch.stack([l[0] for l in L]), cls=torch.cat([l[1] for l in L]), bboxes=torch.cat([l[2] for l in L]), batch_idx=torch.cat([torch.full((len(l[1]),), i, dtype=torch.float32) for i, l in enumerate(L)]), M=torch.stack([l[3] for l in L]))
def lotes(F, peso, B, hilos=5, cola=6):
    """Hilos en vez de procesos: cada proceso con CUDA reserva unos 2,5 GB."""
    from concurrent.futures import ThreadPoolExecutor
    ds = Fotos(F); p = np.cumsum(np.array(peso, np.float64)); p /= p[-1]; az = np.random.default_rng(int(time.time()))
    def uno(i):
        for _ in range(20):
            try: return ds[i]
            except MemoryError: gc.collect(); time.sleep(3)
        raise MemoryError('sin memoria durante un minuto')
    with ThreadPoolExecutor(hilos) as ex:
        q = collections.deque()
        while True:
            while len(q) < cola: q.append([ex.submit(uno, int(i)) for i in np.searchsorted(p, az.random(B))])
            yield juntar([f.result() for f in q.popleft()])
class Mixta:
    """BCE con objetivo real donde hay comprobación y con el del maestro donde no."""
    def __call__(s, p, t):
        t = torch.where(s.M, t, torch.maximum(t, s.maestro)); return torch.nn.functional.binary_cross_entropy_with_logits(p, t, reduction='none')
VIEJO = dict(m='inv2.pt', s='invs.pt')   # los de la 1.2.0: punto de partida y maestro de las 128 de siempre
K = 192   # clases por paso: las comprobadas en el lote y una muestra del resto
def main():
    nombre, horas = sys.argv[1], float(sys.argv[2]); ensayo = '--ensayo' in sys.argv; B = 16; tam = sys.argv[3]; ar = [a for a in sys.argv[4:] if a != '--ensayo']; av0 = float(ar[0]) if ar else 0
    torch.manual_seed(0); random.seed(0); np.random.seed(0); torch.backends.cudnn.benchmark = True
    from ultralytics.utils.loss import v8DetectionLoss
    D = pickle.load(open('datos2.pkl', 'rb'))
    if ensayo: F = [f for f in D['val'].values() if f['ruta'].startswith('val2017') and f['cajas']]
    else:
        coco128 = {l.strip() for l in open('coco128.txt')} if pathlib.Path('coco128.txt').exists() else set()
        F = [f for f in D['train'].values() if f['cajas'] or len(f['neg']) >= 3] + [f for f in D['val'].values() if f['ruta'].startswith('train2017') and f['cajas']]
        hay = {f'oi/train/{x.name}' for x in pathlib.Path('fotos/oi/train').glob('*.jpg')}; F += [f for f in pickle.load(open('oi.pkl', 'rb'))['train'].values() if f['ruta'] in hay and f['cajas']]
        F = [f for f in F if f['ruta'].split('/')[1] not in coco128]
    n = collections.Counter(c for f in F for c in {b[0] for b in f['cajas']}); rep = {c: max(1, math.sqrt(.02 * len(F) / k)) for c, k in n.items()}
    peso = [min(6, max((rep[b[0]] for b in f['cajas']), default=.4)) for f in F]
    ma = red(tam).to(DEV).eval().requires_grad_(False); mv = red_vieja(tam, VIEJO[tam]).to(DEV).eval().requires_grad_(False); al = cargar(red(tam), VIEJO[tam]).to(DEV)
    if ar: al.load_state_dict(torch.load(ar[1]))
    ema = copy.deepcopy(al).eval().requires_grad_(False)
    al.args = types.SimpleNamespace(box=7.5, cls=.5, dfl=1.5, epochs=1)
    grupos = {'fondo': [], 'cuello': []}
    for k, m in enumerate(al.model):
        for p in m.parameters(): p.requires_grad_(k > 4 and p.is_floating_point()); (grupos['fondo' if k <= 10 else 'cuello'].append(p) if p.requires_grad else None)
    h = al.model[-1]
    usadas = {id(p) for r in (h.cv2, h.cv3, h.one2one_cv2, h.one2one_cv3) for p in r.parameters()}; sobra = {id(p) for p in h.parameters()} - usadas
    for g in grupos: grupos[g] = [p for p in grupos[g] if id(p) not in sobra]
    LR = 1e-4; opt = torch.optim.AdamW([dict(params=grupos['fondo'], lr=LR * .2, base=LR * .2), dict(params=grupos['cuello'], lr=LR, base=LR)], weight_decay=1e-4)
    P = [v8DetectionLoss(al, tal_topk=10), v8DetectionLoss(al, tal_topk=7, tal_topk2=1)]; mix = [Mixta(), Mixta()]
    for p, m in zip(P, mix):
        p.bce = m; p.nc = K; p.no = K + 4 * p.reg_max
        for q in ('assigner', 'assigner2'):
            if hasattr(p, q): getattr(p, q).num_classes = K
    N = 120 if ensayo else 10**9; dl = lotes(F, peso, B); D = None; gc.collect()
    al.eval()   # normalización congelada: lotes pequeños
    esc = torch.amp.GradScaler('cuda'); t0 = None; T = horas * 3600; mm = collections.deque(maxlen=200); print('fotos', len(F), flush=True); pv = [p for p in al.parameters() if p.requires_grad]
    for i, b in enumerate(dl):
        if t0 is None: t0 = time.time()
        av = min(1, i / N if ensayo else av0 + (1 - av0) * (time.time() - t0) / T)
        if av >= 1: break
        for g in opt.param_groups: g['lr'] = g['base'] * min(1, (i + 1) / 300) * (.03 + .97 * (1 + math.cos(math.pi * av)) / 2)
        b = {k: v.to(DEV, non_blocking=True) for k, v in b.items()}; x = b['img'].float() / 255
        pos = torch.zeros(NC, device=DEV); pos[b['cls'].long()] = 4; pr = pos + 2 * b['M'].amax(0) + torch.rand(NC, device=DEV); idx = pr.topk(K).indices.sort().values
        mapa = torch.full((NC,), -1, device=DEV); mapa[idx] = torch.arange(K, device=DEV); b['cls'] = mapa[b['cls'].long()].float(); b['M'] = b['M'][:, idx]; assert (b['cls'] >= 0).all()
        nv = int((idx < VIEJAS).sum())
        with torch.autocast('cuda'):
            with torch.no_grad():
                rm, rv = salidas(ma, x, idx), salidas(mv, x, idx[:nv])
                for q in (0, 1): rm[q]['scores'][:, :nv] = rv[q]['scores']
            ra = salidas(al, x, idx)
        L = 0; det = []
        for j in (0, 1):
            mix[j].M = b['M'].bool()[:, None]; mix[j].maestro = rm[j]['scores'].float().sigmoid().permute(0, 2, 1)
            r = dict(boxes=ra[j]['boxes'].float(), scores=ra[j]['scores'].float(), feats=ra[j]['feats']); l, d = P[j].loss(r, b); L = L + (.6, .4)[j] * l.sum() / B; det.append([float(q) for q in l.detach() / B])
        if not torch.isfinite(L): print('pérdida no finita', i, flush=True); opt.zero_grad(); continue
        opt.zero_grad(); esc.scale(L).backward(); esc.unscale_(opt); torch.nn.utils.clip_grad_norm_(pv, 10.); esc.step(opt); esc.update()
        with torch.no_grad():
            d = min(.9995, (1 + i) / (10 + i))
            for a, c in zip(ema.parameters(), al.parameters()):
                if c.requires_grad: a.lerp_(c, 1 - d)
        mm.append(det[0])
        if i % (20 if ensayo else 500) == 0: print(i, f'{av:.1%}', f'{(time.time()-t0)/(i+1)*1000:.0f} ms/lote', 'caja/clase/borde', np.round(np.mean(mm, 0), 2), f'{torch.cuda.max_memory_allocated()/1e9:.1f} GB', flush=True)
        if not ensayo and i % 1000 == 999: torch.save(ema.state_dict(), f'{nombre}.tmp'); pathlib.Path(f'{nombre}.tmp').replace(f'{nombre}.pt')
    if not ensayo: torch.save(ema.state_dict(), f'{nombre}.pt')
    import medir; medir.tramos(nombre, medir.examen(ema, medir.fotos(0)[:400] if ensayo else medir.fotos(0))); print('FIN', i, 'lotes', flush=True)
if __name__ == '__main__': main()
