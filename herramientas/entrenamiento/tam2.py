"""Tamaño y umbral de la 1.3.0, con las mitades de elegir."""
from medir import *
m=cargar(red('m'),'mas_m.pt').to(DEV); R={}
for c,F in(('lvis',fotos(0)),('oi',fotos_oi(0))):
    for S in(640,800,960):
        r=R[c,S]=examen(m,F,0,S); A,E,G=r
        for i in(4,5,6):
            # F1 total sin las 10 clases con más errores sueltos: los montones mal etiquetados no deciden
            o=np.ones(NC,bool); o[np.argsort(-R[c,640][1][4])[:10]]=False; g=G>=8; f=2*A[i]/np.maximum(G+A[i]+E[i],1); a,e,n=A[i].sum(),E[i].sum(),G.sum(); a2,e2,n2=A[i][o].sum(),E[i][o].sum(),G[o].sum()
            print(c,S,round(UM[i],2),f'todo {a/n:.3f}/{a/(a+e):.3f} F1 {2*a/(n+a+e):.3f} | sin 10 peores {a2/n2:.3f}/{a2/(a2+e2):.3f} F1 {2*a2/(n2+a2+e2):.3f} | por objeto F1 {f[g].mean():.3f}',flush=True)
