// Almacén local (IndexedDB) y cálculos de inventario.
const abrir = new Promise((si, no) => {
  const r = indexedDB.open('inventario-foto', 1);
  r.onupgradeneeded = () => { for (const t of ['sitios', 'recuentos', 'fotos', 'fichas']) r.result.createObjectStore(t, { keyPath: 'id' }); };
  r.onsuccess = () => si(r.result); r.onerror = () => no(r.error);
});
const pedir = async (tabla, modo, f) => {
  const db = await abrir;
  return new Promise((si, no) => {
    const t = db.transaction(tabla, modo), r = f(t.objectStore(tabla));
    t.oncomplete = () => si(r?.result); t.onerror = t.onabort = () => no(t.error || new Error('No se pudo guardar. ¿Queda espacio en el dispositivo?'));
  });
};
export const todos = t => pedir(t, 'readonly', s => s.getAll());
export const uno = (t, id) => pedir(t, 'readonly', s => s.get(id));
export const guardar = (t, o) => pedir(t, 'readwrite', s => s.put(o));
export const borrar = (t, id) => pedir(t, 'readwrite', s => s.delete(id));
export const nuevoId = () => [...crypto.getRandomValues(new Uint8Array(12))].map(b => b.toString(16).padStart(2, '0')).join('');

// Una caja cuenta si la fijó la persona o si supera la seguridad elegida en su foto.
export const cuenta = (caja, foto) => !caja.fuera && (caja.fija || caja.p >= foto.umbral);
/** Totales por nombre: lo visto en las fotos más los ajustes a mano. */
export function totales(recuento, fotos) {
  const t = {};
  for (const f of fotos) for (const c of f.cajas) if (cuenta(c, f)) t[c.n] = (t[c.n] || 0) + 1;
  for (const [n, a] of Object.entries(recuento.ajustes || {})) t[n] = Math.max(0, (t[n] || 0) + a);
  return Object.fromEntries(Object.entries(t).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'es')));
}
/** Diferencias entre dos recuentos: [{n, antes, ahora, dif}] */
export function comparar(antes, ahora) {
  return [...new Set([...Object.keys(antes), ...Object.keys(ahora)])]
    .map(n => ({ n, antes: antes[n] || 0, ahora: ahora[n] || 0, dif: (ahora[n] || 0) - (antes[n] || 0) }))
    .sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif) || a.n.localeCompare(b.n, 'es'));
}
export const sinTildes = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

const aTexto = b => new Promise((si, no) => { const l = new FileReader(); l.onload = () => si(l.result); l.onerror = () => no(l.error); l.readAsDataURL(b); });
const aBlob = u => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,(.*)$/.exec(u); if (!m) return null;
  return new Blob([Uint8Array.from(atob(m[2]), c => c.charCodeAt(0))], { type: m[1] });
};
export async function copia() {
  const d = { app: 'inventario-foto', version: 1, fecha: new Date().toISOString() };
  for (const t of ['sitios', 'recuentos', 'fotos', 'fichas']) {
    d[t] = await todos(t);
    for (const o of d[t]) if (o.blob) o.blob = await aTexto(o.blob);
  }
  return new Blob([JSON.stringify(d)], { type: 'application/json' });
}
/** Añade lo de la copia y actualiza lo que ya exista; nunca borra lo demás. */
export async function restaurar(texto) {
  let d; try { d = JSON.parse(texto); } catch { throw new Error('El archivo no es una copia válida.'); }
  if (d?.app !== 'inventario-foto' || d.version !== 1) throw new Error('El archivo no es una copia de Inventario con Foto.');
  const tablas = ['sitios', 'recuentos', 'fotos', 'fichas'];
  for (const t of tablas) if (!Array.isArray(d[t]) || d[t].some(o => typeof o?.id !== 'string')) throw new Error('La copia está incompleta o dañada.');
  const db = await abrir;
  for (const t of tablas) for (const o of d[t]) if (o.blob) o.blob = aBlob(o.blob);
  await new Promise((si, no) => {
    const tr = db.transaction(tablas, 'readwrite');
    for (const t of tablas) for (const o of d[t]) tr.objectStore(t).put(o);
    tr.oncomplete = si; tr.onerror = tr.onabort = () => no(tr.error);
  });
  return tablas.map(t => d[t].length);
}
