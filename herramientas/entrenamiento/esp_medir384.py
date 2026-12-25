import json,numpy as np,cv2,onnxruntime as ort,sys,collections
sys.stdout.reconfigure(encoding='utf-8'); N=[l.split('|') for l in open('especies/especies.txt',encoding='utf8')]; I={n[0]:i for i,n in enumerate(N)}; o=ort.SessionOptions(); o.intra_op_num_threads=6
s=ort.InferenceSession('especies/e384.onnx',o,providers=['CPUExecutionProvider']); L=json.load(open('especies/fotos.json')); G=np.array([n[0].split()[0] for n in N]); R=[]
for ic,sp,c,i,_ in L[::int(sys.argv[1])]:
    im=cv2.imdecode(np.fromfile(f'especies/fotos/{i}.jpg',np.uint8),1); h,w=im.shape[:2]; l=min(h,w); im=im[(h-l)//2:(h+l)//2,(w-l)//2:(w+l)//2]; x=cv2.resize(im,(384,384),interpolation=cv2.INTER_AREA)[:,:,::-1].transpose(2,0,1)[None].astype('f')/255
    p=s.run(None,{'foto':x})[0][0]; k=p.argsort()[::-1][:5]; g=collections.defaultdict(float)
    for j in p.argsort()[::-1][:60]: g[G[j]]+=p[j]
    b=max(g,key=g.get); R.append((ic,c,N[k[0]][0]==sp,sp in [N[j][0] for j in k],b==sp.split()[0],p[k[0]],g[b]))
for ic in ['']+sorted({r[0] for r in R}):
    q=[r for r in R if r[1] and (not ic or r[0]==ic)]; print(ic or 'TODAS',len(q),'primera',round(np.mean([r[2] for r in q]),2),'entre 5',round(np.mean([r[3] for r in q]),2),'género',round(np.mean([r[4] for r in q]),2))
d=[r for r in R if not r[1]]; print('desconocidas',len(d),'género bien',round(np.mean([r[4] for r in d]),2))
for u in(.3,.5,.6,.7,.8): q=[r for r in R if r[5]>=u]; e=[r for r in R if r[5]<u and r[6]>=u]; print(u,'se atreve con especie',round(len(q)/len(R),2),'y acierta',round(np.mean([r[2] for r in q]),2),'| solo género',len(e),round(np.mean([r[4] for r in e]),2) if e else '')
