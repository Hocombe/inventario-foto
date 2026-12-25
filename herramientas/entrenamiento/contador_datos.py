"""Fotos de LVIS y Open Images con 4 o más objetos de una clase bien contada, para el contador."""
from preparar import *; import pickle, collections, random
random.seed(2); R = []; n = collections.Counter()
D = pickle.load(open('datos2.pkl', 'rb'))['train']; O = pickle.load(open('oi.pkl', 'rb'))['train']
for F, lv in ((D, True), (O, False)):
    K = list(F.values()); random.shuffle(K)
    for f in K:
        for c in f['comp']:
            b = [q[1:] for q in f['cajas'] if q[0] == c]
            if len(b) >= 4 and n[c] < 250: n[c] += 1; R.append((f['ruta'], bool(f.get('rel')), c, np.float32(b)))
pickle.dump(R, open('contador.pkl', 'wb')); print(len(R), len(n), n.most_common(5)); print(R[0], R[-1][:3])
