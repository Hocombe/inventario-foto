import json,zipfile,csv,sys
sys.stdout.reconfigure(encoding='utf-8')
from preparar import MAPA,V
N={c['name'] for c in json.load(zipfile.ZipFile('descargas/lvis_v1_val.json.zip').open('lvis_v1_val.json'))['categories']}
OI={r[1] for r in csv.reader(open('descargas/oi/oidv7-class-descriptions-boxable.csv',encoding='utf8'))}
F=[l.split('|') for l in open('nuevas.txt',encoding='utf8').read().splitlines() if l and l[0]!='#']
viejas=[l.split('|') for l in open('../INVENTARIO-FOTO/herramientas/clases.txt',encoding='utf8').read().splitlines() if l and l[0]!='#']
print(len(F),'mal',[f for f in F if len(f)!=6])
import collections
for i in (0,1): print('repetidos',[k for k,n in collections.Counter([f[i] for f in F]+[f[i] for f in viejas]).items() if n>1])
l=[x for f in F for x in f[4].split(',') if x]; o=[x for f in F for x in f[5].split(',') if x]+[x for p in open('oi_viejas.txt',encoding='utf8').read().strip().split('|') for x in p.split(':')[1].split(',')]
print('LVIS no existe',[x for x in l if x not in N],'ya usado',[x for x in l if x in MAPA],'dobles',[k for k,n in collections.Counter(l).items() if n>1])
print('OI no existe',[x for x in o if x not in OI],'dobles',[k for k,n in collections.Counter(o).items() if n>1])
print('viejas mal',[p.split(':')[0] for p in open('oi_viejas.txt',encoding='utf8').read().strip().split('|') if p.split(':')[0] not in V])
print('sin datos',[f[0] for f in F if not f[4] and not f[5]])
print('OI sin usar',sorted(OI-set(o)))
