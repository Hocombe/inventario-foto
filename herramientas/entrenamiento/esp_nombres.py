"""especies.txt: una línea por especie, en el orden del modelo: científico|nombre en español|tipo|familia"""
import json, zipfile, io, csv, sys, collections
sys.stdout.reconfigure(encoding='utf-8')
C = [k.split('_') for k, _ in sorted(json.load(open('especies/clases.json', encoding='utf8')).items(), key=lambda t: t[1])]
sci = [' '.join(k[6:]) for k in C]; z = zipfile.ZipFile('especies/dwca/t.zip'); abre = lambda n: csv.DictReader(io.TextIOWrapper(z.open(n), 'utf8'))
S = set(sci); ids = {}
for r in abre('taxa.csv'):
    if r['taxonRank'] == 'species' and r['scientificName'] in S: ids.setdefault(r['scientificName'], r['id'])
V = collections.defaultdict(list)
for r in abre('VernacularNames-spanish.csv'):
    v = r['vernacularName'].strip()
    if v and '|' not in v and len(v) < 60: V[r['id']].append((0 if r['countryCode'] == 'ES' or 'spa' in r['locality'].lower() else 1 if not r['locality'] else 2, v))
T = {'Aves': 'ave', 'Mammalia': 'mamífero', 'Reptilia': 'reptil', 'Amphibia': 'anfibio', 'Insecta': 'insecto', 'Arachnida': 'arácnido', 'Actinopterygii': 'pez', 'Elasmobranchii': 'pez', 'Plantae': 'planta', 'Fungi': 'seta u hongo', 'Mollusca': 'molusco', 'Animalia': 'otro animal'}
L = []
for k, s in zip(C, sci):
    n = min(V.get(ids.get(s), []), key=lambda t: t[0], default=(9, ''))[1]; n = n[:1].upper() + n[1:].lower() if n.isupper() else n[:1].upper() + n[1:]
    L.append('|'.join([s, n, T.get(k[3]) or T.get(k[2]) or T[k[1]], k[5]]))
open('especies/especies.txt', 'w', encoding='utf8', newline='\n').write('\n'.join(L))
print(len(L), 'con nombre español', sum(l.split('|')[1] != '' for l in L), 'sin taxón', sum(s not in ids for s in sci)); print(collections.Counter(l.split('|')[2] for l in L)); print(L[4], L[3111], L[9000], [l for l in L if l.split('|')[0] in ('Passer domesticus', 'Quercus robur', 'Amanita muscaria', 'Felis catus', 'Thunnus thynnus','Sciurus vulgaris','Ciconia ciconia')])
# Nombres comunes de géneros y familias, para cuando no se distingue la especie: G|género|nombre
gr = {k[5] for k in C} | {k[6] for k in C}; ig = {}
for r in abre('taxa.csv'):
    if r['taxonRank'] in ('genus', 'family') and r['scientificName'] in gr: ig.setdefault(r['scientificName'], r['id'])
G = []
for s in sorted(gr):
    n = min(V.get(ig.get(s), []), key=lambda t: t[0], default=(9, ''))[1]
    if n and n.lower() != s.lower(): G.append(f'G|{s}|{n[:1].upper() + n[1:]}')
open('especies/especies.txt', 'a', encoding='utf8', newline='\n').write('\n' + '\n'.join(G)); print(len(gr), len(G), [g for g in G if g.split('|')[1] in ('Asteraceae', 'Sympetrum', 'Alaudidae', 'Quercus')])
