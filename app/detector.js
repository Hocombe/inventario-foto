// Inventario con Foto · detección en segundo plano. Nada sale del dispositivo.
import * as ort from './lib/ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = new URL('./lib/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
// Se guardan las dos sesiones: la rápida para el directo y la precisa para las fotos.
const sesiones = new Map();
let sesion = null, motor = '';

// ---------- motor propio de Android ----------
// La página habla con él, porque el puente no llega a los procesos en segundo plano.
const encargos = new Map(), MIO = Math.random().toString(36).slice(2) + '-'; let vez = 0, familia = null;
const nativo = (que, ...x) => new Promise((si, no) => { const id = MIO + ++vez; encargos.set(id, { si, no }); postMessage({ tipo: 'motor', que, id, x }); });
const a64 = b => { if (b.toBase64) return b.toBase64(); let s = ''; for (let i = 0; i < b.length; i += 32768) s += String.fromCharCode.apply(null, b.subarray(i, i + 32768)); return btoa(s); };
const de64 = t => { if (Uint8Array.fromBase64) return Uint8Array.fromBase64(t); const s = atob(t), b = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; };
async function abrirNativo(nombre) {
  const r = await nativo('abrir', nombre);
  return { nativa: true, inputNames: r.entradas, outputNames: r.salidas, release: () => nativo('cerrar', nombre), async run(e) {
    const n = Object.keys(e), t = n.map(k => new Uint8Array(e[k].data.buffer, e[k].data.byteOffset, e[k].data.byteLength)), b = new Uint8Array(t.reduce((a, q) => a + q.length, 0)); let p = 0; for (const q of t) { b.set(q, p); p += q.length; }
    const o = await nativo('correr', nombre, JSON.stringify(n.map(k => ({ n: k, d: e[k].dims, t: e[k].data instanceof Uint8Array ? 'u8' : 'f32' }))), a64(b)), y = de64(o.b);
    return { [r.salidas[0]]: { dims: o.d, data: new Float32Array(y.buffer, y.byteOffset, y.byteLength / 4) } };
  } };
}
/** Los colores de un lienzo, tal como los pide el motor en uso. */
function colores(g, W, H) {
  const d = g.getImageData(0, 0, W, H).data, N = W * H;
  if (sesion.nativa) { const t = new Uint8Array(N * 3); for (let i = 0, j = 0; i < N; i++, j += 4) { t[i] = d[j]; t[i + N] = d[j + 1]; t[i + 2 * N] = d[j + 2]; } return { data: t, dims: [1, 3, H, W] }; }
  const t = new Float32Array(N * 3); for (let i = 0, j = 0; i < N; i++, j += 4) { t[i] = d[j] / 255; t[i + N] = d[j + 1] / 255; t[i + 2 * N] = d[j + 2] / 255; } return new ort.Tensor('float32', t, [1, 3, H, W]);
}
const MINIMO = 0.12;

async function bajar(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error('No se pudo descargar el modelo. Comprueba la conexión.');
  const total = +r.headers.get('content-length') || 0, lector = r.body.getReader(), trozos = [];
  let n = 0;
  for (;;) {
    const { done, value } = await lector.read();
    if (done) break;
    trozos.push(value); n += value.length;
    postMessage({ tipo: 'descarga', n, total });
  }
  const b = new Uint8Array(n); let p = 0;
  for (const t of trozos) { b.set(t, p); p += t.length; }
  return b;
}

async function preparar(modelo, compatible, propio) {
  const clave = modelo + !!propio + compatible;
  if (sesiones.has(clave)) { const g = sesiones.get(clave); sesiones.delete(clave); sesiones.set(clave, g); ({ sesion, motor } = g); return; }
  for (const [k, s] of sesiones) if (k.endsWith(!compatible)) { await s.sesion.release(); sesiones.delete(k); }
  // Como mucho dos reconocedores a la vez: en el móvil la memoria es poca. Sale el que hace más que no se usa.
  while (sesiones.size > 1) { const [k, s] = sesiones.entries().next().value; await s.sesion.release(); sesiones.delete(k); }
  sesion = null;
  const nombre = modelo.length > 1 ? modelo : 'inventario-' + modelo;
  if (propio) {
    postMessage({ tipo: 'preparando' });
    try { sesion = await abrirNativo(nombre); motor = 'motor de Android'; sesiones.set(clave, { sesion, motor }); return; } catch (e) { console.warn('Sin motor de Android:', e.message); sesion = null; }
  }
  const datos = await bajar(`./modelo/${nombre}.onnx`);
  postMessage({ tipo: 'preparando' });
  if (!compatible && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null)) {
    try {
      sesion = await ort.InferenceSession.create(datos, { executionProviders: ['webgpu'] });
      motor = 'gráfica (WebGPU)';
    } catch (e) { console.warn('Sin WebGPU:', e.message); sesion = null; }
  }
  if (!sesion) {
    sesion = await ort.InferenceSession.create(datos, { executionProviders: ['wasm'] });
    motor = 'procesador';
  }
  sesiones.set(clave, { sesion, motor });
}

const iou = (a, b) => {
  const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1);
  if (w <= 0 || h <= 0) return 0;
  const i = w * h;
  return i / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - i);
};
export function sinRepetir(cajas, limite) {
  const s = [];
  const f = c => familia?.[c] ?? c, area = b => (b.x2 - b.x1) * (b.y2 - b.y1);
  // Repetido: se solapa mucho con otro, o es de la misma familia y está casi entero dentro de otro de tamaño parecido.
  for (const c of cajas.sort((a, b) => b.p - a.p)) if (!s.some(o => { const u = iou(o, c); if (u > limite) return true; if (u <= .3 || f(o.c) !== f(c.c)) return false; const A = area(o), B = area(c), i = u * (A + B) / (1 + u); return u > .45 || i / Math.min(A, B) > .8; })) s.push(c);
  return s;
}

async function mirar(img, z, lado) {
  const k = lado / Math.max(z.w, z.h), w = Math.max(1, Math.round(z.w * k)), h = Math.max(1, Math.round(z.h * k));
  const W = Math.ceil(w / 32) * 32, H = Math.ceil(h / 32) * 32;
  const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
  g.fillStyle = 'rgb(114,114,114)'; g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, z.x, z.y, z.w, z.h, 0, 0, w, h);
  const sal = await sesion.run({ [sesion.inputNames[0]]: colores(g, W, H) });
  const o = sal[sesion.outputNames[0]], [, , A] = o.dims, y = o.data, r = [];
  for (let a = 0; a < A; a++) {
    const p = y[4 * A + a], c = y[5 * A + a]; // El modelo ya da la mejor clase de cada punto.
    if (!(p > MINIMO)) continue;
    const cx = y[a], cy = y[A + a], bw = y[2 * A + a] / 2, bh = y[3 * A + a] / 2;
    r.push({ c, p, x1: Math.max(0, cx - bw), y1: Math.max(0, cy - bh), x2: Math.min(w, cx + bw), y2: Math.min(h, cy + bh) });
  }
  // Los objetos cortados por el borde interior de un trozo ya salen enteros en el de al lado.
  const m = 4, izq = z.x > 0, arr = z.y > 0, der = z.x + z.w < img.width - 1, aba = z.y + z.h < img.height - 1;
  return sinRepetir(r, 0.6)
    .filter(b => !((izq && b.x1 < m) || (arr && b.y1 < m) || (der && b.x2 > w - m) || (aba && b.y2 > h - m)))
    .map(b => ({ c: b.c, p: b.p, x1: z.x + b.x1 / k, y1: z.y + b.y1 / k, x2: z.x + b.x2 / k, y2: z.y + b.y2 / k }));
}

const lienzo = (W, H) => { const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true }); g.fillStyle = 'rgb(114,114,114)'; g.fillRect(0, 0, W, H); g.imageSmoothingQuality = 'high'; return g; };
/** Trozo cuadrado de la foto en S x S; lo que cae fuera queda gris. */
function trozo(img, x, y, L, S) { const g = lienzo(S, S), k = S / L; g.setTransform(k, 0, 0, k, -x * k, -y * k); g.drawImage(img, 0, 0); g.resetTransform(); return colores(g, S, S); }

/** El ejemplo, listo para compararlo: recorte centrado y su tamaño. `real` es lo que mide dentro del modelo. */
const LE = 128;
function ejemplo(img, e, real) {
  const o = Math.max(1, Math.sqrt((e.x2 - e.x1) * (e.y2 - e.y1))), m = Math.min(real, LE * .75), L = LE * o / m, lim = v => Math.min(LE, Math.max(4, v));
  return { foto: trozo(img, (e.x1 + e.x2 - L) / 2, (e.y1 + e.y2 - L) / 2, L, LE), tam: new ort.Tensor('float32', new Float32Array([lim((e.x2 - e.x1) * m / o), lim((e.y2 - e.y1) * m / o)]), [1, 2]) };
}
let guardado = null; // en directo el ejemplo se fija una vez
async function iguales(img, caja, { directo, clave, tope = 4, S = 640 }) {
  const w = img.width, h = img.height; let e, k, o, ej;
  const base = S / Math.max(w, h);
  if (directo && guardado?.clave === clave) ({ e, ej, o } = guardado), k = base;
  else {
    e = { x1: caja.x1 * w, y1: caja.y1 * h, x2: caja.x2 * w, y2: caja.y2 * h }; o = Math.max(1, Math.sqrt((e.x2 - e.x1) * (e.y2 - e.y1)));
    k = directo ? base : Math.max(base, Math.min(40 / o, tope * base)); ej = ejemplo(img, e, o * k); if (directo) guardado = { clave, e, ej, o };
  }
  const L = S / k, paso = L - Math.min(L * .4, Math.max(o * 2, L * .1)), cortes = T => { if (T <= L * 1.001) return [0]; const n = Math.ceil((T - L) / paso); return Array.from({ length: n + 1 }, (_, i) => i * (T - L) / n); };
  const zonas = cortes(h).flatMap(y => cortes(w).map(x => [x, y])), R = [];
  for (let i = 0; i < zonas.length; i++) {
    if (!directo) postMessage({ tipo: 'mirando', i: i + 1, de: zonas.length });
    const [X, Y] = zonas[i], r = await sesion.run({ foto: trozo(img, X, Y, L, S), ejemplo: ej.foto, tam: ej.tam }), { data, dims } = r[sesion.outputNames[0]], H = dims[2], W = dims[3];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = data[y * W + x]; if (p < .1) continue; let pico = true;
      for (let b = Math.max(0, y - 1); pico && b <= Math.min(H - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(W - 1, x + 1); a++) if (data[b * W + a] > p) { pico = false; break; }
      const px = X + (x + .5) * 4 / k, py = Y + (y + .5) * 4 / k; if (pico && px < w && py < h) R.push([px, py, p]);
    }
  }
  const ew = Math.max(1, e.x2 - e.x1), eh = Math.max(1, e.y2 - e.y1), s = [];
  for (const q of R.sort((a, b) => b[2] - a[2])) if (!s.some(t => ((t[0] - q[0]) / ew) ** 2 + ((t[1] - q[1]) / eh) ** 2 <= .2025)) s.push(q);
  return s.map(([x, y, p]) => ({ p, x1: Math.max(0, x - ew / 2) / w, y1: Math.max(0, y - eh / 2) / h, x2: Math.min(w, x + ew / 2) / w, y2: Math.min(h, y + eh / 2) / h }));
}
async function especie(img, caja) {
  const w = img.width, h = img.height, c = caja || { x1: 0, y1: 0, x2: 1, y2: 1 }, bw = (c.x2 - c.x1) * w, bh = (c.y2 - c.y1) * h;
  // Cuadrado con algo de margen alrededor de lo elegido; sin elegir, el centro de la foto.
  const L = caja ? Math.min(Math.max(w, h), Math.max(bw, bh) * 1.15) : Math.min(w, h), lim = (v, t) => L >= t ? (t - L) / 2 : Math.max(0, Math.min(t - L, v));
  const r = await sesion.run({ foto: trozo(img, lim((c.x1 + c.x2) / 2 * w - L / 2, w), lim((c.y1 + c.y2) / 2 * h - L / 2, h), L, 384) }), p = r[sesion.outputNames[0]].data;
  return [...p.keys()].sort((a, b) => p[b] - p[a]).slice(0, 40).map(i => [i, p[i]]);
}

let cola = Promise.resolve();
onmessage = ({ data }) => { if (data.motor) { const p = encargos.get(data.motor); encargos.delete(data.motor); data.r.error ? p?.no(new Error(data.r.error)) : p?.si(data.r); return; } cola = cola.then(() => atender(data)); };
async function atender(m) { try { await hacer(m); } finally { if (m.blob instanceof ImageBitmap) m.blob.close(); } }
async function hacer({ id, blob, modelo, compatible, fondo, lado = 640, detalle, tarea, caja, propio, ...mas }) {
  try {
    familia ||= await (await fetch('modelo/clases.json')).json().then(L => { const F = [['coche', 'camioneta', 'furgoneta', 'camión', 'autobús'], ['cuchara', 'tenedor', 'cuchillo'], ['silla', 'sillón', 'sofá']]; return L.map((c, i) => { const k = F.findIndex(f => f.includes(c.uno)); return k < 0 ? i : 'f' + k; }); }).catch(() => null);
    if (tarea) {
      await preparar(tarea === 'iguales' ? 'contador' : 'especies', compatible, propio);
      const img = blob instanceof ImageBitmap ? blob : await createImageBitmap(blob), t0 = performance.now();
      const datos = tarea === 'iguales' ? { cajas: await iguales(img, caja, mas) } : { especies: await especie(img, caja) }; img.close();
      return postMessage({ tipo: 'listo', id, motor, ms: Math.round(performance.now() - t0), ...datos });
    }
    await preparar(modelo, compatible, propio);
    const img = blob instanceof ImageBitmap ? blob : await createImageBitmap(blob), { width: w, height: h } = img, t0 = performance.now(), lento = motor === 'procesador';
    // En una foto se mira dos veces: a tamaño normal, que acierta mejor con lo grande, y ampliada, de donde solo se toma lo pequeño y claro.
    // Medido en 320 fotos etiquetadas: usar solo la ampliada parte los objetos grandes y acierta mucho menos.
    const zonas = [{ x: 0, y: 0, w, h, S: lado }];
    if (fondo) { const tw = w * 0.6, th = h * 0.6; for (const x of [0, w - tw]) for (const y of [0, h - th]) zonas.push({ x, y, w: tw, h: th, S: lento ? 640 : 960 }); }
    if (detalle && !lento && Math.max(w, h) > lado * 1.3) zonas.push({ x: 0, y: 0, w, h, S: 1280 });
    let todas = []; const L = Math.max(w, h), area = b => (b.x2 - b.x1) * (b.y2 - b.y1);
    const dentro = (a, b) => Math.max(0, Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1)) * Math.max(0, Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1)) / Math.min(area(a), area(b)), fam = c => familia?.[c] ?? c;
    for (let i = 0; i < zonas.length; i++) {
      const z = zonas[i]; postMessage({ tipo: 'mirando', i: i + 1, de: zonas.length }); let r;
      try { r = await mirar(img, z, z.S); } catch (e) { if (!i) throw e; console.warn('No cabe el tamaño grande:', e.message); for (const [k, s] of sesiones) if (s.sesion === sesion) sesiones.delete(k); await sesion.release?.().catch?.(() => {}); break; } // tras quedarse sin memoria no es de fiar: se abre otra
      if (i) { // si ya hay varios claros de lo mismo (coches en una calle), valen también los pequeños menos claros
        const base = todas, k = {}; for (const o of base) if (o.p >= .4) k[fam(o.c)] = (k[fam(o.c)] || 0) + 1; r = r.filter(b => (b.p >= .45 || b.p >= .3 && k[fam(b.c)] >= 4) && Math.max(b.x2 - b.x1, b.y2 - b.y1) < L * .25 && !base.some(o => o.p >= .3 && fam(o.c) === fam(b.c) && dentro(o, b) > .7)); }
      todas = todas.concat(r);
    }
    if (zonas.length > 1) todas = sinRepetir(todas, 0.5);
    img.close();
    postMessage({ tipo: 'listo', id, motor, ms: Math.round(performance.now() - t0), cajas: todas.map(b => ({ c: b.c, p: b.p, x1: b.x1 / w, y1: b.y1 / h, x2: b.x2 / w, y2: b.y2 / h })) });
  } catch (e) { postMessage({ tipo: 'error', id, mensaje: e.message || String(e) }); }
}
