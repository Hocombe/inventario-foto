import onnx,onnxslim,numpy as np,onnxruntime as ort,subprocess,sys,os
m=onnx.load('especies/e384.onnx'); del m.graph.value_info[:]
m=onnxslim.slim(m); del m.graph.value_info[:]; onnx.save(m,'especies/especies.onnx')
subprocess.check_call([sys.executable,'../INVENTARIO-FOTO/herramientas/reducir_modelo.py','especies/especies.onnx'])
x=np.random.rand(1,3,384,384).astype('f'); a,b=[ort.InferenceSession(p,providers=['CPUExecutionProvider']).run(None,{'foto':x})[0] for p in('especies/e384.onnx','especies/especies.onnx')]
print('dif',np.abs(a-b).max(),os.path.getsize('especies/especies.onnx')/1e6); m=onnx.load('especies/especies.onnx'); import collections; print(collections.Counter(n.op_type for n in m.graph.node))
