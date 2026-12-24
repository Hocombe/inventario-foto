"""Mide aciertos con COCO128. Uso: medir_modelo.py s|m tamaño carpeta_coco128"""
import sys, json, pathlib, numpy as np, onnxruntime as ort, cv2, time, ast
t, S, raiz = sys.argv[1], int(sys.argv[2]), pathlib.Path(sys.argv[3])
app = pathlib.Path(__file__).parent.parent/'app'/'modelo'
C = [c['en'] for c in json.loads((app/'clases.json').read_text('utf8'))]
import ultralytics; from ultralytics.utils import YAML
coco = YAML.load(pathlib.Path(ultralytics.__file__).parent/'cfg/datasets/coco128.yaml')['names']
eq = {'couch':'sofa','dining table':'table','tv':'television','remote':'remote control','cell phone':'cell phone','microwave':'microwave oven','sports ball':'ball','keyboard':'computer keyboard','mouse':'computer mouse','cup':'cup'}
mapa = {i: C.index(eq.get(n, n)) for i, n in coco.items() if eq.get(n, n) in C}
# familias que en COCO son una sola clase
fam = {'office chair':'chair','armchair':'chair','stool':'chair','desk':'table','computer monitor':'television','drinking glass':'cup','magazine':'book','notebook':'book'}
F = [C.index(fam.get(c, c)) for c in C]
o = ort.SessionOptions(); o.intra_op_num_threads = 4
s = ort.InferenceSession(str(app/f'inventario-{t}.onnx'), o, providers=['CPUExecutionProvider'])
def iou(a, b):
    x1=np.maximum(a[0],b[:,0]);y1=np.maximum(a[1],b[:,1]);x2=np.minimum(a[2],b[:,2]);y2=np.minimum(a[3],b[:,3])
    i=np.clip(x2-x1,0,None)*np.clip(y2-y1,0,None);return i/((a[2]-a[0])*(a[3]-a[1])+(b[:,2]-b[:,0])*(b[:,3]-b[:,1])-i+1e-9)
R = {u: [0,0,0] for u in (.15,.2,.25,.3,.35,.4,.5)}; gt=0; T=time.time(); n=0
for f in sorted((raiz/'images/train2017').glob('*.jpg')):
    im = cv2.imdecode(np.fromfile(f, np.uint8), 1); h, w = im.shape[:2]; k = S/max(h, w)
    H, W = int(np.ceil(h*k/32)*32), int(np.ceil(w*k/32)*32)
    q = np.full((H, W, 3), 114, np.uint8); r = cv2.resize(im, (round(w*k), round(h*k))); q[:r.shape[0], :r.shape[1]] = r
    y = s.run(None, {s.get_inputs()[0].name: (q[:, :, ::-1].transpose(2,0,1)[None]/255).astype(np.float32)})[0][0].T
    p = y[:, 4:4+len(C)]; c = p.argmax(1); v = p.max(1)
    B = np.c_[y[:,0]-y[:,2]/2, y[:,1]-y[:,3]/2, y[:,0]+y[:,2]/2, y[:,1]+y[:,3]/2]/k
    lab = raiz/'labels/train2017'/(f.stem+'.txt'); G=[]
    if lab.exists():
        for l in lab.read_text().splitlines():
            a = l.split(); 
            if int(a[0]) in mapa: x,Y,ww,hh = map(float, a[1:5]); G.append([mapa[int(a[0])], (x-ww/2)*w,(Y-hh/2)*h,(x+ww/2)*w,(Y+hh/2)*h])
    G=np.array(G).reshape(-1,5); gt+=len(G); valid=set(mapa.values()); n+=1
    m=v>.15; b,c1,v1=B[m],c[m],v[m]; keep=[]
    for i in np.argsort(-v1):
        if not keep or iou(b[i], b[keep]).max()<.6: keep.append(i)
    for u in R:
        usados=set()
        for i in keep:
            if v1[i]<u or F[c1[i]] not in valid: continue
            ok=False
            if len(G):
                z=iou(b[i],G[:,1:])*(G[:,0]==F[c1[i]]); z[list(usados)]=0
                if z.max()>=.5: usados.add(int(z.argmax())); ok=True
            R[u][0 if ok else 1]+=1
print(t,S,'objetos',gt,'ms/foto',round((time.time()-T)/n*1000))
for u,(a,b,_) in R.items(): print(f'  umbral {u}: encuentra {a/gt:.0%}  acierta {a/(a+b):.0%}  F1 {2*a/(gt+a+b):.3f}')
