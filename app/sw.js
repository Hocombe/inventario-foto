// Funciona sin internet y activa el modo rápido del procesador (aislamiento de origen).
const V = 'inv-1.5.0', PESADO = 'inv-pesado-3';
const BASE = ['./', 'index.html', 'estilo.css', 'tema.js', 'LICENCIAS.txt', 'app.js', 'datos.js', 'detector.js', 'velocidad.js', 'especies.js', 'zip.js', 'modelo/especies.txt', 'ayuda.html', 'manifest.webmanifest', 'modelo/clases.json', 'ayuda-sitio.jpg', 'ayuda-recuento.jpg', 'icono-192.png', 'icono-512.png', 'lib/ort.webgpu.min.mjs', 'lib/ort-wasm-simd-threaded.asyncify.mjs', 'lib/exceljs.min.js', 'lib/zxing_reader.js', 'lib/zxing_reader.wasm'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(BASE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('inv-') && n !== V && n !== PESADO).map(n => caches.delete(n)))).then(() => self.clients.claim())));
const aislar = r => {
  if (!r || r.status === 0) return r;
  const h = new Headers(r.headers);
  h.set('Cross-Origin-Opener-Policy', 'same-origin'); h.set('Cross-Origin-Embedder-Policy', 'require-corp'); h.set('Cross-Origin-Resource-Policy', 'same-origin');
  return new Response(r.body, { status: r.status, statusText: r.statusText, headers: h });
};
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin || u.pathname.includes('/api/')) return;
  const pesado = /\.onnx$|asyncify\.wasm$/.test(u.pathname);
  e.respondWith((async () => {
    const c = await caches.open(pesado ? PESADO : V);
    if (pesado) { const g = await c.match(e.request); if (g) return aislar(g); }
    try {
      const r = await fetch(e.request);
      if (r.ok && r.status === 200) e.waitUntil(c.put(e.request, r.clone()).catch(() => {}));
      return aislar(r);
    } catch (x) {
      const g = await c.match(e.request, { ignoreSearch: true }) || (e.request.mode === 'navigate' && await c.match('index.html'));
      if (g) return aislar(g); throw x;
    }
  })());
});
