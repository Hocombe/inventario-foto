"""Guarda los pesos en 16 bits y los devuelve a 32 al cargar: la mitad de descarga."""
import onnx, sys, numpy as np
from onnx import numpy_helper as nh, helper as h, TensorProto as T
m = onnx.load(sys.argv[1]); g = m.graph; casts = []
for i in list(g.initializer):
    if i.data_type == T.FLOAT and np.prod(i.dims) > 256:
        a = nh.to_array(i); assert np.abs(a).max() < 65000
        g.initializer.remove(i); g.initializer.append(nh.from_array(a.astype(np.float16), i.name+'_16'))
        casts.append(h.make_node('Cast', [i.name+'_16'], [i.name], to=T.FLOAT, name=i.name+'_cast'))
for c in reversed(casts): g.node.insert(0, c)
onnx.checker.check_model(m); onnx.save(m, sys.argv[1])
