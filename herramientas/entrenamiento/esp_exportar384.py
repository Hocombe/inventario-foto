"""Exporta el clasificador de especies (birder, Apache-2.0) a ONNX: entrada [1,3,384,384] en 0-1, salida [1,10000] probabilidades."""
import torch, json, birder, os, numpy as np, sys
sys.stdout.reconfigure(encoding='utf-8')
net, info = birder.load_model_with_cfg('especies/hieradet_d_small_dino-v2-inat21.json','especies/hieradet_d_small_dino-v2-inat21.pt') if False else birder.load_pretrained_model('hieradet_d_small_dino-v2-inat21', dst='especies/hieradet_d_small_dino-v2-inat21.pt', inference=True)
c=info.class_to_idx; print(len(c), list(c.items())[:3], info.rgb_stats); json.dump(c, open('especies/clases384.json','w',encoding='utf8'), ensure_ascii=False)
class M(torch.nn.Module):
    def __init__(s): super().__init__(); s.n=net; s.register_buffer('m',torch.tensor(info.rgb_stats['mean']).view(1,3,1,1)); s.register_buffer('d',torch.tensor(info.rgb_stats['std']).view(1,3,1,1))
    def forward(s,x): return s.n((x-s.m)/s.d).softmax(-1)
m=M().eval(); x=torch.rand(1,3,384,384)
torch.onnx.export(m,(x,),'especies/e384.onnx',input_names=['foto'],output_names=['p'],opset_version=17,dynamo=False)
import onnxruntime as ort; a=ort.InferenceSession('especies/e384.onnx',providers=['CPUExecutionProvider']).run(None,{'foto':x.numpy()})[0]
with torch.inference_mode(): print('dif',np.abs(a-m(x).numpy()).max(), os.path.getsize('especies/e384.onnx')/1e6)
