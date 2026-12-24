"""Convierte los pesos entrenados a ONNX para la aplicación. Uso: exportar.py s|m pesos"""
import onnx, onnxruntime as ort; from comun import *; from medir import fotos
t, w = sys.argv[1:3]; y = yoloe(f'yoloe-26{t}-seg.pt'); n = red(t); n.load_state_dict(torch.load(w, map_location='cpu')); ref = copy.deepcopy(n)
y.model = n; r = y.export(format='onnx', imgsz=640, dynamic=True, simplify=True, opset=17, device='cpu')
g = onnx.load(r); print([(o.name, [d.dim_param or d.dim_value for d in o.type.tensor_type.shape.dim]) for o in g.graph.output])
d = f'onnx/inventario-{t}.onnx'; onnx.utils.extract_model(r, d, [g.graph.input[0].name], [g.graph.output[0].name])
import subprocess; subprocess.check_call([sys.executable, '../INVENTARIO-FOTO/herramientas/reducir_modelo.py', d])
o = ort.SessionOptions(); o.intra_op_num_threads = 4; s = ort.InferenceSession(d, o, providers=['CPUExecutionProvider']); v = ort.InferenceSession(f'../INVENTARIO-FOTO/app/modelo/inventario-{t}.onnx', o, providers=['CPUExecutionProvider'])
print('entradas y salidas', [(i.name, i.shape) for i in s.get_inputs() + s.get_outputs()], 'antes', [(i.name, i.shape) for i in v.get_inputs() + v.get_outputs()])
for f in fotos(1)[:6]:
    im = leer(f['ruta']); q = np.full((480, 640, 3), 114, np.uint8); q[:im.shape[0], :im.shape[1]] = im[:480, :640]; x = (q[:, :, ::-1].transpose(2, 0, 1)[None] / 255).astype(np.float32)
    a = s.run(None, {s.get_inputs()[0].name: x})[0][0].T
    with torch.inference_mode(): b, c = decodificar(ref, salidas(ref, torch.from_numpy(x))[0])
    b, c = b[0].numpy(), c[0].numpy(); bb = np.c_[a[:, :2] - a[:, 2:4] / 2, a[:, :2] + a[:, 2:4] / 2]; z = c.max(1) > .1
    print(f['ruta'], 'cajas', z.sum(), 'dif. px', np.abs(bb - b)[z].max().round(3), 'dif. seguridad', np.abs(a[:, 4:4 + NC] - c).max().round(4))
