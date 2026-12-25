"""Contador de iguales: foto + un ejemplo -> mapa con un pico en cada objeto igual. Parte del reconocedor «s» de la aplicación."""
from comun import *
import json, random, os, math, torch.nn as nn, torch.nn.functional as Fn
META = 40     # tamaño (raíz del área) con el que el objeto entra en el modelo
LE = 128      # lado del recorte del ejemplo
class Contador(nn.Module):
    def __init__(s, base):
        super().__init__(); s.base = nn.ModuleList(base.model[:-1]); s.save = base.save; s.de = base.model[-1].f
        with torch.no_grad(): a, b = s.rasgos(torch.zeros(1, 3, 128, 128))
        s.r3 = nn.Conv2d(b.shape[1], 96, 1); s.r2 = nn.Conv2d(a.shape[1], 32, 1); s.n1 = nn.GroupNorm(8, 128); D = 128
        c = lambda i, o: nn.Sequential(nn.Conv2d(i, o, 3, padding=1), nn.GroupNorm(8, o), nn.SiLU())
        s.mezcla = nn.Sequential(c(D * 3 + 2, 128), c(128, 128), c(128, 64)); s.sal = nn.Conv2d(64, 1, 1); nn.init.constant_(s.sal.bias, -4.); s.esc = nn.Parameter(torch.ones(2) * 5)
    def rasgos(s, x):
        y = []
        for l in s.base:
            x = x if l.f == -1 else (y[l.f] if isinstance(l.f, int) else [x if j == -1 else y[j] for j in l.f]); x = l(x); y.append(x if (l.i in s.save or l.i == 2) else None)
        return y[2], y[s.de[0]] if s.de[0] != -1 else x
    def mapa(s, x):
        a, b = s.rasgos(x); return s.n1(torch.cat([Fn.interpolate(s.r3(b), scale_factor=2., mode='bilinear', align_corners=False), s.r2(a)], 1))
    def forward(s, foto, ejemplo, tam):   # tam [B,2]: ancho y alto del ejemplo dentro de su recorte, en píxeles
        f = s.mapa(foto); e = s.mapa(ejemplo); n = LE // 4; g = (torch.arange(n, device=f.device, dtype=f.dtype) + .5) * 4 - LE / 2; P = []
        for k in (.5, .25):   # todo el objeto y su centro
            mx = torch.sigmoid((tam[:, :1] * k - g.abs()[None]) / 1.5); my = torch.sigmoid((tam[:, 1:] * k - g.abs()[None]) / 1.5); w = my[:, None, :, None] * mx[:, None, None, :]
            P.append((e * w).sum((2, 3), keepdim=True) / w.sum((2, 3), keepdim=True).clamp(min=1e-3))
        nf = f / f.pow(2).sum(1, keepdim=True).add(1e-6).sqrt(); C = [(nf * (p / p.pow(2).sum(1, keepdim=True).add(1e-6).sqrt())).sum(1, keepdim=True) * s.esc[i] for i, p in enumerate(P)]
        return s.sal(s.mezcla(torch.cat([f, f * P[0], f * P[1], *C], 1)))
def recorte(im, x0, y0, lado_w, lado_h, W, H):
    """Trozo de la foto (con borde gris) llevado a W x H."""
    M = np.float32([[W / lado_w, 0, -x0 * W / lado_w], [0, H / lado_h, -y0 * H / lado_h]]); red = W / lado_w < .6
    if red:   # al reducir mucho, primero se promedia
        k = W / lado_w; z = cv2.resize(im, None, fx=k, fy=k, interpolation=cv2.INTER_AREA); return cv2.warpAffine(z, np.float32([[1, 0, -x0 * k], [0, 1, -y0 * k]]), (W, H), borderValue=(114,) * 3)
    return cv2.warpAffine(im, M, (W, H), flags=cv2.INTER_LINEAR, borderValue=(114,) * 3)
def recorte_ejemplo(im, c, meta=META):
    cx, cy = (c[0] + c[2]) / 2, (c[1] + c[3]) / 2; o = math.sqrt(max((c[2] - c[0]) * (c[3] - c[1]), 1)); L = LE * o / meta; return recorte(im, cx - L / 2, cy - L / 2, L, L, LE, LE), np.float32([(c[2] - c[0]) * meta / o, (c[3] - c[1]) * meta / o]).clip(4, LE)
def lista_fsc(parte):
    A = json.load(open('contar/annotation_FSC147_384.json')); L = []
    for i in json.load(open('contar/Train_Test_Val_FSC_147.json'))[parte]:
        if os.path.exists('contar/images_384_VarV2/' + i):
            a = A[i]; L.append(dict(ruta='../contar/images_384_VarV2/' + i, ej=[[min(p[0] for p in q), min(p[1] for p in q), max(p[0] for p in q), max(p[1] for p in q)] for q in a['box_examples_coordinates']], pt=np.float32(a['points'])))
    return L
def tensor(q): return torch.from_numpy(q[:, :, ::-1].transpose(2, 0, 1).copy())
@torch.inference_mode()
def mirar(m, im, ej, S=640, meta=META, tope=4):
    """Puntos [x, y, seguridad] de los iguales al ejemplo en toda la foto."""
    h, w = im.shape[:2]; o = math.sqrt(max((ej[2] - ej[0]) * (ej[3] - ej[1]), 1)); k = min(max(meta / o, S / max(h, w)*.999), tope * S / max(h, w)) ; k = max(k, S / max(h, w)); real = o * k   # nunca se reduce por debajo de la foto entera en S
    L = S / k; paso = L - min(L * .4, max(o * 2, L * .1)); E, t = recorte_ejemplo(im, ej, real if real < LE * .75 else LE * .75); R = []
    cort = lambda T: [0.] if T <= L * 1.001 else list(np.linspace(0, T - L, math.ceil((T - L) / paso) + 1))
    XS, YS = cort(w), cort(h); T = [(x, y) for y in YS for x in XS]; ex = tensor(E)[None].to(DEV).float() / 255; tt = torch.from_numpy(t)[None].to(DEV)
    for i in range(0, len(T), 8):
        q = torch.stack([tensor(recorte(im, x, y, L, L, S, S)) for x, y in T[i:i + 8]]).to(DEV).float() / 255; b = len(q)
        with torch.autocast('cuda'): p = m(q, ex.expand(b, -1, -1, -1), tt.expand(b, -1)).float().sigmoid()
        mx = Fn.max_pool2d(p, 3, 1, 1); z = (p == mx) & (p > .1)
        for n, _, yy, xx in z.nonzero().tolist():
            X, Y = T[i + n]; px, py = X + (xx + .5) * 4 / k, Y + (yy + .5) * 4 / k; b0 = min((xx + .5) * 4 if X > 0 else 1e9, (yy + .5) * 4 if Y > 0 else 1e9, S - (xx + .5) * 4 if X + L < w - 1 else 1e9, S - (yy + .5) * 4 if Y + L < h - 1 else 1e9)
            if 0 <= px < w and 0 <= py < h: R.append((px, py, float(p[n, 0, yy, xx]), b0))
    return unir(np.float32(R).reshape(-1, 4), ej)
def unir(R, ej, sep=.45):
    """Quita los repetidos: dos picos más juntos que una parte del tamaño del objeto son el mismo."""
    if not len(R): return R[:, :3]
    R = R[np.argsort(-R[:, 2])]; w, h = max(ej[2] - ej[0], 1), max(ej[3] - ej[1], 1); s = []
    for r in R:
        if not s or np.min(((np.float32(s)[:, 0] - r[0]) / w) ** 2 + ((np.float32(s)[:, 1] - r[1]) / h) ** 2) > sep ** 2: s.append(r)
    return np.float32(s)[:, :3]
def examen(m, L, nej=1, pinta=''):
    m.eval(); U = np.arange(.2, .65, .05); N = []; G = np.array([len(f['pt']) for f in L])
    for f in L:
        im = leer(f['ruta']); V = [mirar(m, im, e) for e in f['ej'][:nej]]; N.append([np.median([(v[:, 2] >= u).sum() if len(v) else 0 for v in V]) for u in U])
    N = np.array(N); r = np.abs(N - G[:, None]) / G[:, None]
    for j, u in enumerate(U): print(f'{pinta} umbral {u:.2f}: error mediano {np.median(r[:, j]):.1%}, medio {np.abs(N[:, j] - G).mean():.1f}, dentro del 10 % {np.mean(r[:, j] <= .1):.0%}, del 25 % {np.mean(r[:, j] <= .25):.0%}', flush=True)
    return N, G
