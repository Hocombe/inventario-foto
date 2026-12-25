// Interpreta lo que dice el identificador de especies.
let lista; const COMUN = new Map(); // nombres corrientes de géneros y familias
export const especies = async () => lista ||= (await (await fetch('modelo/especies.txt')).text()).split('\n').filter(l => { if (!l.startsWith('G|')) return l; const [, g, n] = l.split('|'); COMUN.set(g, n); return false; }).map(l => { const [sci, es, tipo, familia] = l.split('|'); return { sci, es, tipo, familia, genero: sci.split(' ')[0] }; });
/** p: [[índice, probabilidad]…] de más a menos. Se queda en el género o la familia cuando no está claro cuál es. */
export function interpretar(p, E) {
  const suma = k => { const m = new Map(); for (const [i, v] of p) m.set(E[i][k], (m.get(E[i][k]) || 0) + v); return [...m].sort((a, b) => b[1] - a[1])[0]; };
  const [i, v] = p[0], e = E[i], [gen, vg] = suma('genero'), [fam, vf] = suma('familia'), [tipo, vt] = suma('tipo');
  const nivel = v >= .6 ? 'especie' : vg >= .6 ? 'genero' : vf >= .6 ? 'familia' : 'duda';
  const titulo = { especie: e.es || e.sci, genero: COMUN.get(gen) || `Género ${gen}`, familia: COMUN.get(fam) || `Familia ${fam}`, duda: vt >= .6 ? `${tipo[0].toUpperCase() + tipo.slice(1)} sin identificar` : 'No lo reconozco' }[nivel], seguridad = { especie: v, genero: vg, familia: vf, duda: v }[nivel];
  return { nivel, titulo, sci: nivel === 'especie' ? e.sci : nivel === 'genero' ? `género ${gen}` : nivel === 'familia' ? `familia ${fam}` : '', tipo: vt >= .5 ? tipo : '', seguridad, comer: /planta|seta/.test(tipo), otras: p.slice(nivel === 'especie' ? 1 : 0, 4).filter(([, q]) => q > .03).map(([j, q]) => ({ ...E[j], p: q })) };
}
