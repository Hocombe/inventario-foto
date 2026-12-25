// Inventario con Foto · detección en segundo plano. Nada sale del dispositivo.
import * as ort from './lib/ort.webgpu.min.mjs';
ort.env.wasm.wasmPaths = new URL('./lib/', import.meta.url).href;
ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(4, navigator.hardwareConcurrency || 2) : 1;
// Se guardan las dos sesiones: la rápida para el directo y la precisa para las fotos.
const sesiones = new Map();
let sesion = null, motor = '';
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

async function preparar(modelo, compatible) {
  const clave = modelo + compatible;
  if (sesiones.has(clave)) { ({ sesion, motor } = sesiones.get(clave)); return; }
  for (const [k, s] of sesiones) if (k.endsWith(!compatible)) { await s.sesion.release(); sesiones.delete(k); }
  sesion = null;
  const datos = await bajar(`./modelo/inventario-${modelo}.onnx`);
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
  for (const c of cajas.sort((a, b) => b.p - a.p)) if (!s.some(o => iou(o, c) > limite)) s.push(c);
  return s;
}

async function mirar(img, z, lado) {
  const k = lado / Math.max(z.w, z.h), w = Math.max(1, Math.round(z.w * k)), h = Math.max(1, Math.round(z.h * k));
  const W = Math.ceil(w / 32) * 32, H = Math.ceil(h / 32) * 32;
  const g = new OffscreenCanvas(W, H).getContext('2d', { willReadFrequently: true });
  g.fillStyle = 'rgb(114,114,114)'; g.fillRect(0, 0, W, H);
  g.imageSmoothingQuality = 'high';
  g.drawImage(img, z.x, z.y, z.w, z.h, 0, 0, w, h);
  const d = g.getImageData(0, 0, W, H).data, N = W * H, t = new Float32Array(N * 3);
  for (let i = 0, j = 0; i < N; i++, j += 4) { t[i] = d[j] / 255; t[i + N] = d[j + 1] / 255; t[i + 2 * N] = d[j + 2] / 255; }
  const sal = await sesion.run({ [sesion.inputNames[0]]: new ort.Tensor('float32', t, [1, 3, H, W]) });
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

let cola = Promise.resolve();
onmessage = ({ data }) => { cola = cola.then(() => atender(data)); };
async function atender({ id, blob, modelo, compatible, fondo, lado = 640 }) {
  try {
    await preparar(modelo, compatible);
    // Más resolución encuentra más, pero en el procesador tardaría demasiado.
    if (motor === 'procesador') lado = Math.min(lado, 640);
    const img = blob instanceof ImageBitmap ? blob : await createImageBitmap(blob), { width: w, height: h } = img, zonas = [{ x: 0, y: 0, w, h }];
    if (fondo) {
      const tw = w * 0.6, th = h * 0.6;
      for (const x of [0, w - tw]) for (const y of [0, h - th]) zonas.push({ x, y, w: tw, h: th });
    }
    const t0 = performance.now(); let todas = [];
    for (let i = 0; i < zonas.length; i++) {
      postMessage({ tipo: 'mirando', i: i + 1, de: zonas.length });
      try { todas.push(...await mirar(img, zonas[i], lado)); }
      catch (e) { if (lado <= 640) throw e; console.warn('No cabe el tamaño grande:', e.message); lado = 640; todas.push(...await mirar(img, zonas[i], lado)); }
    }
    if (fondo) todas = sinRepetir(todas, 0.5);
    img.close();
    postMessage({ tipo: 'listo', id, motor, ms: Math.round(performance.now() - t0), cajas: todas.map(b => ({ c: b.c, p: b.p, x1: b.x1 / w, y1: b.y1 / h, x2: b.x2 / w, y2: b.y2 / h })) });
  } catch (e) { postMessage({ tipo: 'error', id, mensaje: e.message || String(e) }); }
}
