"""Convierte los pesos entrenados a ONNX para la aplicación. Uso: exportar.py s|m pesos
Salida reducida [1, 6, anclas]: caja (centro, ancho, alto), seguridad y clase. El móvil no tiene que recorrer 679 columnas."""
import onnx, onnxruntime as ort; from onnx import helper as H, TensorProto as T, numpy_helper as NH; from comun import *; from medir import fotos
t, w = sys.argv[1:3]; y = yoloe(f'yoloe-26{t}-seg.pt'); n = cargar(red(t), w); ref = copy.deepcopy(n)
y.model = n; r = y.export(format='onnx', imgsz=640, dynamic=True, simplify=True, opset=17, device='cpu')
g = onnx.load(r); d = f'onnx/inventario-{t}.onnx'; onnx.utils.extract_model(r, d, [g.graph.input[0].name], [g.graph.output[0].name])
m = onnx.load(d); G = m.graph; o = G.output[0].name; c = lambda k, v: G.initializer.append(NH.from_array(np.array(v, np.int64), k))
print('salida original', [q.dim_param or q.dim_value for q in G.output[0].type.tensor_type.shape.dim])
c('z0', [0]); c('z4', [4]); c('zN', [4 + NC]); c('e1', [1])
G.node.extend([H.make_node('Slice', [o, 'z0', 'z4', 'e1'], ['caja']), H.make_node('Slice', [o, 'z4', 'zN', 'e1'], ['clases']), H.make_node('ReduceMax', ['clases'], ['p'], axes=[1], keepdims=1),
    H.make_node('ArgMax', ['clases'], ['ci'], axis=1, keepdims=1), H.make_node('Cast', ['ci'], ['c'], to=T.FLOAT), H.make_node('Concat', ['caja', 'p', 'c'], ['salida'], axis=1)])
del G.output[:]; G.output.append(H.make_tensor_value_info('salida', T.FLOAT, [1, 6, None])); onnx.checker.check_model(m); onnx.save(m, d)
import subprocess; subprocess.check_call([sys.executable, '../INVENTARIO-FOTO/herramientas/reducir_modelo.py', d])
o = ort.SessionOptions(); o.intra_op_num_threads = 4; s = ort.InferenceSession(d, o, providers=['CPUExecutionProvider']); peor = [0, 0, 0]
for f in fotos(1)[:12]:
    im = leer(f['ruta']); q = np.full((480, 640, 3), 114, np.uint8); im = im[:480, :640]; q[:im.shape[0], :im.shape[1]] = im; x = (q[:, :, ::-1].transpose(2, 0, 1)[None] / 255).astype(np.float32)
    a = s.run(None, {s.get_inputs()[0].name: x})[0][0].T
    with torch.inference_mode(): b, k = decodificar(ref, salidas(ref, torch.from_numpy(x))[0])
    b, k = b[0].numpy(), k[0].numpy(); bb = np.c_[a[:, :2] - a[:, 2:4] / 2, a[:, :2] + a[:, 2:4] / 2]; z = k.max(1) > .25
    if z.any(): peor = [max(p, v) for p, v in zip(peor, (np.abs(bb - b)[z].max(), np.abs(a[:, 4] - k.max(1))[z].max(), int((a[z, 5] != k[z].argmax(1)).sum())))]
print('peor diferencia: px, seguridad, clases distintas', peor); import os; print('MB', os.path.getsize(d) / 1e6)
