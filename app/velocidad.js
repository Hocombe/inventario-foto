// Velocidad aproximada de lo que se mueve. El reconocedor dice qué es cada cosa una o dos veces por segundo;
// entre medias se sigue su dibujo imagen a imagen, que es mucho más rápido, y también hacia atrás en el tiempo.
/** Largo, ancho y alto reales habituales, en metros. */
const M = {
  coche: [4.3, 1.8, 1.5], furgoneta: [4.9, 1.95, 2], camioneta: [5.2, 1.9, 1.8], camión: [8, 2.5, 3.2], autobús: [12, 2.55, 3.1], tractor: [4.2, 2.1, 2.7], ambulancia: [5.9, 2, 2.6], tren: [25, 2.9, 3.9],
  motocicleta: [2.1, .8, 1.15], escúter: [1.9, .7, 1.15], bicicleta: [1.75, .55, 1.05], patinete: [1.1, .5, 1.1], monopatín: [.8, .2, .12], persona: [.5, .5, 1.68],
  perro: [.8, .25, .55], gato: [.45, .18, .28], caballo: [2.3, .6, 1.65], vaca: [2.3, .7, 1.45], oveja: [1.2, .45, .8], cabra: [1.1, .4, .75], cerdo: [1.4, .5, .8], burro: [1.8, .5, 1.25], ciervo: [1.8, .5, 1.3], oso: [1.8, .8, 1.3], elefante: [5, 2, 3], jirafa: [3.5, 1, 4.8], cebra: [2.2, .6, 1.4], pelota: [.22, .22, .22],
};
export const ALTO = Object.fromEntries(Object.entries(M).map(([n, m]) => [n, m[2]]));
const COCHES = new Set(['coche', 'camioneta', 'furgoneta', 'camión', 'autobús', 'ambulancia']), clase = n => COCHES.has(n) ? 'coche' : n;
const mediana = a => [...a].sort((x, y) => x - y)[a.length >> 1];
const recta = (T, V) => { const n = T.length, t = T.reduce((a, b) => a + b) / n, v = V.reduce((a, b) => a + b) / n; let s = 0, q = 0; for (let i = 0; i < n; i++) { s += (T[i] - t) * (V[i] - v); q += (T[i] - t) ** 2; } const k = s / q; let e = 0; for (let i = 0; i < n; i++) e += (V[i] - v - k * (T[i] - t)) ** 2; return [k, Math.sqrt(e / Math.max(1, n - 2) / q), v, t]; };
const punto = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], por = (a, k) => a.map(v => v * k), mas = (a, b) => a.map((v, i) => v + b[i]), uno = a => por(a, 1 / Math.hypot(...a)), cruz = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

/** Busca el trozo `q` de la imagen `A` en `B` alrededor de lo previsto. Devuelve el desplazamiento con decimales. */
function casar(A, B, W, H, q, px, py, r) {
  const X = [], paso = Math.max(1, Math.floor(Math.sqrt(q.w * q.h / 260))); let ma = 0;
  for (let y = 0; y < q.h; y += paso) for (let x = 0; x < q.w; x += paso) { const i = (q.y + y) * W + q.x + x; X.push(x, y, A[i]); ma += A[i]; } ma /= X.length / 3;
  let va = 0; for (let i = 2; i < X.length; i += 3) va += Math.abs(X[i] - ma); va /= X.length / 3; if (va < 3) return undefined; // liso: no hay nada que seguir
  const bx = Math.round(px), by = Math.round(py), D = 2 * r + 1, C = new Float32Array(D * D).fill(1e9); let m = 1e9, u = 0, v = 0;
  const coste = (dx, dy) => { const x0 = q.x + bx + dx, y0 = q.y + by + dy; if (x0 < 0 || y0 < 0 || x0 + q.w > W || y0 + q.h > H) return 1e9; let s = 0; for (let i = 0; i < X.length; i += 3) s += Math.abs(B[(y0 + X[i + 1]) * W + x0 + X[i]] - X[i + 2]); return s / (X.length / 3); };
  const pon = (dx, dy) => { const j = (dy + r) * D + dx + r; if (C[j] < 1e9) return; const c = C[j] = coste(dx, dy); if (c < m) { m = c; u = dx; v = dy; } };
  const s = r > 4 ? 2 : 1; for (let dy = -r; dy <= r; dy += s) for (let dx = -r; dx <= r; dx += s) pon(dx, dy);
  const U = u, V = v; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (Math.abs(U + dx) <= r && Math.abs(V + dy) <= r) pon(U + dx, V + dy);
  if (m > va * .75 || Math.abs(u) === r || Math.abs(v) === r) return null;
  const fino = (a, b) => a < 1e9 && b < 1e9 && a + b - 2 * m > 1e-3 ? Math.max(-.5, Math.min(.5, (a - b) / (2 * (a + b - 2 * m)))) : 0;
  return { x: bx + u + fino(coste(u - 1, v), coste(u + 1, v)), y: by + v + fino(coste(u, v - 1), coste(u, v + 1)) };
}
/** Movimiento de toda la imagen (el pulso de la mano): mediana de lo que se mueven varios trozos del fondo. */
function fondo(A, B, W, H, cajas, px = 0, py = 0, r = 5) {
  const L = Math.round(Math.min(W, H) / 7), x = [], y = []; let mal = 0;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const q = { x: Math.round((W - L - 12) * i / 3) + 6, y: Math.round((H - L - 12) * j / 3) + 6, w: L, h: L };
    if (cajas.some(c => c.x1 * W < q.x + L && c.x2 * W > q.x && c.y1 * H < q.y + L && c.y2 * H > q.y)) continue;
    const d = casar(A, B, W, H, q, px, py, r); if (d) { x.push(d.x); y.push(d.y); } else if (d === null) mal++;
  }
  return x.length > 1 ? { x: mediana(x), y: mediana(y), ok: true } : { x: 0, y: 0, ok: false, mal: mal > 1 };
}
export class Radar {
  /** `arriba`: hacia dónde queda el cielo, en los ejes de la imagen (derecha, arriba, hacia quien mira). null si el móvil no lo dice. */
  constructor() { this.F = []; this.pistas = []; this.k = []; this.brusco = 0; this.tarda = 0; this.arriba = null; this.cal = null; }
  /** Distancia conocida en el suelo, de `a` a `b` (de 0 a 1 en la imagen `g`). Con ella se sabe a qué altura está la cámara y no hay que suponer el tamaño de nada. */
  calibrar(a, b, metros, { g, W, H }) {
    const A = [a[0] * W, a[1] * H], B = [b[0] * W, b[1] * H], f = { W, H }, px = Math.hypot(A[0] - B[0], A[1] - B[1]); let k = null;
    if (this.arriba) { const R = [A, B].map(p => this.#rayo(...p, f)), z = R.map(r => -punto(r, this.arriba)); if (R.every((r, i) => z[i] / Math.hypot(...r) > .06)) { k = metros / Math.hypot(...mas(por(R[0], 1 / z[0]), por(R[1], -1 / z[1]))); if (!(k > .3 && k < 80)) k = null; } }
    this.F = []; this.pistas = []; this.cal = { A, B, metros, px, k, W, H, ref: g, rx: 0, ry: 0, x: 0, y: 0, malo: 0, mirado: -1e9, cambio: 0 };
  }
  quitar() { this.cal = null; for (const t of this.pistas) { t.tramo = null; t.porMarca = false; } }
  /** Las dos marcas donde caen ahora, de 0 a 1. */
  get marcas() { const c = this.cal; return c && [c.A, c.B].map(p => [(p[0] + c.x) / c.W, (p[1] + c.y) / c.H]); }
  /** Sujeta las marcas a la calle: compara con la imagen en que se pusieron. Si deja de parecerse, el móvil se ha movido y no valen. */
  #sujetar(f, d) {
    const c = this.cal; if (c.W !== f.W || c.H !== f.H) { this.quitar(); return; } c.x += d.x; c.y += d.y; if (f.ms - c.mirado < 500) return; c.mirado = f.ms;
    const e = fondo(c.ref, f.g, f.W, f.H, this.pistas, c.x - c.rx, c.y - c.ry, c.cambio ? 4 : 12);
    if (e.ok) { c.x = c.rx + e.x; c.y = c.ry + e.y; c.malo = 0; c.cambio ||= f.ms; if (f.ms - c.cambio > 20000 && Math.hypot(e.x, e.y) < 1) { c.ref = f.g; c.rx = c.x; c.ry = c.y; c.cambio = f.ms; } } // la luz cambia: la imagen de referencia se renueva
    else if (e.mal) { c.malo ||= f.ms; if (f.ms - c.malo > 5000) this.quitar(); } // si algo tapa el fondo o está oscuro no se sabe, y la marca sigue
  }
  #junto(x, y) { const c = this.cal, dx = c.B[0] - c.A[0], dy = c.B[1] - c.A[1]; return Math.abs(dx * (y - c.A[1] - c.y) - dy * (x - c.A[0] - c.x)) / c.px < Math.max(4, .07 * c.px); }
  /** Tiempo entre una marca y la otra: no depende de la lente ni de la inclinación. */
  #cronometro(t, f) {
    const c = this.cal, a = this.arriba, u = t.P.at(-1), suelo = c.k && a && (p => { const r = this.#rayo(p[0], p[1], f), z = -punto(r, a); return z > .03 ? por(r, c.k / z) : null; }), en = suelo || (p => [p[0], p[1], 0]), A = en([c.A[0] + c.x, c.A[1] + c.y]), B = en([c.B[0] + c.x, c.B[1] + c.y]); if (!A || !B || suelo && Math.abs(Math.log(A[2] / B[2])) > .25) return; // en diagonal, el punto de apoyo que se ve cambia de sitio: ahí vale más la otra medida
    const D = mas(B, por(A, -1)), l2 = punto(D, D), S = t.P.map(p => { const q = en([p.x - p.sx + u.sx, p.y - p.sy + u.sy + t.h * f.H / 2]); return q ? punto(mas(q, por(A, -1)), D) / l2 : NaN; });
    // La última marca cruzada y, justo antes, la otra: así no se mezclan dos pasadas si algo va y vuelve.
    let ult = null; t.tramo = null; if (c.malo) return;
    for (let i = S.length - 1; i > 0; i--) {
      const h = [0, 1].filter(m => (S[i] - m) * (S[i - 1] - m) <= 0 && S[i] !== S[i - 1]).map(m => [m, t.P[i - 1].ms + (t.P[i].ms - t.P[i - 1].ms) * (m - S[i - 1]) / (S[i] - S[i - 1]), i]).sort((a, b) => b[1] - a[1]);
      for (const q of h) {
        if (!ult) { ult = q; if (f.ms - q[1] > 4000) return; continue; } if (q[0] === ult[0]) return; const s = (ult[1] - q[1]) / 1000; if (s < .15) return;
        // Sin sensor de inclinación solo vale para lo que pasa por encima de las marcas, no por otro carril.
        if (!suelo && [q, ult].some(([, , i]) => !this.#junto(t.P[i].x - t.P[i].sx + u.sx, t.P[i].y - t.P[i].sy + u.sy + t.h * f.H / 2))) return;
        const v = c.metros / s * 3.6; if (t.kmh > 0 && !t.duda && Math.abs(Math.log(t.kmh / v)) > .3) return; // ya ha frenado o acelerado: manda lo de ahora
        t.tramo = v; t.segundos = s; return;
      }
    }
  }
  cuadro(g, W, H, ms) {
    const u = this.F.at(-1); if (u && (u.W !== W || u.H !== H)) { this.F = []; this.pistas = []; }
    const f = { g, W, H, ms, sx: u?.sx || 0, sy: u?.sy || 0 };
    let d = { x: 0, y: 0 }; if (this.F.length) { d = fondo(u.g, g, W, H, this.pistas); f.sx += d.x; f.sy += d.y; if (Math.hypot(d.x, d.y) > 4) this.brusco = ms; }
    this.F.push(f); while (ms - this.F[0].ms > 8000) this.F.shift();
    for (const t of this.pistas) this.#seguir(t, f); this.pistas = this.pistas.filter(t => ms - t.visto < Math.max(3000, 2.5 * this.tarda) && !t.perdida);
    if (this.cal) this.#sujetar(f, d); for (const t of this.pistas) this.#medir(t, f);
    return this.pistas;
  }
  #trozo(b, f) { // la parte central de la caja, que casi no lleva fondo
    const w = (b.x2 - b.x1) * f.W, h = (b.y2 - b.y1) * f.H, x1 = Math.max(1, b.x1 * f.W + w * .16), x2 = Math.min(f.W - 1, b.x2 * f.W - w * .16), y1 = Math.max(1, b.y1 * f.H + h * .16), y2 = Math.min(f.H - 1, b.y2 * f.H - h * .16), q = { x: Math.round(x1), y: Math.round(y1), w: Math.round(x2 - x1), h: Math.round(y2 - y1) };
    return q.w >= 4 && q.h >= 4 ? q : null;
  }
  #paso(base, q, f, prev) { return casar(base.g, f.g, f.W, f.H, q, prev.x, prev.y, prev.r); }
  #seguir(t, f) {
    const u = t.P.at(-1), dt = (f.ms - u.ms) / 1000, d = this.#paso(t.base, t.q, f, { x: u.x - t.bx + t.vx * dt, y: u.y - t.by + t.vy * dt, r: t.P.length > 2 ? 6 : 16 });
    if (!d) { if (++t.fallos > 6) t.perdida = true; return; }
    const x = t.bx + d.x, y = t.by + d.y; t.vx += .5 * ((x - u.x) / dt - t.vx); t.vy += .5 * ((y - u.y) / dt - t.vy); this.#pon(t, x, y, f); t.fallos = 0;
  }
  #pon(t, x, y, f) { t.P.push({ x, y, ms: f.ms, sx: f.sx, sy: f.sy }); while (f.ms - t.P[0].ms > (this.cal ? 20000 : 8000)) t.P.shift(); const w = t.w / 2, h = t.h / 2; Object.assign(t, { x1: x / f.W - w, x2: x / f.W + w, y1: y / f.H - h, y2: y / f.H + h }); }
  /** Lo que vio el reconocedor en el fotograma del momento `ms` (ya pasado). */
  ver(vistas, ms) {
    const i = this.F.findIndex(f => f.ms === ms); if (i < 0) return; const f = this.F[i], usadas = new Set(); this.tarda = this.F.at(-1).ms - ms;
    const antes = new Set(this.pistas.filter(p => p.P[0].ms <= ms));
    for (const b of vistas) {
      if (!M[b.n]) continue; const cx = (b.x1 + b.x2) / 2 * f.W, cy = (b.y1 + b.y2) / 2 * f.H, w = b.x2 - b.x1, h = b.y2 - b.y1;
      const q = this.#trozo(b, f), corta = b.x1 < .005 || b.y1 < .005 || b.x2 > .995 || b.y2 > .995; if (!q) continue;
      let t = null, s = .6; for (const p of this.pistas) if (!usadas.has(p) && clase(p.n) === clase(b.n) && (corta || !p.corta || p.H.length)) { const z = p.P.at(-1), q = p.P.find(q => q.ms === ms) || (z.ms < ms ? { x: z.x + p.vx * (ms - z.ms) / 1000, y: z.y + p.vy * (ms - z.ms) / 1000 } : null); if (!q) continue; const d = Math.hypot((q.x - cx) / f.W / w, (q.y - cy) / f.H / h) + Math.abs(Math.log(h / p.h)); if (d < s) { s = d; t = p; } }
      if (t) {
        usadas.add(t); let a = t.P.find(p => p.ms === ms); const roto = !a;
        if (roto) { this.#pon(t, cx, cy, f); a = t.P.at(-1); Object.assign(t, { base: f, q, bx: cx, by: cy, fallos: 0 }); } // el dibujo se había perdido (al girar o cambiar de tamaño): se retoma donde lo ve el reconocedor
        t.visto = ms; t.faltas = 0; t.veces++; t.nombres[b.n] = (t.nombres[b.n] || 0) + b.p; t.n = Object.entries(t.nombres).sort((x, y) => y[1] - x[1])[0][0]; t.p = b.p;
        if (!corta) { t.H.push({ ms, w, h, x: cx, y: cy, sx: f.sx, sy: f.sy }); if (t.H.length > 6) t.H.shift(); t.w = mediana(t.H.map(v => v.w)); t.h = t.H.at(-1).h * .5 + mediana(t.H.map(v => v.h)) * .5; }
        t.corta = corta; if (Math.hypot(a.x - cx, a.y - cy) < .25 * Math.max(w * f.W, h * f.H)) Object.assign(t, { base: f, q, bx: a.x, by: a.y }); this.#escala(t, b, f, a); if (roto) for (let j = i + 1; j < this.F.length; j++) this.#seguir(t, this.F[j]); continue;
      }
      // Lo que entró cortado por el borde engaña (su centro no era su centro): al verlo entero se empieza de nuevo con él.
      if (!corta) this.pistas = this.pistas.filter(p => { const v = p.P.find(v => v.ms === ms) || p.P.at(-1); return usadas.has(p) || !p.corta || p.H.length || clase(p.n) !== clase(b.n) || Math.abs(v.x - cx) > w * f.W || Math.abs(v.y - cy) > h * f.H; });
      // Nuevo: se sigue desde ese fotograma hacia atrás y luego hacia delante, así ya hay recorrido que medir.
      t = { ...b, w, h, base: f, q, bx: cx, by: cy, vx: 0, vy: 0, visto: ms, veces: 1, fallos: 0, faltas: 0, corta, nombres: { [b.n]: b.p }, K: [], H: corta ? [] : [{ ms, w, h, x: cx, y: cy, sx: f.sx, sy: f.sy }], P: [], kmh: null };
      const A = []; let u = { x: cx, y: cy, ms }, vx = 0, vy = 0;
      for (let j = i - 1; j >= 0 && ms - this.F[j].ms < (this.cal ? 3000 : 900); j--) { const g = this.F[j], dt = (g.ms - u.ms) / 1000, d = this.#paso(f, q, g, { x: u.x - cx + vx * dt, y: u.y - cy + vy * dt, r: A.length > 1 ? 6 : 16 }); if (!d) break; const v = { x: cx + d.x, y: cy + d.y, ms: g.ms, sx: g.sx, sy: g.sy }; vx += .5 * ((v.x - u.x) / dt - vx); vy += .5 * ((v.y - u.y) / dt - vy); A.unshift(v); u = v; }
      t.P = [...A, { x: cx, y: cy, ms, sx: f.sx, sy: f.sy }]; t.vx = vx; t.vy = vy; for (let j = i + 1; j < this.F.length; j++) this.#seguir(t, this.F[j]);
      if (this.pistas.some(p => clase(p.n) === clase(t.n) && Math.abs(p.x1 - t.x1) + Math.abs(p.y1 - t.y1) < .5 * t.h && Math.abs(Math.log(p.h / t.h)) < .5)) continue;
      this.pistas.push(t); usadas.add(t); this.#escala(t, b, f, { x: cx, y: cy }); this.#medir(t, this.F.at(-1));
    }
    // Lo que el reconocedor deja de ver dos veces ya no está: si no, la marca se quedaría pegada al suelo.
    for (const t of antes) if (!usadas.has(t) && ++t.faltas > 1) t.perdida = true; this.pistas = this.pistas.filter(t => !t.perdida);
  }
  #rayo(x, y, f) { const L = .77 * Math.max(f.W, f.H); return [(x - f.W / 2) / L, -(y - f.H / 2) / L, -1]; }
  /** Altura de la cámara sobre los objetos: la que hace que su tamaño en la imagen cuadre con el real. Se promedia con todos los que se ven, también los parados. */
  #escala(t, b, f, c) {
    const a = this.arriba; if (!a || t.corta) return; const r = this.#rayo(c.x, c.y, f), baja = -punto(r, a) / Math.hypot(...r); t.baja = baja; if (baja < .06) return;
    const d = uno(r), e1 = uno(cruz(a, [0, 0, -1])), e2 = cruz(a, e1), [L, A, H] = M[t.n], W = (b.x2 - b.x1) * f.W, Hh = (b.y2 - b.y1) * f.H; let mejor = null;
    for (let g = 0; g < 12; g++) { // sin saber hacia dónde mira, se prueba en doce rumbos y se queda el que da la misma forma
      const co = Math.cos(g * Math.PI / 12), si = Math.sin(g * Math.PI / 12), u = mas(por(e1, co), por(e2, si)), v = mas(por(e1, -si), por(e2, co)); let lo = .5, hi = 400, forma = 0;
      const caja = R => { let x1 = 1e9, x2 = -1e9, y1 = 1e9, y2 = -1e9; for (const i of [-.5, .5]) for (const j of [-.5, .5]) for (const k of [-.5, .5]) { const p = mas(mas(mas(por(d, R), por(u, L * i)), por(v, A * j)), por(a, H * k)), z = Math.max(.05, -p[2]); x1 = Math.min(x1, p[0] / z); x2 = Math.max(x2, p[0] / z); y1 = Math.min(y1, p[1] / z); y2 = Math.max(y2, p[1] / z); } const q = .77 * Math.max(f.W, f.H); return [(x2 - x1) * q, (y2 - y1) * q]; };
      for (let i = 0; i < 18; i++) { const m = Math.sqrt(lo * hi), [w, h] = caja(m); forma = Math.abs(Math.log(w / h / (W / Hh))); if (w * h > W * Hh) lo = m; else hi = m; }
      if (!mejor || forma < mejor[1]) mejor = [lo, forma];
    }
    if (mejor[1] < .35) { t.K.push(mejor[0] * baja); if (t.K.length > 7) t.K.shift(); this.k.push([mejor[0] * baja, Math.min(1, baja * 4) * (COCHES.has(t.n) ? 1.5 : 1)]); if (this.k.length > 60) this.k.shift(); }
  }
  get altura() { if (!this.k.length) return null; const o = [...this.k].sort((a, b) => a[0] - b[0]); let s = o.reduce((a, b) => a + b[1], 0) / 2; for (const [v, p] of o) if ((s -= p) <= 0) return v; }
  #medir(t, f) {
    const P = t.P.filter(p => f.ms - p.ms <= 1200), dur = P.length ? (P.at(-1).ms - P[0].ms) / 1000 : 0, h0 = t.h * f.H; if (P.length < 5 || dur < .25 || !t.H.length && !this.altura && !this.cal) { t.kmh = null; return; }
    const T = P.map(p => p.ms / 1000), L = .77 * Math.max(f.W, f.H), u = P.at(-1), X = P.map(p => p.x - p.sx + u.sx), Y = P.map(p => p.y - p.sy + u.sy), c = this.cal, a = this.arriba, g = c?.k || this.altura, propia = c?.k ? g : t.K.length ? mediana(t.K) : g;
    let v, e, suelo = false, corto = false, k = c && !c.k ? null : g && Math.abs(Math.log(g / propia)) > .3 ? propia : g; // si lo demás contradice a este objeto (cuestas, tamaños raros), manda él
    // Si crece o encoge es que viene o se va: seguir su dibujo no lo nota, así que cuentan las cajas del reconocedor.
    const Q = t.H.filter(q => f.ms - q.ms < 2500), crece = Q.length > 1 && Math.abs(Math.log(Q.at(-1).h / Q[0].h)) > .13;
    // Con la distancia marcada, lo que pasa de lado se mide por donde toca el suelo; en diagonal es más fiel el centro, porque la esquina de apoyo que se ve va cambiando.
    const mide = pie => {
      const K = c?.k && !pie ? k - M[t.n][2] / 2 : k, r = this.#rayo(u.x, u.y + pie * h0, f); if (!(K > .1) || -punto(r, a) / Math.hypot(...r) <= .06) return null;
      const en = (x, y) => { const r = this.#rayo(x, y, f), z = -punto(r, a); return z > .03 ? por(r, K / z) : null; }, S = crece ? Q.map(q => en(q.x - q.sx + u.sx, q.y - q.sy + u.sy + pie * q.h * f.H)) : X.map((x, i) => en(x, Y[i] + pie * h0)), tt = crece ? Q.map(q => q.ms / 1000) : T;
      if (!S.every(Boolean) || crece && !(S.length > 2 && tt.at(-1) - tt[0] > .4)) return { corto: crece };
      const R = [0, 1, 2].map(i => recta(tt, S.map(p => p[i]))), V = R.map(r => r[0]), v = Math.hypot(...V), d = S.at(-1), h = mas(d, por(a, -punto(d, a))); return { v, e: Math.hypot(...R.map(r => r[1])), sesgo: v ? Math.abs(punto(V, h)) / v / Math.hypot(...h) : 0 };
    };
    if (a && k) { let m = mide(c?.k ? .5 : 0); if (c?.k && (!m || m.corto || m.sesgo > .25)) { const q = mide(0); if (q && !q.corto && (!m || m.corto || Math.abs(Math.log(q.v / m.v)) < .3)) m = q; } if (m?.corto) corto = true; else if (m) ({ v, e } = m), suelo = true; }
    t.porMarca = !!(suelo && c?.k); if (!suelo) { // de frente: distancia por el tamaño, y si se acerca, por cómo crece
      const H = M[t.n][2], dx = X.at(-1) - X[0], dy = Y.at(-1) - Y[0], enc = c && !c.k && this.#junto(u.x, u.y + h0 / 2) && Math.abs(dx * (c.B[0] - c.A[0]) + dy * (c.B[1] - c.A[1])) > .9 * c.px * Math.hypot(dx, dy), z = enc ? L * c.metros / c.px : L * H / h0; t.porMarca = !!enc; let vz = 0, ez = 0; if (t.H.length > 2 && t.H.at(-1).ms - t.H[0].ms > 500) { [vz, ez] = recta(t.H.map(q => q.ms / 1000), t.H.map(q => L * H / (q.h * f.H))); if (Math.abs(vz) < 2.5 * ez) vz = 0; }
      const tu = T.at(-1), Zt = i => (z + vz * (T[i] - tu)) / L, [x, ex] = recta(T, X.map((q, i) => (q - f.W / 2) * Zt(i))), [y, ey] = recta(T, Y.map((q, i) => (q - f.H / 2) * Zt(i))); v = Math.hypot(x, y, vz); e = Math.hypot(ex, ey, vz ? ez : 0);
    }
    v *= 3.6; e *= 3.6; const mv = Math.hypot(X.at(-1) - X[0], Y.at(-1) - Y[0]); t.fiable = !t.corta && e < Math.max(1.5, v * .2) && dur > .4; t.kmh = t.kmh == null ? v : t.kmh * .8 + v * .2;
    t.quieto = !crece && mv < Math.max(1.2, .035 * h0) && t.kmh < 8 || !crece && t.kmh < 1.2; t.duda = corto || !t.H.length || t.quieto && (t.veces < 2 || !t.H.length) || !t.quieto && t.kmh < 2.5 * e;
    if (c) this.#cronometro(t, f);
  }
}
