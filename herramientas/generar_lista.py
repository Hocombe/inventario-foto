"""Escribe app/modelo/clases.json a partir de clases.txt. Los modelos salen de entrenamiento/exportar.py."""
import json, pathlib
aqui = pathlib.Path(__file__).parent
filas = [l.split('|') for l in (aqui/'clases.txt').read_text('utf8').splitlines() if l and l[0] != '#']
assert len({f[0] for f in filas}) == len(filas) and all(len(f) == 4 for f in filas)
(aqui.parent/'app'/'modelo'/'clases.json').write_text(json.dumps([dict(en=a, uno=b, varios=c, grupo=e) for a, b, c, e in filas], ensure_ascii=False, indent=0), 'utf8', newline='\n')
print(len(filas), 'clases')
