"""Contador a ONNX. Uso: contador_exportar.py pesos salida"""
from contador import *; import onnx, onnxslim, onnxruntime as ort, subprocess
class S(nn.Module):
    def __init__(s, m): super().__init__(); s.m = m
    def forward(s, foto, ejemplo, tam): return s.m(foto, ejemplo, tam).sigmoid()
if __name__ == '__main__':
    m = Contador(cargar(red('s'), 'mas_s.pt')); m.load_state_dict(torch.load(sys.argv[1], map_location='cpu')); s = S(m).eval(); f = leer('train2017/000000145926.jpg'); f = cv2.resize(f, (640, 640)); x = tensor(f)[None].float() / 255; e = x[..., 200:328, 200:328]; t = torch.tensor([[40., 40.]])
    torch.onnx.export(s, (x, e, t), 'contador32.onnx', input_names=['foto', 'ejemplo', 'tam'], output_names=['mapa'], opset_version=17, dynamo=False, dynamic_axes={'foto': {2: 'h', 3: 'w'}, 'mapa': {2: 'h4', 3: 'w4'}})
    o = onnx.load('contador32.onnx'); del o.graph.value_info[:]; o = onnxslim.slim(o); del o.graph.value_info[:]; onnx.save(o, sys.argv[2]); subprocess.check_call([sys.executable, '../INVENTARIO-FOTO/herramientas/reducir_modelo.py', sys.argv[2]])
    r = ort.InferenceSession(sys.argv[2], providers=['CPUExecutionProvider']); a = r.run(None, {'foto': x.numpy(), 'ejemplo': e.numpy(), 'tam': t.numpy()})[0]
    with torch.inference_mode(): b = s(x, e, t).numpy()
    print(a.shape, 'dif', np.abs(a - b).max(), 'MB', os.path.getsize(sys.argv[2]) / 1e6, 'máx', a.max())
