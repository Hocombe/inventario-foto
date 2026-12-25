import pickle, copy, numpy as np, torch, cv2, sys
from torch.utils.data import Dataset
sys.stdout.reconfigure(encoding='utf-8')
from preparar import V, VIEJAS
from ultralytics import YOLOE
cv2.setNumThreads(0); DEV = 'cuda'; NC = len(V)
def leer(ruta): return cv2.imdecode(np.fromfile('fotos/' + ruta, np.uint8), 1)
def yoloe(pt='yoloe-26m-seg.pt'):
    m = YOLOE(pt); m.set_classes(V, m.get_text_pe(V)); return m
def cargar(m, pesos):
    """Pesos propios. Si se entrenaron con menos clases, las nuevas conservan lo que ya sabía el modelo original."""
    d = torch.load(pesos, map_location='cpu'); s = m.state_dict()
    for k, v in d.items():
        if v.shape == s[k].shape: s[k] = v
        else: q = s[k].clone(); q[:len(v)] = v.to(q.device); s[k] = q
    m.load_state_dict(s); return m
def red_vieja(t, pesos):
    m = YOLOE(f'yoloe-26{t}-seg.pt'); m.set_classes(V[:VIEJAS], m.get_text_pe(V[:VIEJAS])); m = m.model.eval(); c = m.model[-1]
    if not c.is_fused: c.fuse(m.pe)
    m = m.float(); m.load_state_dict(torch.load(pesos)); return m
def red(t='m'):
    """El modelo con el vocabulario ya fundido en la última capa, listo para seguir aprendiendo."""
    m = yoloe(f'yoloe-26{t}-seg.pt').model.eval(); c = m.model[-1]
    if not c.is_fused: c.fuse(m.pe)
    return m.float()
def salidas(m, x, idx=None):
    """Ramas en bruto (muchas-a-una y una-a-una), sin decodificar. Con idx, solo esas clases."""
    y = []; h = m.model[-1]
    for k in m.model[:-1]:
        x = x if k.f == -1 else (y[k.f] if isinstance(k.f, int) else [x if j == -1 else y[j] for j in k.f])
        x = k(x); y.append(x if k.i in m.save else None)
    f = [y[j] if j != -1 else x for j in h.f]
    def clase(s, q):
        if idx is None: return s(q)
        u = s[-1]; return torch.nn.functional.conv2d(s[:-1](q), u.weight[idx], u.bias[idx])
    def rama(cv2_, cv3_):
        b = f[0].shape[0]
        return dict(boxes=torch.cat([cv2_[i](f[i]).view(b, 4 * h.reg_max, -1) for i in range(3)], -1), scores=torch.cat([clase(cv3_[i], f[i]).flatten(2) for i in range(3)], -1), feats=f)
    return rama(h.cv2, h.cv3), rama(h.one2one_cv2, h.one2one_cv3)
def decodificar(m, r):
    from ultralytics.utils.tal import make_anchors, dist2bbox
    h = m.model[-1]; a, s = make_anchors(r['feats'], h.stride, .5); d = r['boxes'].permute(0, 2, 1)
    if h.reg_max > 1: b, n, _ = d.shape; d = d.view(b, n, 4, -1).softmax(3) @ torch.arange(h.reg_max, dtype=d.dtype, device=d.device)
    return dist2bbox(d, a, xywh=False) * s, r['scores'].permute(0, 2, 1).sigmoid()
