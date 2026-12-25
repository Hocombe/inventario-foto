// Velocidad aproximada de lo que se mueve, a partir del tamaño real habitual de cada objeto. Todo con la cámara quieta.
/** Alto real en metros. Se usa el alto porque no cambia aunque el objeto gire. */
export const ALTO = {
  coche: 1.5, furgoneta: 2, camioneta: 1.8, camión: 3.2, autobús: 3.1, tractor: 2.7, motocicleta: 1.15, escúter: 1.15, bicicleta: 1.05, patinete: 1.1, monopatín: .12, tren: 3.9, ambulancia: 2.6,
  persona: 1.68, perro: .55, gato: .28, caballo: 1.65, vaca: 1.45, oveja: .8, cabra: .75, cerdo: .8, burro: 1.25, ciervo: 1.3, oso: 1.3, elefante: 3, jirafa: 4.8, cebra: 1.4, pelota: .22
};
/** Desplazamiento de toda la imagen entre dos fotogramas pequeños en gris: es el temblor de la mano, no el objeto. */
export function temblor(a, b, W, H, cajas = [], r = 6) {
  if (!a || !b) return { x: 0, y: 0 };
  const libre = new Uint8Array(W * H).fill(1);
  for (const c of cajas) for (let y = Math.max(0, c.y1 * H | 0); y < Math.min(H, c.y2 * H); y++) libre.fill(0, y * W + Math.max(0, c.x1 * W | 0), y * W + Math.min(W, Math.ceil(c.x2 * W)));
  const coste = (dx, dy) => { let s = 0, n = 0; for (let y = r; y < H - r; y += 2) for (let x = r; x < W - r; x += 2) { const i = y * W + x; if (libre[i]) { s += Math.abs(b[i] - a[i - dy * W - dx]); n++; } } return n > 60 ? s / n : 0; };
  let m = Infinity, X = 0, Y = 0;
  for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const c = coste(dx, dy) + 1e-3 * (Math.abs(dx) + Math.abs(dy)); if (c < m) { m = c; X = dx; Y = dy; } }
  const fino = (p, q) => Math.abs(p + q - 2 * m) > 1e-3 ? Math.max(-.5, Math.min(.5, (p - q) / (2 * (p + q - 2 * m)))) : 0;
  return { x: (X + (Math.abs(X) < r ? fino(coste(X - 1, Y), coste(X + 1, Y)) : 0)) / W, y: (Y + (Math.abs(Y) < r ? fino(coste(X, Y - 1), coste(X, Y + 1)) : 0)) / H, brusco: Math.abs(X) >= r - 1 || Math.abs(Y) >= r - 1 };
}
// Un mismo vehículo puede salir como coche en un fotograma y como camioneta en el siguiente.
const COCHES = new Set(['coche', 'camioneta', 'furgoneta', 'camión', 'autobús', 'ambulancia']), clase = n => COCHES.has(n) ? 'coche' : n;
const pendiente = (T, V) => { const n = T.length, t = T.reduce((a, b) => a + b) / n, v = V.reduce((a, b) => a + b) / n; let s = 0, q = 0; for (let i = 0; i < n; i++) { s += (T[i] - t) * (V[i] - v); q += (T[i] - t) ** 2; } const k = s / q; let e = 0; for (let i = 0; i < n; i++) e += (V[i] - v - k * (T[i] - t)) ** 2; return [k, Math.sqrt(e / Math.max(1, n - 2) / q)]; };
/** Sigue los objetos y calcula su velocidad. `vistas`: cajas de 0 a 1 con nombre; `ms`: momento del fotograma; `forma`: ancho/alto de la imagen. */
export class Radar {
  constructor(altos = {}) { this.pistas = []; this.altos = { ...ALTO, ...altos }; this.sx = this.sy = 0; }
  mirar(vistas, ms, forma, mano = { x: 0, y: 0 }) {
    this.sx += mano.x; this.sy += mano.y;
    const libres = vistas.map(b => ({ ...b, cx: (b.x1 + b.x2) / 2 - this.sx, cy: (b.y1 + b.y2) / 2 - this.sy, w: b.x2 - b.x1, h: b.y2 - b.y1 }));
    const pares = [];
    for (const t of this.pistas) { const dt = (ms - t.ms) / 1000; libres.forEach(d => { if (clase(d.n) !== clase(t.n)) return; const dx = (d.cx - t.cx - t.vx * dt) / Math.max(d.w, t.w), dy = (d.cy - t.cy - t.vy * dt) / Math.max(d.h, t.h), k = Math.abs(Math.log(d.h / t.h)), s = Math.hypot(dx, dy) + k; if (Math.hypot(dx, dy) < (t.puntos.length > 1 ? .8 : 1.6) && k < .45) pares.push([s, t, d]); }); }
    const usadas = new Set(), vivas = new Set();
    for (const [, t, d] of pares.sort((a, b) => a[0] - b[0])) {
      if (vivas.has(t) || usadas.has(d)) continue; vivas.add(t); usadas.add(d); const dt = Math.max(.001, (ms - t.ms) / 1000), f = t.puntos.length > 1 ? .5 : 1;
      t.vx += f * ((d.cx - t.cx) / dt - t.vx); t.vy += f * ((d.cy - t.cy) / dt - t.vy); const n = t.n; Object.assign(t, d, { ms, faltas: 0 }); t.nombres[d.n] = (t.nombres[d.n] || 0) + d.p; t.n = Object.entries(t.nombres).sort((a, b) => b[1] - a[1])[0][0]; if (t.n !== n) t.kmh = null; t.veces++; this.#anotar(t, ms, forma);
    }
    for (const t of this.pistas) if (!vivas.has(t)) t.faltas++;
    for (const d of libres) if (!usadas.has(d)) { const t = { ...d, ms, vx: 0, vy: 0, veces: 1, faltas: 0, puntos: [], kmh: null, nombres: { [d.n]: d.p } }; this.pistas.push(t); this.#anotar(t, ms, forma); }
    this.pistas = this.pistas.filter(t => t.faltas <= 3); return this.pistas;
  }
  #anotar(t, ms, forma) {
    // Cortado por el borde no se sabe su tamaño: no se mide.
    if (t.x1 < .005 || t.y1 < .005 || t.x2 > .995 || t.y2 > .995) { t.puntos = []; t.kmh = null; return; }
    t.puntos.push({ s: ms / 1000, x: t.cx * forma, y: t.cy, h: t.h }); while (ms / 1000 - t.puntos[0].s > 1.6) t.puntos.shift();
    const P = t.puntos, dur = P.at(-1).s - P[0].s, H = this.altos[t.n]; if (!H || P.length < 4 || dur < .35) { t.kmh = null; return; }
    const hs = P.map(p => p.h).sort((a, b) => a - b), h = hs[hs.length >> 1], T = P.map(p => p.s), F = .77 * Math.max(forma, 1);
    const Z = P.map(p => F * H / p.h); let [vz, ez] = pendiente(T, Z);
    if (Math.abs(vz) < 2.5 * ez) vz = 0; // acercarse o alejarse solo cuenta si se nota de verdad
    const tm = T.reduce((a, b) => a + b) / T.length, zm = vz ? Z.reduce((a, b) => a + b) / Z.length : F * H / h, lejos = t => (zm + vz * (t - tm)) / F;
    const [vx, ex] = pendiente(T, P.map(p => (p.x - .5 * forma) * lejos(p.s))), [vy, ey] = pendiente(T, P.map(p => (p.y - .5) * lejos(p.s)));
    const v = Math.hypot(vx, vy, vz) * 3.6, e = Math.hypot(ex, ey, vz ? ez : 0) * 3.6; t.fiable = e < Math.max(1.5, v * .25);
    t.kmh = t.kmh == null ? v : t.kmh * .6 + v * .4; t.quieto = t.kmh < Math.max(1.2, 3 * e);
  }
}
