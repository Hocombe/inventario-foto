"""Exporta YOLOE-26 con el vocabulario de clases.txt a ONNX para el navegador.
Uso: python exportar_modelo.py s|m   (se ejecuta en una carpeta de trabajo)"""
import json, sys, pathlib, onnx
from ultralytics import YOLOE
t = sys.argv[1]
aqui = pathlib.Path(__file__).parent
filas = [l.split('|') for l in (aqui/'clases.txt').read_text('utf8').splitlines() if l and l[0] != '#']
assert len({f[0] for f in filas}) == len(filas) and all(len(f) == 4 for f in filas)
m = YOLOE(f'yoloe-26{t}-seg.pt'); n = [f[0] for f in filas]
m.set_classes(n, m.get_text_pe(n))
r = m.export(format='onnx', imgsz=640, dynamic=True, simplify=True, opset=17)
g = onnx.load(r); print([(o.name, [d.dim_param or d.dim_value for d in o.type.tensor_type.shape.dim]) for o in g.graph.output])
d = aqui.parent/'app'/'modelo'
onnx.utils.extract_model(r, str(d/f'inventario-{t}.onnx'), [g.graph.input[0].name], [g.graph.output[0].name])
(d/'clases.json').write_text(json.dumps([dict(en=a, uno=b, varios=c, grupo=e) for a, b, c, e in filas], ensure_ascii=False, indent=0), 'utf8')
print(len(filas), 'clases')
