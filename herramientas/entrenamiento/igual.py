"""¿El ONNX da lo mismo que el modelo entrenado? Uso: igual.py s|m pesos"""
import onnxruntime as ort; from comun import *; from medir import fotos
t, w = sys.argv[1:3]; ref = red(t); viejo = copy.deepcopy(ref); ref.load_state_dict(torch.load(w, map_location='cpu'))
o = ort.SessionOptions(); o.intra_op_num_threads = 4; s = ort.InferenceSession(f'onnx/inventario-{t}.onnx', o, providers=['CPUExecutionProvider'])
F = [f for f in fotos(1) if len(f['cajas']) > 5][:12]; T = 0
for i, f in enumerate(F):
    im = leer(f['ruta']); H, W = (480, 640) if i % 2 else (384, 480); q = np.full((H, W, 3), 114, np.uint8); p = im[:H, :W]; q[:p.shape[0], :p.shape[1]] = p; x = (q[:, :, ::-1].transpose(2, 0, 1)[None] / 255).astype(np.float32)
    a = s.run(None, {s.get_inputs()[0].name: x})[0][0].T; bb = np.c_[a[:, :2] - a[:, 2:4] / 2, a[:, :2] + a[:, 2:4] / 2]; L = []
    for m in (ref, viejo):
        with torch.inference_mode(): b, c = decodificar(m, salidas(m, torch.from_numpy(x))[0])
        b, c = b[0].numpy(), c[0].numpy(); z = c.max(1) > .1; L.append((int(z.sum()), round(float(np.abs(bb - b)[z].max(initial=0)), 3), round(float(np.abs(a[:, 4:4 + NC] - c).max()), 4)))
    print(f['ruta'], H, W, '(cajas, dif px, dif seguridad) nuevo', L[0], '| actual', L[1])
