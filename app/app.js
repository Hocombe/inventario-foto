import { todos, uno, guardar, borrar, nuevoId, cuenta, totales, comparar, sinTildes, copia, restaurar } from './datos.js';
import { Radar, ALTO } from './velocidad.js';
import { especies, interpretar } from './especies.js';
import { zip } from './zip.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vista = $('#vista'), dlg = $('#dlg'), L = localStorage;
const fecha = f => new Date(f).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
const CLASES = await (await fetch('modelo/clases.json')).json();
const POR = new Map(CLASES.flatMap(c => [[c.uno, c]]));
const GRUPOS = [...new Set(CLASES.map(c => c.grupo))];
const sinGrupos = () => { try { return new Set(JSON.parse(L.sinGrupos || '[]')); } catch { return new Set(); } };
/** Pone nombre a lo encontrado y deja fuera los grupos que no se quieren contar. */
const conNombre = cajas => { const no = sinGrupos(); return cajas.filter(b => !no.has(CLASES[b.c].grupo)).map(({ c, ...b }) => ({ ...b, n: CLASES[c].uno })); };
const enPlural = n => /\s|[sx]$/.test(n) ? n : /[aeiouáéó]$/i.test(n) ? n + 's' : /z$/.test(n) ? n.slice(0, -1) + 'ces' : /ón$/.test(n) ? n.slice(0, -2) + 'ones' : n + 'es';
const plural = (n, k) => k === 1 ? n : POR.get(n)?.varios || enPlural(n);
const color = n => { let h = 7; for (const c of n) h = (h * 31 + c.codePointAt(0)) % 360; return `hsl(${h} 90% 70%)`; };
const VEHICULOS = new Set('coche,camioneta,furgoneta,camión,autobús,ambulancia,motocicleta,escúter,tractor,excavadora'.split(','));
const FRUTAS = new Set('manzana,naranja,plátano,limón,lima,pera,melocotón,fresa,frambuesa,arándano,cereza,racimo de uvas,sandía,melón,piña,mango,kiwi,coco,granada,pomelo,higo,aguacate'.split(','));
const VERDE = new Set('planta,flor,ramo de flores,árbol,palmera,seta'.split(','));
const esAnimal = n => POR.get(n)?.grupo === 'Personas y animales' && n !== 'persona' && n !== 'concha';
const vivo = n => esAnimal(n) || VERDE.has(n) || FRUTAS.has(n);
/** Suma por familias: «14 vehículos» aunque sean coches, furgonetas y motos. */
function familias(t) {
  const c = f => Object.entries(t).reduce((a, [n, k]) => a + (f(n) ? k : 0), 0), s = suma(t), v = [[c(n => n === 'persona'), 'persona', 'personas'], [c(n => VEHICULOS.has(n)), 'vehículo', 'vehículos'], [c(esAnimal), 'animal', 'animales'], [c(n => FRUTAS.has(n)), 'fruta', 'frutas']].filter(([k]) => k);
  return s > 1 && v.length ? `<p class="familias">${v.map(([k, a, b]) => `<b>${k}</b> ${k === 1 ? a : b}`).join(' · ')} · <b>${s}</b> en total</p>` : '';
}
/** Seguridad a partir de la cual el contador de iguales acierta más. Se traslada a la escala de la barra de cada foto. */
const CORTE_IGUALES = .25;
const enEscala = p => p < CORTE_IGUALES ? .3 * p / CORTE_IGUALES : .3 + .7 * (p - CORTE_IGUALES) / (1 - CORTE_IGUALES);
const ESTADOS = ['Bueno', 'Regular', 'Malo', 'Por revisar'];

let tAviso; function aviso(t) { const a = $('#aviso'); a.textContent = t; a.classList.add('ver'); clearTimeout(tAviso); tAviso = setTimeout(() => a.classList.remove('ver'), 4000); }
const fallo = e => { console.error(e); aviso(e.message || 'Algo ha fallado.'); };
addEventListener('unhandledrejection', e => fallo(e.reason || {}));

// ---------- diálogos ----------
let alCerrar = null;
function abrir(html, cierre) { alCerrar = cierre || null; dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0; for (const b of $$('[data-cerrar]', dlg)) b.onclick = () => dlg.close(); }
dlg.addEventListener('close', () => { const f = alCerrar; alCerrar = null; f?.(); });
const preguntar = (t, si = 'Sí, continuar') => new Promise(r => {
  let v = false; abrir(`<h3>${esc(t)}</h3><div class="fila" style="margin-top:1rem"><button class="pri" id="si">${esc(si)}</button><button data-cerrar>Cancelar</button></div>`, () => r(v));
  $('#si').onclick = () => { v = true; dlg.close(); };
});
function formulario(titulo, cuerpo, alGuardar) {
  abrir(`<form method="dialog"><h3>${esc(titulo)}</h3>${cuerpo}<div class="fila" style="margin-top:.9rem"><button class="pri" type="submit">Guardar</button><button type="button" data-cerrar>Cancelar</button></div></form>`);
  $('form', dlg).onsubmit = async e => { e.preventDefault(); try { if (await alGuardar(Object.fromEntries(new FormData(e.target))) !== false) dlg.close(); } catch (x) { fallo(x); } };
}
const campo = (t, n, v = '', extra = '') => `<label class="campo"><span>${t}</span><input name="${n}" value="${esc(v)}" autocomplete="off" ${extra}></label>`;
const LISTA = `<datalist id="nombres">${CLASES.map(c => `<option value="${esc(c.uno)}">`).join('')}</datalist>`;

// ---------- detector ----------
// En el .apk los cálculos los hace el motor propio de Android (Motor.java); el proceso del reconocedor se lo pide a la página.
const PROPIO = !!window.Motor; window.__motor = (motor, r) => obrero?.postMessage({ motor, r });
let obrero, espera = new Map(), progreso = () => {};
const LADO_FOTO = 640;
const contarIguales = (blob, caja, alAvanzar, mas = {}) => detectar(blob, false, alAvanzar, mas.directo, { tarea: 'iguales', caja, ...mas });
const queEspecie = (blob, caja, alAvanzar) => detectar(blob, false, alAvanzar, false, { tarea: 'especies', caja });
function detectar(blob, fondo, alAvanzar, directo, mas) {
  if (!obrero) {
    obrero = new Worker('detector.js', { type: 'module' });
    obrero.onmessage = ({ data: d }) => {
      if (d.tipo === 'motor') { try { window.Motor[d.que](...(d.que === 'cerrar' ? [] : [d.id]), ...d.x); if (d.que === 'cerrar') __motor(d.id, {}); } catch (e) { __motor(d.id, { error: e.message }); } return; }
      if (d.tipo === 'listo' || d.tipo === 'error') { const p = espera.get(d.id); espera.delete(d.id); d.tipo === 'listo' ? p?.si(d) : p?.no(new Error(d.mensaje)); } else progreso(d);
    };
    obrero.onerror = () => { for (const p of espera.values()) p.no(new Error('El reconocimiento se ha detenido. Prueba el modelo rápido en Ajustes.')); espera.clear(); obrero.terminate(); obrero = null; };
  }
  progreso = alAvanzar;
  const id = nuevoId();
  return new Promise((si, no) => { espera.set(id, { si, no }); obrero.postMessage({ id, blob, fondo, modelo: directo ? 's' : L.modelo || 'm', lado: directo || LADO_FOTO, detalle: !directo, compatible: L.compatible === '1', propio: PROPIO && L.sinmotor !== '1', ...mas }, blob instanceof ImageBitmap ? [blob] : []); });
}
async function reducir(archivo, lado = 1920) {
  let b; try { b = await createImageBitmap(archivo, { imageOrientation: 'from-image' }); } catch { throw new Error('No se puede leer esa imagen. Prueba con JPG o PNG.'); }
  const k = Math.min(1, lado / Math.max(b.width, b.height)), c = document.createElement('canvas');
  c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext('2d').drawImage(b, 0, 0, c.width, c.height); b.close();
  return new Promise((si, no) => c.toBlob(x => x ? si(x) : no(new Error('No se pudo preparar la foto.')), 'image/jpeg', 0.88));
}
function esperaFoto(t) { abrir(`<h3>${esc(t)}</h3><p id="fase">Preparando…</p><progress id="pg"></progress><p class="suave">La foto no sale de este dispositivo.</p>`); dlg.oncancel = e => e.preventDefault(); }
function avance(d) {
  const f = $('#fase'), p = $('#pg'); if (!f) return;
  if (d.tipo === 'descarga') { f.textContent = `Cargando el reconocedor: ${(d.n / 1e6).toFixed(0)} MB${d.total ? ' de ' + (d.total / 1e6).toFixed(0) : ''} (la primera vez se descarga)`; if (d.total) { p.max = d.total; p.value = d.n; } }
  else if (d.tipo === 'preparando') { f.textContent = 'Preparando el reconocedor…'; p.removeAttribute('value'); }
  else { f.textContent = d.de > 1 ? `Mirando la parte ${d.i} de ${d.de}…` : 'Buscando objetos…'; if (d.de > 1) { p.max = d.de; p.value = d.i - 1; } else p.removeAttribute('value'); }
}
const finEspera = () => { dlg.oncancel = null; if ($('#fase')) dlg.close(); };

// ---------- navegación ----------
const SECCIONES = [['camara', '◉', 'Contar'], ['sitios', '▦', 'Sitios'], ['fichas', '▤', 'Fichas'], ['buscar', '⌕', 'Buscar'], ['ajustes', '⚙', 'Ajustes'], ['ayuda', '?', 'Ayuda']];
$('#menu').innerHTML = SECCIONES.map(([r, i, t]) => `<button data-ir="${r}" title="${t}"><span aria-hidden="true">${i}</span><span>${t}</span></button>`).join('');
for (const b of $$('[data-ir]')) b.onclick = () => ir(b.dataset.ir);
const ir = r => { if (location.hash === '#' + r) pintar(); else location.hash = r; };
let urls = [], turno = 0, alSalir = null;
const url = b => { if (!b) return ''; const u = URL.createObjectURL(b); urls.push(u); return u; };
async function pintar() {
  const mio = ++turno, [r, id, x] = (location.hash.slice(1) || 'camara').split('/'); alSalir?.(); alSalir = null;
  for (const u of urls) URL.revokeObjectURL(u); urls = [];
  const activo = ['sitio', 'recuento', 'comparar'].includes(r) ? 'sitios' : r;
  for (const b of $$('#menu button')) { const s = b.dataset.ir === activo; b.classList.toggle('on', s); s ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'); }
  try { await (VISTAS[r] || VISTAS.sitios)(id, x, () => mio === turno); } catch (e) { fallo(e); }
}
addEventListener('hashchange', () => { if (dlg.open) dlg.close(); pintar(); scrollTo(0, 0); });

// ---------- consultas ----------
const recuentosDe = async s => (await todos('recuentos')).filter(r => r.sitio === s).sort((a, b) => b.fecha.localeCompare(a.fecha));
const fotosDe = async r => (await todos('fotos')).filter(f => f.recuento === r).sort((a, b) => a.fecha.localeCompare(b.fecha));
async function totalDe(r) { return totales(r, await fotosDe(r.id)); }
const suma = t => Object.values(t).reduce((a, b) => a + b, 0);

function verLista() {
  abrir('<h3>Lo que reconoce</h3><input id="ql" type="text" inputmode="search" placeholder="Buscar un objeto" aria-label="Buscar un objeto"><div id="rl" style="margin:.7rem 0"></div><button data-cerrar>Cerrar</button>');
  const p = () => { const q = sinTildes($('#ql').value.trim()), h = GRUPOS.map(g => [g, CLASES.filter(c => c.grupo === g && sinTildes(c.uno + ' ' + c.varios).includes(q)).map(c => c.uno).sort((a, b) => a.localeCompare(b, 'es'))]).filter(([, l]) => l.length);
    $('#rl').innerHTML = h.map(([g, l]) => `<details ${q ? 'open' : ''}><summary><b>${esc(g)}</b> (${l.length})</summary><p>${l.map(esc).join(', ')}</p></details>`).join('') || '<p>No está en la lista. Puedes añadirlo a mano en cualquier foto con «Añadir los que faltan».</p>'; };
  p(); $('#ql').oninput = p;
}

function editarSitio(s) {
  formulario(s ? 'Cambiar el sitio' : 'Nuevo sitio', campo('Nombre', 'nombre', s?.nombre, 'required maxlength="80" placeholder="Despacho 3, Estantería A…"') + campo('Nota (opcional)', 'nota', s?.nota, 'maxlength="300"'), async d => {
    if (!d.nombre.trim()) return false;
    const o = { ...(s || { id: nuevoId(), creado: new Date().toISOString() }), nombre: d.nombre.trim(), nota: d.nota.trim() };
    await guardar('sitios', o); navigator.storage?.persist?.(); s ? pintar() : ir('sitio/' + o.id);
  });
}
async function quitarRecuento(id) { for (const f of await fotosDe(id)) await borrar('fotos', f.id); await borrar('recuentos', id); }

function editarFicha(f = {}, sitios) {
  const nueva = !f.id; let foto = f.blob || null;
  formulario(nueva ? 'Nueva ficha' : 'Ficha', `<div id="mini">${foto ? `<img src="${url(foto)}" alt="Foto de la ficha" style="max-width:100%;max-height:14rem;border-radius:.7rem">` : ''}</div>
  <div class="dos">${campo('Objeto', 'nombre', f.nombre, 'required list="nombres" maxlength="80"')}
  <label class="campo"><span>Sitio</span><select name="sitio"><option value="">Sin sitio</option>${sitios.map(s => `<option value="${s.id}" ${s.id === f.sitio ? 'selected' : ''}>${esc(s.nombre)}</option>`).join('')}</select></label>
  ${campo('Marca', 'marca', f.marca)}${campo('Modelo', 'modelo', f.modelo)}${campo('Número de serie', 'serie', f.serie)}${campo('Código de barras o QR', 'codigo', f.codigo)}
  ${campo('Unidades', 'cantidad', f.cantidad ?? 1, 'type="number" min="1" step="1" required inputmode="numeric"')}${campo('Precio por unidad (€)', 'precio', f.precio ?? '', 'type="number" min="0" step="0.01" inputmode="decimal"')}
  <label class="campo"><span>Estado</span><select name="estado">${ESTADOS.map(e => `<option ${e === f.estado ? 'selected' : ''}>${e}</option>`).join('')}</select></label>${campo('Nota', 'nota', f.nota)}</div>${LISTA}
  <div class="fila"><button type="button" id="leer">Leer código</button><label class="boton">Foto<input type="file" accept="image/*" id="ff" class="oculto"></label><button type="button" id="google">Buscar precio en Google</button>${nueva ? '' : '<button type="button" class="mal" id="quitar">Eliminar</button>'}</div>
  <p class="suave">Buscar en Google envía solo el texto: marca, modelo u objeto.</p>`, async d => {
    if (!d.nombre.trim()) return false;
    await guardar('fichas', { ...f, id: f.id || nuevoId(), creado: f.creado || new Date().toISOString(), ...d, nombre: d.nombre.trim(), cantidad: Math.max(1, Math.round(+d.cantidad) || 1), precio: d.precio === '' ? null : +d.precio, blob: foto });
    aviso('Ficha guardada'); pintar();
  });
  const form = $('form', dlg);
  $('#google').onclick = () => { const q = [form.marca.value, form.modelo.value].filter(Boolean).join(' ') || form.nombre.value; if (q) open('https://www.google.com/search?tbm=shop&q=' + encodeURIComponent(q), '_blank', 'noopener,noreferrer'); };
  $('#ff').onchange = async e => { if (e.target.files[0]) { foto = await reducir(e.target.files[0], 1000); $('#mini').innerHTML = `<img src="${url(foto)}" alt="Foto de la ficha" style="max-width:100%;max-height:14rem;border-radius:.7rem">`; } };
  $('#leer').onclick = () => { const d = Object.fromEntries(new FormData(form)); leerCodigo(c => editarFicha({ ...f, ...d, blob: foto, codigo: c || d.codigo }, sitios)); };
  if (!nueva) $('#quitar').onclick = async () => { if (await preguntar(`¿Eliminar la ficha «${f.nombre}»? No se puede deshacer.`, 'Eliminar')) { await borrar('fichas', f.id); pintar(); } };
}

// ---------- códigos ----------
let zx; const lector = () => zx ||= (ZXingWASM.prepareZXingModule({ overrides: { locateFile: f => new URL('lib/' + f, location.href).href } }), true);
const codigos = async x => { lector(); return (await ZXingWASM.readBarcodes(x, { tryHarder: true, maxNumberOfSymbols: 1 })).filter(r => r.isValid && r.text)[0]?.text; };
function leerCodigo(fin) {
  let flujo, vivo = true, valor = null;
  abrir(`<h3>Leer código</h3><video id="vid" playsinline muted></video><p id="est">Apunta al código de barras o QR.</p><div class="fila"><label class="boton">Usar una foto<input type="file" accept="image/*" capture="environment" id="fc" class="oculto"></label><button data-cerrar>Cancelar</button></div>`,
    () => { vivo = false; flujo?.getTracks().forEach(t => t.stop()); setTimeout(() => fin(valor), 0); });
  const listo = c => { valor = c; navigator.vibrate?.(60); aviso('Código leído: ' + c); dlg.close(); };
  $('#fc').onchange = async e => { try { const c = e.target.files[0] && await codigos(await reducir(e.target.files[0], 2400)); if (c) listo(c); else $('#est').textContent = 'No encuentro ningún código en la foto. Acércate más.'; } catch (x) { fallo(x); } };
  (async () => {
    try {
      flujo = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 } } });
      if (!vivo) return flujo.getTracks().forEach(t => t.stop());
      const v = $('#vid'), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true }); v.srcObject = flujo; await v.play();
      while (vivo) {
        if (v.videoWidth) { c.width = v.videoWidth; c.height = v.videoHeight; g.drawImage(v, 0, 0); const t = await codigos(g.getImageData(0, 0, c.width, c.height)); if (t && vivo) return listo(t); }
        await new Promise(r => setTimeout(r, 180));
      }
    } catch { if (vivo && $('#vid')) { $('#vid').remove(); $('#est').textContent = 'No puedo usar la cámara en directo. Haz una foto del código.'; } }
  })();
}

/** Dibuja los recuadros [[caja, elegida]] sobre un lienzo del tamaño dado. */
function marcos(c, ancho, alto, cajas) {
  const e = devicePixelRatio || 1, em = parseFloat(getComputedStyle(document.documentElement).fontSize) * e; c.width = ancho * e; c.height = alto * e;
  const g = c.getContext('2d'); g.font = `700 ${em * .85}px system-ui,sans-serif`; g.textBaseline = 'middle';
  const rotulos = []; let num = 0; const pt = Math.max(em * .62, Math.min(em * .95, c.width * .02));
  for (const [b, el] of cajas) {
    if (b.igual && !el) { // Los iguales llevan un punto numerado: se repasan mejor que con recuadros.
      const x = (b.x1 + b.x2) / 2 * c.width, y = (b.y1 + b.y2) / 2 * c.height, r = Math.min(pt, Math.max(4 * e, Math.min(b.x2 - b.x1, (b.y2 - b.y1) * c.height / c.width) * c.width * .45)); num++;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = color(b.n); g.fill(); g.lineWidth = 1.5 * e; g.strokeStyle = '#000'; g.stroke();
      if (r > em * .4) { g.save(); g.font = `700 ${r * (num > 99 ? .85 : 1.1)}px system-ui,sans-serif`; g.textAlign = 'center'; g.fillStyle = '#000'; g.fillText(num, x, y + r * .06); g.restore(); } continue;
    }
    const x = b.x1 * c.width, y = b.y1 * c.height, w = (b.x2 - b.x1) * c.width, h = (b.y2 - b.y1) * c.height, col = color(b.n);
    g.lineWidth = (el ? 5 : 2.5) * e; g.strokeStyle = '#000'; g.strokeRect(x - e, y - e, w + 2 * e, h + 2 * e); g.strokeStyle = el ? '#fff' : col; g.strokeRect(x, y, w, h);
    const tx = b.t || b.n, tw = g.measureText(tx).width + em * .5; if (!b.mudo && (el || b.t || w > tw * .7)) { const ty = Math.max(0, y); if (!el && !b.t && rotulos.some(q => x < q[0] + q[2] && x + tw > q[0] && Math.abs(ty - q[1]) < em * 1.2)) continue; rotulos.push([x, ty, tw]); // sin rótulos encima de otros: el color ya dice qué es
      g.fillStyle = col; g.fillRect(x, ty, tw, em * 1.2); g.fillStyle = '#000'; g.fillText(tx, x + em * .25, ty + em * .62); }
  }
}
const frase = t => Object.entries(t).map(([n, k]) => `<span class="ficha"><span class="punto" style="background:${color(n)}"></span><b>${k}</b> ${esc(plural(n, k))}</span>`).join('');
/** Reconoce una foto y la guarda en un recuento. */
async function contarFoto(archivo, recuento, titulo, mas) {
  esperaFoto(titulo); const blob = await reducir(archivo), d = await detectar(blob, false, avance);
  const f = { id: nuevoId(), recuento, fecha: new Date().toISOString(), umbral: 0.3, motor: d.motor, ms: d.ms, blob, cajas: conNombre(d.cajas) };
  if (mas?.igual) { const q = await contarIguales(blob, mas.igual, avance); ponerIguales(f, nombreEn(f, mas.igual) || mas.nombre || 'objeto', q.cajas); f.ms += q.ms; }
  if (mas?.especie) f.cajas = [...f.cajas.filter(b => solapa(b, mas.especie) < .5), mas.especie];
  await guardar('fotos', f); return f;
}
const cruza = (a, b) => { const x = (a.x1 + a.x2) / 2, y = (a.y1 + a.y2) / 2, k = Math.sqrt((a.x2 - a.x1) * (a.y2 - a.y1) / Math.max(1e-9, (b.x2 - b.x1) * (b.y2 - b.y1))); return x > b.x1 && x < b.x2 && y > b.y1 && y < b.y2 && k > .4 && k < 2.5; };
/** Pone en la foto los iguales encontrados, sin contar dos veces lo que ya estaba. */
function ponerIguales(f, nombre, cajas) {
  const nuevas = cajas.map(b => ({ ...b, p: enEscala(b.p), n: nombre, igual: true })).filter(b => b.p > .1), seguras = nuevas.filter(b => b.p >= f.umbral);
  const fuera = f.cajas.filter(b => b.fuera);
  f.cajas = [...f.cajas.filter(b => b.fuera || (b.n !== nombre && (b.fija || !seguras.some(q => cruza(b, q))))), ...nuevas.filter(b => !fuera.some(q => q.n === nombre && solapa(b, q) > .5))];
  return seguras.length;
}
/** Se hace solo si la persona lo pide: en escenas corrientes añade de más. Con muchos objetos del mismo tipo, usa los más claros de ejemplo y busca los que el reconocedor se ha dejado. */
const MIN_IGUALES = 5;
const completable = f => { if (f.cajas.some(b => b.igual)) return ''; const t = suma1(f.cajas.filter(b => cuenta(b, f)).map(b => VEHICULOS.has(b.n) ? { n: 'vehículo' } : b)), [n, k] = Object.entries(t).sort((a, b) => b[1] - a[1])[0] || []; return k >= MIN_IGUALES ? plural(n, k) : ''; };
async function completar(f, alAvanzar) {
  if (f.cajas.some(b => b.igual)) return 0;
  const g = new Map(), lado = b => Math.sqrt((b.x2 - b.x1) * (b.y2 - b.y1)), dentro = (q, z) => { const x = (q.x1 + q.x2) / 2, y = (q.y1 + q.y2) / 2; return x > z.x1 && x < z.x2 && y > z.y1 && y < z.y2; };
  for (const b of f.cajas) if (cuenta(b, f)) { const k = VEHICULOS.has(b.n) ? 'vehículo' : b.n; g.set(k, [...g.get(k) || [], b]); }
  let mas = 0;
  for (const u of [...g.values()].filter(u => u.length >= MIN_IGUALES).sort((a, b) => b.length - a.length).slice(0, 1)) {
    const md = u.map(lado).sort((a, b) => a - b)[u.length >> 1], ej = u.filter(b => lado(b) > md / 1.4 && lado(b) < md * 1.4).sort((a, b) => b.p - a.p).slice(0, 3), V = [];
    for (const e of ej) { const d = await contarIguales(f.blob, e, alAvanzar); f.ms += d.ms; V.push(d.cajas.filter(q => enEscala(q.p) >= .3 && !u.some(z => dentro(q, z)))); }
    if (!V.length) continue; const nuevas = V.sort((a, b) => a.length - b.length)[V.length >> 1], n = Object.entries(suma1(u)).sort((a, b) => b[1] - a[1])[0][0];
    f.cajas.push(...nuevas.filter(q => !f.cajas.some(z => z.fuera && z.n === n && dentro(q, z))).map(q => ({ ...q, p: enEscala(q.p), n, igual: true, auto: true }))); mas += nuevas.length;
  }
  return mas;
}
const suma1 = u => u.reduce((a, b) => (a[b.n] = (a[b.n] || 0) + 1, a), {});
const nombreEn = (f, c) => f.cajas.filter(b => cuenta(b, f)).map(b => [solapa(b, c), b.n]).sort((a, b) => b[0] - a[0]).find(([v]) => v > .35)?.[1];
const RAPIDOS = 'Recuentos rápidos';
async function fotoRapida(archivos, mas) {
  if (!archivos.length) return; let r;
  try {
    let s = (await todos('sitios')).find(x => x.nombre === RAPIDOS); if (!s) { s = { id: nuevoId(), nombre: RAPIDOS, creado: new Date().toISOString(), nota: 'Lo que cuentas sin elegir sitio. Puedes moverlo desde cada recuento.' }; await guardar('sitios', s); }
    r = { id: nuevoId(), sitio: s.id, fecha: new Date().toISOString(), ajustes: {} }; await guardar('recuentos', r);
    for (let i = 0; i < archivos.length; i++) await contarFoto(archivos[i], r.id, archivos.length > 1 ? `Foto ${i + 1} de ${archivos.length}` : 'Contando objetos', mas);
    navigator.storage?.persist?.();
  } catch (x) { if (r && !(await fotosDe(r.id)).length) await quitarRecuento(r.id); fallo(x); r = r && await uno('recuentos', r.id); } finally { finEspera(); }
  if (r) ir('recuento/' + r.id);
}
const solapa = (a, b) => { const w = Math.min(a.x2, b.x2) - Math.max(a.x1, b.x1), h = Math.min(a.y2, b.y2) - Math.max(a.y1, b.y1); return w <= 0 || h <= 0 ? 0 : w * h / ((a.x2 - a.x1) * (a.y2 - a.y1) + (b.x2 - b.x1) * (b.y2 - b.y1) - w * h); };
/** Sigue los objetos entre imágenes para que el número no baile: cuenta lo visto dos veces y aguanta dos fallos. */
export function seguir(pistas, vistas) {
  const libres = [...vistas].sort((a, b) => b.p - a.p);
  for (const t of [...pistas].sort((a, b) => b.veces - a.veces)) {
    let m = -1, v = .25; libres.forEach((d, i) => { const s = d.n === t.n ? solapa(d, t) : 0; if (s > v) { v = s; m = i; } });
    if (m >= 0) { Object.assign(t, libres.splice(m, 1)[0]); t.veces++; t.faltas = 0; } else t.faltas++;
  }
  return [...pistas.filter(t => t.faltas <= (t.veces > 1 ? 2 : 0)), ...libres.map(d => ({ ...d, veces: 1, faltas: 0 }))];
}

// Hacia dónde queda el cielo, según el móvil: hace falta para saber a qué distancia está el suelo que se ve.
let peso3 = null; addEventListener('devicemotion', e => { const g = e.accelerationIncludingGravity; if (g?.x == null) return; const n = [g.x, g.y, g.z]; peso3 = peso3 ? peso3.map((v, i) => v * .85 + n[i] * .15) : n; });
function arriba() { if (!peso3) return null; const l = Math.hypot(...peso3); if (l < 7 || l > 12.5) return null; const [x, y, z] = peso3.map(v => v / l), a = screen.orientation?.angle || 0; return a === 90 ? [-y, x, z] : a === 270 ? [y, -x, z] : a === 180 ? [-x, -y, z] : [x, y, z]; }
const MODOS = {
  contar: ['Contar', '¿Qué quieres contar?', 'Enciende la cámara y apunta, o haz una foto.'],
  iguales: ['Iguales', 'Contar muchos iguales', 'Para tornillos, fruta, latas, ropa… Enciende la cámara y rodea uno con el dedo.'],
  especie: ['Especie', '¿Qué animal o planta es?', 'Enciende la cámara y apunta de cerca a un animal, una planta, un pez o una seta.'],
  velocidad: ['Velocidad', '¿A qué velocidad va?', 'Para coches, personas, bicicletas y animales. Apoya el móvil o sujétalo quieto, y mejor de lado.'],
};
// ---------- vistas ----------
const VISTAS = {
  async camara(_, __, vale) {
    vista.innerHTML = `<div class="lienzo directo oculto" id="caja"><video id="vivo" playsinline muted></video><canvas id="cv"></canvas></div>
    <div id="modos" class="fila" role="group" aria-label="Qué hacer con la cámara">${Object.entries(MODOS).map(([k, [t]]) => `<button data-modo="${k}">${t}</button>`).join('')}</div><div id="ahora" class="panel vacio"></div><div id="regla" class="fila oculto"></div>
    <div class="fila mandos"><button class="pri" id="enc">Encender la cámara</button><label class="boton" id="lf">Hacer foto<input type="file" accept="image/*" capture="environment" id="cam" class="oculto"></label><label class="boton" id="lg">Elegir foto<input type="file" accept="image/*" multiple id="gal" class="oculto"></label></div><p class="suave" id="pie">Las imágenes no salen de este dispositivo.</p>`;
    const raiz = document.documentElement; let toque = null, claves = '', flujo = null, viva = 0, pausada = false, solo = '', pistas = [], lado = 480, modo = MODOS[L.modo] ? L.modo : 'contar', ej = null, extra = null, radar = null, medias = [], ultima = null, marca = null;
    const v = $('#vivo'), ahora = $('#ahora'), enc = $('#enc');
    const apagar = () => { viva++; flujo?.getTracks().forEach(t => t.stop()); flujo = null; pistas = []; v.srcObject = null; raiz.classList.remove('envivo'); };
    // La caja toma la forma exacta de la imagen: así llena la pantalla y los marcos cuadran, también al girar el móvil.
    v.onresize = () => { if (v.videoWidth) $('#caja').style.setProperty('--r', v.videoWidth / v.videoHeight); };
    const reposo = () => { marca = null; apagar(); $('#regla').classList.add('oculto'); $('#caja').classList.add('oculto'); $('#lf').classList.remove('oculto'); $('#lg').classList.remove('oculto'); $('#foto')?.remove(); enc.textContent = 'Encender la cámara'; enc.classList.add('pri'); $('.mandos').before(ahora); ahora.className = 'panel vacio'; ahora.innerHTML = `<h2>${MODOS[modo][1]}</h2><p>${MODOS[modo][2]}</p>`; $('#pie').textContent = 'Las imágenes no salen de este dispositivo.'; };
    const mostrar = () => {
      const fijas = pistas.filter(t => t.veces > 1), t = totales({}, [{ umbral: 0, cajas: fijas }]); if (solo && !t[solo]) t[solo] = 0;
      marcos($('#cv'), v.clientWidth, v.clientHeight, fijas.filter(b => !solo || b.n === solo).map(b => [b, false]));
      const e = Object.entries(t), k = JSON.stringify([solo, e.map(([n]) => n), !!familias(t)]);
      // Si los objetos son los mismos solo cambian los números: así se puede deslizar y tocar la lista sin que salte.
      if (k === claves && $('[data-n]', ahora)) { for (const b of $$('[data-n]', ahora)) { const n = b.dataset.n; $('b', b).textContent = t[n]; $('.nom', b).textContent = plural(n, t[n]); } const fa = $('.familias', ahora); if (fa) fa.outerHTML = familias(t) || '<p class="familias"></p>'; if (solo) { $('.grande b', ahora).textContent = t[solo]; $('.grande span', ahora).textContent = plural(solo, t[solo]); } return; }
      claves = k;
      ahora.innerHTML = e.length ? (solo ? '' : familias(t)) + (solo ? `<p class="grande"><b>${t[solo]}</b> <span>${esc(plural(solo, t[solo]))}</span></p>` : '') + `<div class="fila">${e.map(([n, k]) => `<button data-n="${esc(n)}" class="${solo === n ? 'on' : ''}"><span class="punto" style="background:${color(n)}"></span><b>${k}</b> <span class="nom">${esc(plural(n, k))}</span></button>`).join('')}</div><p class="suave">${solo ? 'Toca otra vez para ver todo.' : 'Toca uno para contar solo ese.'}</p>` : '<p>No veo nada que conozca. Acércate, o prueba con <b>Iguales</b>.</p>';
    };
    ahora.onpointerdown = e => { const b = e.target.closest('[data-n]'); toque = b && { n: b.dataset.n, x: e.clientX, y: e.clientY }; };
    ahora.onpointercancel = () => { toque = null; };
    ahora.onpointerup = e => { const q = toque; toque = null; if (q && Math.hypot(e.clientX - q.x, e.clientY - q.y) < 12) { solo = solo === q.n ? '' : q.n; mostrar(); } };
    ahora.onkeydown = e => { const b = (e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-n]'); if (b) { e.preventDefault(); solo = solo === b.dataset.n ? '' : b.dataset.n; mostrar(); } };
    const limpiar = () => { if (marca) { marca = null; v.play().catch(() => {}); } ej = extra = radar = ultima = null; pistas = []; medias = []; solo = ''; claves = ''; marcos($('#cv'), v.clientWidth, v.clientHeight, []); $('#caja').classList.toggle('rodear', modo === 'iguales'); regla(); };
    const cambiar = m => { if (m === modo && flujo) { if (marca) soltar(); return; } modo = L.modo = m; for (const b of $$('[data-modo]')) { b.classList.toggle('on', b.dataset.modo === m); b.setAttribute('aria-pressed', b.dataset.modo === m); } limpiar(); if (flujo) ahora.innerHTML = m === 'iguales' ? RODEA : '<p id="fd">Un momento…</p>'; else reposo(); };
    const RODEA = '<p><b>Rodea con el dedo uno entero.</b> Contaré los que sean iguales.</p>';
    // Velocidad: marcar en el suelo una distancia conocida. Con la imagen parada se ponen los dos extremos y se escriben los metros.
    const regla = () => { const d = $('#regla'), c = radar?.cal; d.classList.toggle('oculto', modo !== 'velocidad' || !flujo || !!marca); d.innerHTML = c ? `<span class="ficha">Marcados <b>${esc(numero(c.metros))}</b> m</span><button id="nomarca">Quitar la marca</button>` : '<button id="simarca">Marcar una distancia</button>'; if (c) $('#nomarca').onclick = () => { if (radar) { radar.quitar(); radar.habia = false; } regla(); }; else $('#simarca').onclick = marcar; };
    const numero = n => n.toLocaleString('es-ES', { maximumFractionDigits: 2 });
    const marcar = () => { if (!v.videoWidth || !flujo) return; v.pause(); marca = { p: [], g: chico(), arr: arriba() }; pinta([]); $('#caja').classList.add('rodear'); regla(); paso(); };
    const soltar = () => { marca = null; $('#caja').classList.remove('rodear'); v.play().catch(() => {}); ahora.innerHTML = '<p id="fd">Un momento…</p>'; regla(); };
    const paso = () => {
      const n = marca.p.length; if (n < 2) { ahora.innerHTML = `<p><b>${n ? 'Ahora toca el otro extremo.' : 'Toca en el suelo un extremo de la distancia que conoces.'}</b> ${n ? '' : 'Mejor a lo largo de por donde pasan.'}</p><div class="fila"><button id="mno">Cancelar</button></div>`; $('#mno').onclick = soltar; return; }
      if ($('#mm')) return; ahora.innerHTML = `<label for="mm"><b>¿Cuántos metros hay entre los dos puntos?</b></label><div class="fila"><input id="mm" inputmode="decimal" autocomplete="off" value="${esc(L.metros || '')}" placeholder="10"><button class="pri" id="msi">Listo</button><button id="mno">Cancelar</button></div><p class="suave">Puedes arrastrar los puntos para ajustarlos.</p>`; $('#mno').onclick = soltar;
      const si = () => { const m = parseFloat($('#mm').value.trim().replace(',', '.')), [a, b] = marca.p; if (!(m >= .5 && m <= 500)) return aviso('Escribe los metros, por ejemplo 10 o 7,5.'); if (Math.hypot((a[0] - b[0]) * v.clientWidth, (a[1] - b[1]) * v.clientHeight) < 40) return aviso('Los dos puntos están muy juntos. Sepáralos o elige una distancia más larga.');
        L.metros = numero(m).replace(/\./g, ''); radar = new Radar(); radar.arriba = marca.arr; radar.calibrar(a, b, m, marca.g); radar.habia = true; soltar(); }; $('#msi').onclick = si; $('#mm').onkeydown = e => { if (e.key === 'Enter') si(); };
    };
    /** La raya entre los dos puntos y, al mover uno, una lupa para afinar. */
    const raya = (P, lupa) => {
      const c = $('#cv'), g = c.getContext('2d'), e = devicePixelRatio || 1, Q = P.map(([x, y]) => [x * c.width, y * c.height]), r = 7 * e;
      if (Q[1]) for (const [w, q] of [[6, '#000'], [3, '#ffd400']]) { g.beginPath(); g.moveTo(...Q[0]); g.lineTo(...Q[1]); g.lineWidth = w * e; g.strokeStyle = q; g.stroke(); }
      for (const q of Q) { g.beginPath(); g.arc(...q, r, 0, 7); g.lineWidth = 5 * e; g.strokeStyle = '#000'; g.stroke(); g.lineWidth = 2.5 * e; g.strokeStyle = '#ffd400'; g.stroke(); }
      if (lupa) { const R = 60 * e, [x, y] = lupa, cx = x > .5 ? R + 8 * e : c.width - R - 8 * e, cy = c.height * .3, s = R * 2 / c.width * v.videoWidth / 3; g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip(); g.fillStyle = '#000'; g.fillRect(cx - R, cy - R, 2 * R, 2 * R); g.drawImage(v, x * v.videoWidth - s / 2, y * v.videoHeight - s / 2, s, s, cx - R, cy - R, 2 * R, 2 * R); g.restore(); g.lineWidth = 3 * e; g.strokeStyle = '#ffd400'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.moveTo(cx - R / 4, cy); g.lineTo(cx + R / 4, cy); g.moveTo(cx, cy - R / 4); g.lineTo(cx, cy + R / 4); g.stroke(); }
    };
    // Rodear un objeto en directo: la imagen se para mientras se dibuja, para que el recuadro caiga donde toca.
    let ini = null, trazo = null; const caja = $('#caja'), en = e => { const q = v.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)), Math.min(1, Math.max(0, (e.clientY - q.top) / q.height))]; };
    const mover = e => { marca.p[marca.i] = en(e); pinta([]); raya(marca.p, marca.p[marca.i]); };
    caja.onpointerdown = e => { if (marca) { const q = en(e), d = marca.p.map(p => Math.hypot((p[0] - q[0]) * v.clientWidth, (p[1] - q[1]) * v.clientHeight)); marca.i = marca.p.length < 2 && !(d[0] < 30) ? marca.p.length : d[1] < d[0] ? 1 : 0; caja.setPointerCapture(e.pointerId); mover(e); return; } if (modo !== 'iguales' || !flujo || !v.videoWidth) return; v.pause(); ej = null; ini = en(e); caja.setPointerCapture(e.pointerId); };
    caja.onpointermove = e => { if (marca) { if (marca.i != null) mover(e); return; } if (!ini) return; const [x, y] = en(e); trazo = { n: 'este', p: 1, x1: Math.min(x, ini[0]), x2: Math.max(x, ini[0]), y1: Math.min(y, ini[1]), y2: Math.max(y, ini[1]) }; marcos($('#cv'), v.clientWidth, v.clientHeight, [[trazo, true]]); };
    caja.onpointerup = caja.onpointercancel = async e => {
      if (marca) { if (marca.i == null) return; marca.i = null; pinta([]); raya(marca.p); paso(); return; }
      if (!ini) return; const t = trazo; ini = trazo = null; const vale = e.type === 'pointerup' && t && (t.x2 - t.x1) * v.clientWidth > 6 && (t.y2 - t.y1) * v.clientHeight > 6;
      if (vale) { medias = []; pistas = []; ej = { clave: nuevoId(), caja: t, primera: await createImageBitmap(v) }; ahora.innerHTML = '<p id="fd">Buscando los iguales…</p>'; } else { limpiar(); ahora.innerHTML = RODEA; }
      v.play().catch(() => {});
    };
    const pinta = lista => marcos($('#cv'), v.clientWidth, v.clientHeight, lista);
    const gc = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    const chico = () => { const k = 320 / Math.max(v.videoWidth, v.videoHeight), W = Math.round(v.videoWidth * k), H = Math.round(v.videoHeight * k); gc.canvas.width = W; gc.canvas.height = H; gc.drawImage(v, 0, 0, W, H); const d = gc.getImageData(0, 0, W, H).data, g = new Float32Array(W * H); for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11; return { g, W, H }; };
    /** Una vuelta de cámara en cada modo. Devuelve lo que tardó el reconocedor. */
    const imagen = l => { const k = Math.min(1, l / Math.max(v.videoWidth, v.videoHeight)); return createImageBitmap(v, { resizeWidth: Math.round(v.videoWidth * k), resizeHeight: Math.round(v.videoHeight * k), resizeQuality: 'medium' }); };
    const PASO = {
      async contar(av) { const d = await detectar(await imagen(lado), false, av, lado); if (modo !== 'contar') return d; pistas = seguir(pistas, conNombre(d.cajas.filter(b => b.p >= .3))); mostrar(); return d; },
      async iguales(av) {
        if (!ej) { await new Promise(r => setTimeout(r, 120)); return null; }
        const m = ej, im = m.primera || await createImageBitmap(v); m.primera = null; const d = await contarIguales(im, m.caja, av, { directo: 640, clave: m.clave }); if (m !== ej || modo !== 'iguales') return d;
        pistas = d.cajas.filter(b => b.p >= CORTE_IGUALES).map(b => ({ ...b, n: 'igual', igual: true })); medias.push(pistas.length); if (medias.length > 7) medias.shift();
        const k = [...medias].sort((a, b) => a - b)[medias.length >> 1], chicos = pistas.length && Math.sqrt((pistas[0].x2 - pistas[0].x1) * (pistas[0].y2 - pistas[0].y1)) < .025; pinta(pistas.map(b => [b, false]));
        ahora.innerHTML = `<p class="grande"><b>${k}</b> <span>${k === 1 ? 'igual' : 'iguales'}</span></p><p class="suave">${chicos ? 'Son muy pequeños: acércate o haz la foto, que mira con más detalle.' : 'Rodea otro para cambiar de objeto. La foto cuenta con más detalle.'}</p>`; return d;
      },
      async especie(av) {
        const bm = await createImageBitmap(v), copia = await createImageBitmap(bm), d = await detectar(bm, false, av, 480); if (modo !== 'especie') { copia.close(); return d; }
        const c = conNombre(d.cajas.filter(b => b.p >= .25)).filter(b => vivo(b.n)).sort((a, b) => peso(b) - peso(a))[0], q = await queEspecie(copia, c, av), E = await especies(); if (modo !== 'especie') return d;
        medias.push(new Map(q.especies)); if (medias.length > 4) medias.shift(); const m = new Map(); for (const x of medias) for (const [i, p] of x) m.set(i, (m.get(i) || 0) + p / medias.length);
        const r = interpretar([...m].sort((a, b) => b[1] - a[1]), E), W = v.videoWidth, H = v.videoHeight, l = Math.min(W, H), z = c || { x1: .5 - l / W / 2, x2: .5 + l / W / 2, y1: .5 - l / H / 2, y2: .5 + l / H / 2 };
        extra = r.nivel === 'duda' || !c ? null : { ...c, n: r.titulo, p: 1, fija: true }; pinta([[{ ...z, n: r.titulo, mudo: true }, false]]);
        ahora.innerHTML = `<p class="grande"><span><b class="nombre">${esc(r.titulo)}</b></span></p><p>${r.sci ? `<i>${esc(r.sci)}</i> · ` : ''}${r.nivel === 'duda' ? 'Acércate más o cambia de ángulo.' : `seguridad ${Math.round(r.seguridad * 100)} %`}</p>${r.otras.length ? `<p class="suave">${r.nivel === 'especie' ? 'O quizá' : 'Se parece a'}: ${r.otras.map(e => esc(e.es || e.sci)).join(', ')}.</p>` : ''}${r.comer ? '<p class="suave">No lo uses para decidir si algo se puede comer.</p>' : ''}`; return { ...d, ms: d.ms + q.ms };
      },
      async velocidad(av) {
        // El reconocedor trabaja por su lado; mientras, se mide en cada imagen que da la cámara.
        if (marca) { await new Promise(r => setTimeout(r, 120)); return null; }
        const r = radar ||= new Radar(), va = () => modo === 'velocidad' && radar === r && flujo && !marca, cuadro = () => { const g = chico(), t = performance.now(); r.arriba = arriba(); r.cuadro(g.g, g.W, g.H, t); return t; };
        let d = null, mal = null; const l = Math.max(lado, 416), t0 = cuadro(), im = await imagen(l);
        detectar(im, false, av, l).then(x => { d = x; }, e => { mal = e; });
        do { await siguiente(); if (!va()) return d; cuadro(); medidas(r); } while (!d && !mal); if (mal) throw mal; if (!va()) return d;
        r.ver(conNombre(d.cajas.filter(b => b.p >= .3)).filter(b => ALTO[b.n]), t0); medidas(r); return d;
      },
    };
    const siguiente = () => new Promise(r => { const f = setTimeout(r, 200), y = () => { clearTimeout(f); r(); }; v.requestVideoFrameCallback ? v.requestVideoFrameCallback(y) : requestAnimationFrame(y); });
    let escrito = 0;
    const medidas = r => {
      const t = performance.now(), ps = r.pistas, brusco = t - r.brusco < 500 && r.brusco > 0, km = p => p.tramo && !p.quieto ? Math.round(p.tramo) : p.kmh == null || p.duda ? null : p.quieto ? 0 : Math.round(p.kmh); pinta(ps.map(p => [{ ...p, t: km(p) ? `${km(p)} km/h` : p.n }, false])); if (r.cal) { raya(r.marcas); r.habia = true; } else if (r.habia) { r.habia = false; regla(); aviso('El móvil se ha movido: vuelve a marcar la distancia.'); }
      const mov = brusco ? [] : ps.filter(p => km(p)).sort((a, b) => b.kmh - a.kmh); if (mov[0]) ultima = { t, n: mov[0].n, k: km(mov[0]) }; else if (ultima && t - ultima.t > 4000) ultima = null;
      if (t - escrito < 250 || (!r.tarda && $('#fd'))) return; escrito = t; // el número grande no baila: se escribe cuatro veces por segundo
      ahora.innerHTML = brusco && !ultima ? '<p><b>Sujeta el móvil quieto</b> para poder medir.</p>' : mov.length ? `<p class="grande"><b>${km(mov[0])}</b> <span>km/h, ${esc(mov[0].n)}${mov[0].fiable || mov[0].tramo ? '' : ' (poco seguro)'}</span></p>${mov.length > 1 ? `<div class="fila">${mov.slice(1, 6).map(p => `<span class="ficha">${esc(p.n)} <b>${km(p)}</b> km/h</span>`).join('')}</div>` : ''}<p class="suave">${mov[0].tramo ? `Media entre las dos marcas: ${numero(r.cal.metros)} m en ${numero(mov[0].segundos)} s.` : mov[0].porMarca ? 'Medida con la distancia que marcaste.' : 'Aproximada: supone el tamaño normal de cada objeto.'}</p>` : ultima ? `<p class="grande"><b>${ultima.k}</b> <span>km/h, ${esc(ultima.n)}</span></p><p class="suave">Última medida.</p>` : `<p>${ps.length ? ps.some(p => km(p) === 0) && ps.every(p => km(p) === 0 || p.corta) ? 'Lo que veo está parado.' : 'Midiendo…' : 'Apunta a un coche, una persona, una bicicleta o un animal que se mueva.'}</p>`;
    };
    const peso = b => b.p * Math.sqrt((b.x2 - b.x1) * (b.y2 - b.y1)) * (1 - Math.min(.7, Math.hypot((b.x1 + b.x2) / 2 - .5, (b.y1 + b.y2) / 2 - .5)));
    const encender = async () => {
      const mia = ++viva, sigue = () => mia === viva && vale(); enc.disabled = true;
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw 0;
        const f = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } }); if (!sigue()) return f.getTracks().forEach(t => t.stop());
        flujo = f; v.srcObject = f; await v.play(); if (!sigue()) return; v.onresize();
      } catch (e) { enc.disabled = false; if (!sigue()) return; reposo(); L.camara = '0'; ahora.innerHTML = `<h2>No puedo encender la cámara</h2><p>${e?.name === 'NotAllowedError' ? 'Falta el permiso. Dalo en los ajustes del móvil o del navegador.' : e?.name === 'NotReadableError' ? 'La está usando otra aplicación.' : 'Este dispositivo no la ofrece en directo.'} Mientras, puedes usar <b>Hacer foto</b>.</p>`; return; }
      enc.disabled = false; L.camara = '1'; raiz.classList.add('envivo'); scrollTo(0, 0); $('#caja').classList.remove('oculto'); $('#lf').classList.add('oculto'); $('#lg').classList.add('oculto'); enc.textContent = 'Apagar'; enc.classList.remove('pri'); $('.mandos').after(ahora); ahora.className = 'panel';
      enc.insertAdjacentHTML('beforebegin', '<button class="pri" id="foto">Hacer foto y guardar</button>');
      $('#foto').onclick = async () => { if (!v.videoWidth) return; const c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight; c.getContext('2d').drawImage(v, 0, 0); const mas = modo === 'iguales' && pistas.length ? { igual: { ...pistas[0], n: undefined } } : modo === 'especie' && extra ? { especie: extra } : undefined; reposo(); c.toBlob(b => b ? fotoRapida([b], mas) : aviso('No se pudo hacer la foto'), 'image/jpeg', .92); };
      limpiar(); ahora.innerHTML = modo === 'iguales' ? RODEA : '<p id="fd">Preparando el reconocedor…</p>'; let lentas = 0;
      while (sigue()) {
        if (!v.videoWidth) { await new Promise(r => setTimeout(r, 60)); continue; }
        try {
          const t0 = performance.now(), d = await PASO[modo](a => { const p = $('#fd'); if (p && a.tipo === 'descarga') p.textContent = `Cargando el reconocedor: ${(a.n / 1e6).toFixed(0)}${a.total ? ' de ' + (a.total / 1e6).toFixed(0) : ''} MB`; else if (p) p.textContent = a.tipo === 'preparando' ? 'Preparando el reconocedor… Puede tardar un poco.' : 'Buscando objetos…'; }); if (!d) continue;
          $('#pie').textContent = `${(1000 / (performance.now() - t0)).toLocaleString('es-ES', { maximumFractionDigits: 1 })} imágenes por segundo, ${d.motor}. La foto guardada se mira con más detalle.`;
          // Se ajusta solo a la velocidad del móvil.
          if (modo === 'especie' || modo === 'iguales') continue; if (d.ms > 900) { if (++lentas > 2 && lado > 384) { lado -= 48; lentas = 0; } } else if (d.ms < 200 && lado < 640) lado += 32;
          await new Promise(r => requestAnimationFrame(r));
        } catch (e) { if (!sigue()) return; fallo(e); reposo(); return; }
      }
    };
    enc.onclick = () => { if (flujo) { L.camara = '0'; reposo(); } else encender(); };
    $('#cam').onchange = $('#gal').onchange = e => { const a = [...e.target.files]; e.target.value = ''; fotoRapida(a); };
    const oculta = () => { if (document.hidden && flujo) { if (radar?.cal) aviso('Al salir se ha quitado la distancia marcada.'); apagar(); pausada = true; } else if (!document.hidden && pausada) { pausada = false; $('#foto')?.remove(); encender(); } };
    document.addEventListener('visibilitychange', oculta); alSalir = () => { document.removeEventListener('visibilitychange', oculta); apagar(); };
    for (const b of $$('[data-modo]')) b.onclick = () => cambiar(b.dataset.modo); cambiar(modo); if (L.camara === '1') encender();
  },
  async sitios(_, __, vale) {
    const [ss, rr, ff] = await Promise.all([todos('sitios'), todos('recuentos'), todos('fotos')]);
    if (!vale()) return;
    ss.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }));
    vista.innerHTML = `<div class="cab"><h2>Sitios</h2><button class="pri" id="nuevo">＋ Nuevo sitio</button>${ss.length ? '<button id="xls">Exportar a Excel</button>' : ''}</div>` + (ss.length ? `<div class="rejilla">${ss.map(s => {
      const r = rr.filter(x => x.sitio === s.id).sort((a, b) => b.fecha.localeCompare(a.fecha)), u = r[0], n = u ? suma(totales(u, ff.filter(f => f.recuento === u.id))) : 0;
      return `<button class="tarjeta" data-s="${s.id}"><b>${esc(s.nombre)}</b><br>${u ? `${n} ${n === 1 ? 'objeto' : 'objetos'}<br><span class="suave">Último recuento: ${fecha(u.fecha)}</span>` : '<span class="suave">Sin recuento</span>'}</button>`;
    }).join('')}</div>` : `<div class="panel vacio"><h3>Empieza por un sitio</h3><p>Puede ser un despacho, una estantería o una caja. Después le haces fotos y la aplicación propone el recuento.</p></div>`);
    $('#nuevo').onclick = () => editarSitio(); if ($('#xls')) $('#xls').onclick = () => excel().catch(fallo);
    for (const b of $$('[data-s]')) b.onclick = () => ir('sitio/' + b.dataset.s);
  },
  async sitio(id, _, vale) {
    const s = await uno('sitios', id); if (!s) return ir('sitios');
    const rs = await recuentosDe(id), ts = await Promise.all(rs.map(totalDe)), fichas = (await todos('fichas')).filter(f => f.sitio === id);
    if (!vale()) return;
    vista.innerHTML = `<div class="cab"><button id="volver">‹ Sitios</button><h2>${esc(s.nombre)}</h2><button id="ed">Cambiar</button><button id="del" class="mal">Eliminar</button></div>${s.nota ? `<p>${esc(s.nota)}</p>` : ''}
    <div class="fila" style="margin-bottom:.9rem"><button class="pri" id="contar">＋ Nuevo recuento</button><button id="ficha">＋ Nueva ficha</button>${rs.length > 1 ? '<button id="comp">Comparar los dos últimos</button>' : ''}</div>
    <div class="panel"><h3>Recuentos</h3>${rs.length ? rs.map((r, i) => `<div class="linea"><span>${i ? '○' : '●'}</span><button data-r="${r.id}">${fecha(r.fecha)}${i ? '' : ' · actual'}</button><b>${suma(ts[i])}</b></div>`).join('') : '<p class="suave">Todavía no hay ninguno.</p>'}</div>
    <div class="panel"><h3>Fichas</h3>${fichas.length ? fichas.map(f => `<div class="linea"><span>▤</span><button data-f="${f.id}">${esc([f.nombre, f.marca, f.modelo].filter(Boolean).join(' · '))}</button><b>${f.cantidad}</b></div>`).join('') : '<p class="suave">Sirven para lo que quieras detallar: marca, modelo, serie, precio…</p>'}</div>`;
    $('#volver').onclick = () => ir('sitios'); $('#ed').onclick = () => editarSitio(s);
    $('#del').onclick = async () => { if (await preguntar(`¿Eliminar «${s.nombre}» con sus ${rs.length} recuentos y fotos? Las fichas se conservan sin sitio. No se puede deshacer.`, 'Eliminar')) { for (const r of rs) await quitarRecuento(r.id); for (const f of fichas) await guardar('fichas', { ...f, sitio: '' }); await borrar('sitios', id); ir('sitios'); } };
    $('#contar').onclick = async () => { const r = { id: nuevoId(), sitio: id, fecha: new Date().toISOString(), ajustes: {} }; await guardar('recuentos', r); ir('recuento/' + r.id); };
    const ss = await todos('sitios'); $('#ficha').onclick = () => editarFicha({ sitio: id }, ss);
    if ($('#comp')) $('#comp').onclick = () => ir('comparar/' + id);
    for (const b of $$('[data-r]')) b.onclick = () => ir('recuento/' + b.dataset.r);
    for (const b of $$('[data-f]')) b.onclick = () => editarFicha(fichas.find(f => f.id === b.dataset.f), ss);
  },
  async comparar(id, _, vale) {
    const s = await uno('sitios', id), rs = await recuentosDe(id); if (!s || rs.length < 2) return ir('sitios');
    const ts = await Promise.all(rs.map(totalDe)); if (!vale()) return;
    const op = i => rs.map((r, j) => `<option value="${j}" ${i === j ? 'selected' : ''}>${fecha(r.fecha)}</option>`).join('');
    vista.innerHTML = `<div class="cab"><button id="volver">‹ Volver</button><h2>Comparar ${esc(s.nombre)}</h2></div><div class="panel"><div class="dos"><label class="campo"><span>Antes</span><select id="a">${op(1)}</select></label><label class="campo"><span>Ahora</span><select id="b">${op(0)}</select></label></div><div id="tab"></div></div>`;
    const p = () => { const c = comparar(ts[+$('#a').value], ts[+$('#b').value]); $('#tab').innerHTML = c.length ? `<table><thead><tr><th>Objeto</th><th class="n">Antes</th><th class="n">Ahora</th><th class="n">Diferencia</th></tr></thead><tbody>${c.map(x => `<tr><td>${esc(x.n)}</td><td class="n">${x.antes}</td><td class="n">${x.ahora}</td><td class="n ${x.dif < 0 ? 'falta' : x.dif ? 'sobra' : ''}">${x.dif < 0 ? 'Faltan ' + -x.dif : x.dif ? 'Hay ' + x.dif + ' más' : 'Igual'}</td></tr>`).join('')}</tbody></table>` : '<p>Los dos recuentos están vacíos.</p>'; };
    p(); $('#a').onchange = $('#b').onchange = p; $('#volver').onclick = () => ir('sitio/' + id);
  },
  async recuento(id, _, vale) {
    const r = await uno('recuentos', id); if (!r) return ir('sitios');
    const s = await uno('sitios', r.sitio), fotos = await fotosDe(id), ss = await todos('sitios'); if (!vale()) return;
    let act = fotos.length - 1, sel = -1, modo = false, rodea = false, antes = null, solo = '', ultimo = 'silla';
    const src = new Map(), U = f => src.get(f.id) || (src.set(f.id, url(f.blob)), src.get(f.id));
    const total = () => totales(r, fotos), salvar = () => guardar('fotos', fotos[act]).catch(fallo);
    vista.innerHTML = `<div class="cab"><button id="volver">‹ ${esc(s?.nombre || 'Volver')}</button><h2>Recuento</h2><button id="del" class="mal">Eliminar recuento</button></div><p class="suave">${fecha(r.fecha)} · Se guarda solo</p>
    <div class="fila" style="margin-bottom:.7rem"><label class="boton pri">Hacer foto<input type="file" accept="image/*" capture="environment" id="cam" class="oculto"></label><label class="boton">Elegir fotos<input type="file" accept="image/*" multiple id="gal" class="oculto"></label><button id="mover">Guardar en un sitio</button></div><div id="total" class="fila"></div><div class="recuento"><div id="izq"></div><div id="der"></div></div>${LISTA}`;
    $('#volver').onclick = () => ir('sitio/' + r.sitio);
    $('#del').onclick = async () => { if (await preguntar('¿Eliminar este recuento y sus fotos? No se puede deshacer.', 'Eliminar')) { await quitarRecuento(id); ir('sitio/' + r.sitio); } };
    const entran = async e => {
      const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
      try { for (let i = 0; i < fs.length; i++) {
        const f = await contarFoto(fs[i], id, fs.length > 1 ? `Foto ${i + 1} de ${fs.length}` : 'Contando objetos'); fotos.push(f); act = fotos.length - 1; sel = -1; if (vale()) { izq(); der(); }
      } } catch (x) { fallo(x); } finally { finEspera(); }
    };
    $('#cam').onchange = $('#gal').onchange = entran;
    $('#mover').onclick = () => formulario('Guardar en un sitio', `<label class="campo"><span>Sitio</span><input name="s" list="sitios" maxlength="80" required autocomplete="off" placeholder="Elige uno o escribe uno nuevo"></label><datalist id="sitios">${ss.map(x => `<option value="${esc(x.nombre)}">`).join('')}</datalist>`, async d => {
      const n = d.s.trim(); if (!n) return false; let x = (await todos('sitios')).find(y => sinTildes(y.nombre) === sinTildes(n)); if (!x) { x = { id: nuevoId(), nombre: n, nota: '', creado: new Date().toISOString() }; await guardar('sitios', x); }
      r.sitio = x.id; await guardar('recuentos', r); aviso(`Guardado en «${x.nombre}»`); setTimeout(pintar, 0);
    });
    const dibujar = () => {
      const c = $('#cv'), im = $('#im'), f = fotos[act]; if (!c || !im?.naturalWidth) return;
      marcos(c, im.clientWidth, im.clientHeight, f.cajas.map((b, i) => [b, i === sel]).filter(([b, el]) => cuenta(b, f) && (!solo || b.n === solo || el)));
    };
    const izq = () => {
      const f = fotos[act], z = $('#izq'); if (!f) { z.innerHTML = '<div class="panel vacio"><h3>Haz la primera foto</h3><p>Mejor de frente, con luz y sin objetos tapados. Si haces varias, procura que no se vea lo mismo dos veces: se contaría doble.</p></div>'; return; }
      z.innerHTML = `<div class="tira">${fotos.map((x, i) => `<button data-i="${i}" class="${i === act ? 'on' : ''}" aria-label="Foto ${i + 1}"><img src="${U(x)}" alt=""></button>`).join('')}</div><div class="lienzo"><img id="im" src="${U(f)}" alt="Foto con los objetos encontrados"><canvas id="cv"></canvas></div><div id="sel" class="panel" style="margin-top:.7rem"></div>
      <div class="panel"><label class="campo"><span>¿Cuánto quieres que proponga?</span><input type="range" id="um" min="0.12" max="0.7" step="0.01" value="${(0.82 - f.umbral).toFixed(2)}"></label><div class="fila" style="justify-content:space-between"><small>Solo lo seguro</small><small>Todo lo posible</small></div>
      ${f.cajas.some(b => b.auto && cuenta(b, f)) ? `<p>He añadido ${f.cajas.filter(b => b.auto && cuenta(b, f)).length} por parecido (los puntos numerados). <button id="sinauto">Quitarlos</button></p>` : ''}${completable(f) ? `<p>¿Faltan ${esc(completable(f))} por marcar? <button id="comp">Buscar los que faltan</button></p>` : ''}<div class="fila" style="margin-top:.6rem"><button id="fondo">Buscar más a fondo</button><button id="qf" class="mal">Quitar esta foto</button></div><p class="suave">Reconocida en ${(f.ms / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} s con ${esc(f.motor)}.</p></div>`;
      for (const b of $$('[data-i]', z)) b.onclick = () => { act = +b.dataset.i; sel = -1; izq(); };
      $('#im').onload = dibujar; if ($('#im').complete) dibujar(); new ResizeObserver(dibujar).observe($('#im')); panelSel();
      $('#um').oninput = e => { f.umbral = +(0.82 - e.target.value).toFixed(2); if (sel >= 0 && !cuenta(f.cajas[sel], f)) { sel = -1; panelSel(); } dibujar(); der(); }; $('#um').onchange = salvar;
      $('#qf').onclick = async () => { if (await preguntar('¿Quitar esta foto y lo que se contó en ella?', 'Quitar')) { await borrar('fotos', f.id); fotos.splice(act, 1); act = Math.min(act, fotos.length - 1); sel = -1; izq(); der(); } };
      if ($('#comp')) $('#comp').onclick = async () => { try { esperaFoto('Buscando los que faltan'); const k = await completar(f, avance); await salvar(); aviso(k ? `He añadido ${k}. Repásalos: van con un punto numerado` : 'No encuentro más'); } catch (x) { fallo(x); } finally { finEspera(); izq(); der(); } };
      if ($('#sinauto')) $('#sinauto').onclick = () => { f.cajas = f.cajas.filter(b => !b.auto); salvar(); izq(); der(); };
      $('#fondo').onclick = async () => {
        try { esperaFoto('Buscando más a fondo'); const d = await detectar(f.blob, true, avance), fijas = f.cajas.filter(b => b.fija || b.fuera || (b.igual && !b.auto)), choca = b => fijas.some(o => { const w = Math.min(o.x2, b.x2) - Math.max(o.x1, b.x1), h = Math.min(o.y2, b.y2) - Math.max(o.y1, b.y1); return w > 0 && h > 0 && w * h / Math.min((o.x2 - o.x1) * (o.y2 - o.y1), (b.x2 - b.x1) * (b.y2 - b.y1)) > .6 && w * h / Math.max((o.x2 - o.x1) * (o.y2 - o.y1), (b.x2 - b.x1) * (b.y2 - b.y1)) > .4; });
          f.cajas = [...fijas, ...conNombre(d.cajas).filter(b => !choca(b))]; f.ms = d.ms; f.motor = d.motor; sel = -1; await salvar(); izq(); der(); } catch (x) { fallo(x); } finally { finEspera(); }
      };
      const cv = $('#cv'); let ini = null, trazo = null; cv.classList.toggle('rodear', rodea);
      const en = e => { const q = cv.getBoundingClientRect(); return [Math.min(1, Math.max(0, (e.clientX - q.left) / q.width)), Math.min(1, Math.max(0, (e.clientY - q.top) / q.height))]; };
      cv.onpointerdown = e => { if (rodea) { ini = en(e); cv.setPointerCapture(e.pointerId); } };
      cv.onpointermove = e => { if (!ini) return; const [x, y] = en(e); trazo = { x1: Math.min(x, ini[0]), x2: Math.max(x, ini[0]), y1: Math.min(y, ini[1]), y2: Math.max(y, ini[1]), n: 'este' }; const im = $('#im'); marcos(cv, im.clientWidth, im.clientHeight, [[trazo, true]]); };
      cv.onpointercancel = () => { ini = trazo = null; dibujar(); };
      cv.onpointerup = () => { if (!ini) return; const t = trazo; ini = trazo = null; if (t && (t.x2 - t.x1) * cv.clientWidth > 6 && (t.y2 - t.y1) * cv.clientHeight > 6) buscaIguales(t); else { aviso('Arrastra el dedo para rodear uno entero'); dibujar(); } };
      cv.onclick = e => {
        if (rodea) return;
        const q = $('#cv').getBoundingClientRect(), x = (e.clientX - q.left) / q.width, y = (e.clientY - q.top) / q.height;
        if (modo) { const l = .035, a = q.width / q.height; f.cajas.push({ n: ultimo, p: 1, fija: true, punto: true, x1: Math.max(0, x - l), x2: Math.min(1, x + l), y1: Math.max(0, y - l * a), y2: Math.min(1, y + l * a) }); sel = f.cajas.length - 1; salvar(); der(); }
        else { const d = f.cajas.map((b, i) => [i, b]).filter(([, b]) => cuenta(b, f) && (!solo || b.n === solo) && x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2).sort(([, a], [, b]) => (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1)), k = d.findIndex(([i]) => i === sel); sel = d.length ? d[(k + 1) % d.length][0] : -1; }
        panelSel(); dibujar();
      };
    };
    const buscaIguales = async c => {
      const f = fotos[act], nombre = c.n && c.n !== 'este' ? c.n : $('#nig')?.value.trim() || nombreEn(f, c) || 'objeto'; rodea = false;
      try { esperaFoto('Contando los iguales'); const d = await contarIguales(f.blob, c, avance); antes = { id: f.id, cajas: f.cajas }; const k = ponerIguales(f, nombre, d.cajas); sel = -1; solo = ''; await salvar(); aviso(k ? `He encontrado ${k} ${plural(nombre, k)}` : 'No encuentro otros iguales'); }
      catch (x) { fallo(x); } finally { finEspera(); izq(); der(); }
    };
    const miraEspecie = async b => {
      try {
        esperaFoto('Mirando qué especie es'); const f = fotos[act], [d, E] = await Promise.all([queEspecie(f.blob, b, avance), especies()]); finEspera(); const r = interpretar(d.especies, E);
        abrir(`<h3>${r.nivel === 'especie' ? 'Parece: ' : ''}${esc(r.titulo)}</h3>${r.sci ? `<p><i>${esc(r.sci)}</i>${r.tipo ? ' · ' + esc(r.tipo) : ''}</p>` : ''}<p>Seguridad: <b>${Math.round(r.seguridad * 100)} %</b></p>${r.otras.length ? `<p>${r.nivel === 'especie' ? 'También podría ser:' : 'Se parece a:'}</p><div class="fila">${r.otras.map((e, i) => `<button data-o="${i}">${esc(e.es || e.sci)} (${Math.round(e.p * 100)} %)</button>`).join('')}</div>` : ''}
        <p class="suave">Conoce 10.000 especies, pero no todas: puede confundirse con una parecida.${r.comer ? ' <b>No lo uses para decidir si algo se puede comer.</b>' : ''}</p><div class="fila">${r.nivel === 'duda' ? '' : '<button class="pri" id="pon">Ponerle este nombre</button>'}<button data-cerrar>Cerrar</button></div>`);
        const pon = n => { b.n = n; b.fija = true; dlg.close(); salvar(); izq(); der(); }; if ($('#pon')) $('#pon').onclick = () => pon(r.titulo); for (const q of $$('[data-o]', dlg)) q.onclick = () => { const e = r.otras[+q.dataset.o]; pon(e.es || e.sci); };
      } catch (x) { finEspera(); fallo(x); }
    };
    const panelSel = () => {
      const f = fotos[act], b = f?.cajas[sel], z = $('#sel'); if (!z) return;
      if (rodea) {
        z.innerHTML = `<p><b>Rodea con el dedo uno entero</b> y buscaré todos los iguales.</p><label class="campo"><span>¿Qué es? (opcional)</span><input id="nig" list="nombres" maxlength="80" placeholder="tornillo, manzana, camiseta…"></label><button id="noig">Cancelar</button>`;
        $('#noig').onclick = () => { rodea = false; izq(); }; return;
      }
      z.innerHTML = b && !modo ? `<label class="campo"><span>Este objeto es</span><input id="nom" list="nombres" value="${esc(b.n)}" maxlength="80"></label><div class="fila"><button class="pri" id="ok">Cambiar nombre</button><button id="todas">Cambiar todos los «${esc(b.n)}»</button><button id="ig">Contar los iguales</button>${vivo(b.n) || !POR.has(b.n) ? '<button id="esp">¿Qué especie es?</button>' : ''}<button id="fx">Crear ficha</button><button class="mal" id="no">No contar</button></div>`
        : modo ? `<label class="campo"><span>Toca la foto en cada objeto que falte. Se añade como</span><input id="nom" list="nombres" value="${esc(ultimo)}" maxlength="80"></label><button class="pri" id="fin">Terminar de añadir</button>` : `<div class="fila"><button id="rod" class="pri">Contar iguales</button><button id="an">＋ Añadir los que faltan</button>${antes?.id === f?.id ? '<button id="desh">Deshacer</button>' : ''}<span class="suave">O toca un recuadro para corregirlo.</span></div>`;
      if (modo) { $('#nom').oninput = e => { ultimo = e.target.value.trim() || 'objeto'; }; $('#fin').onclick = () => { modo = false; sel = -1; panelSel(); dibujar(); }; return; }
      if (!b) { $('#rod').onclick = () => { rodea = true; sel = -1; izq(); }; if ($('#desh')) $('#desh').onclick = () => { f.cajas = antes.cajas; antes = null; salvar(); izq(); der(); }; $('#an').onclick = () => { modo = true; sel = -1; if (solo) ultimo = solo; panelSel(); dibujar(); }; return; }
      const cambia = todas => { const n = $('#nom').value.trim(); if (!n) return; const v = b.n; for (const c of f.cajas) if (c === b || (todas && c.n === v && cuenta(c, f))) { c.n = n; c.fija = true; } solo = ''; salvar(); izq(); der(); };
      $('#ok').onclick = () => cambia(false); $('#todas').onclick = () => cambia(true);
      $('#ig').onclick = () => buscaIguales(b); if ($('#esp')) $('#esp').onclick = () => miraEspecie(b);
      $('#no').onclick = () => { b.fuera = true; sel = -1; salvar(); panelSel(); dibujar(); der(); };
      $('#fx').onclick = async () => { const im = await createImageBitmap(f.blob), m = .02, x = Math.max(0, b.x1 - m) * im.width, y = Math.max(0, b.y1 - m) * im.height, w = Math.min(1, b.x2 + m) * im.width - x, h = Math.min(1, b.y2 + m) * im.height - y, c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, x, y, w, h, 0, 0, w, h); im.close(); c.toBlob(blob => editarFicha({ nombre: b.n, sitio: r.sitio, blob }, ss), 'image/jpeg', .9); };
    };
    const der = () => {
      const t = total(); $('#total').innerHTML = familias(t) + frase(t); const e = Object.entries(t), aj = Object.values(r.ajustes).some(Boolean); if (solo && !t[solo]) solo = '';
      $('#der').innerHTML = `<div class="panel"><div class="cab" style="margin:0"><h3 style="flex:1">Total: ${suma(t)}</h3>${solo ? '<button id="ver">Ver todos</button>' : ''}</div>${e.map(([n, k]) => `<div class="linea"><span class="punto" style="background:${color(n)}"></span><button data-n="${esc(n)}" class="${solo === n ? 'on' : ''}" title="Ver solo estos en la foto">${esc(plural(n, k))}</button><span class="contador"><button class="ico" data-m="${esc(n)}" aria-label="Quitar uno: ${esc(n)}">−</button><b>${k}</b><button class="ico" data-p="${esc(n)}" aria-label="Sumar uno: ${esc(n)}">+</button></span></div>`).join('') || '<p class="suave">Aún no hay nada contado.</p>'}
      ${aj ? `<p class="suave">Incluye ajustes a mano: ${Object.entries(r.ajustes).filter(([, v]) => v).map(([n, v]) => `${esc(n)} ${v > 0 ? '+' : '−'}${Math.abs(v)}`).join(', ')}. <button id="sinaj">Quitar ajustes</button></p>` : ''}<form id="otro" class="fila" style="margin-top:.7rem"><input name="n" list="nombres" maxlength="80" placeholder="Otro objeto" aria-label="Otro objeto" style="flex:1 1 9rem;width:auto"><button>Añadir a la lista</button></form></div>`;
      const mueve = (n, v) => { r.ajustes[n] = (r.ajustes[n] || 0) + v; if (!r.ajustes[n]) delete r.ajustes[n]; guardar('recuentos', r).catch(fallo); der(); };
      for (const b of $$('[data-m]')) b.onclick = () => mueve(b.dataset.m, -1); for (const b of $$('[data-p]')) b.onclick = () => mueve(b.dataset.p, 1);
      for (const b of $$('[data-n]')) b.onclick = () => { solo = solo === b.dataset.n ? '' : b.dataset.n; sel = -1; panelSel(); dibujar(); der(); };
      if ($('#ver')) $('#ver').onclick = () => { solo = ''; dibujar(); der(); }; if ($('#sinaj')) $('#sinaj').onclick = () => { r.ajustes = {}; guardar('recuentos', r).catch(fallo); der(); };
      $('#otro').onsubmit = ev => { ev.preventDefault(); const n = ev.target.n.value.trim(); if (n) mueve(n, 1); };
    };
    izq(); der();
  },
  async fichas(_, __, vale) {
    const [ff, ss] = await Promise.all([todos('fichas'), todos('sitios')]); if (!vale()) return;
    const S = new Map(ss.map(s => [s.id, s.nombre])), v = ff.reduce((a, f) => a + (f.precio || 0) * f.cantidad, 0); ff.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es'));
    vista.innerHTML = `<div class="cab"><h2>Fichas</h2><button class="pri" id="nueva">＋ Nueva ficha</button></div>${v ? `<p>Valor anotado: <b>${v.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })}</b></p>` : ''}` + (ff.length ? `<div class="rejilla">${ff.map(f => `<button class="tarjeta" data-f="${f.id}">${f.blob ? `<img src="${url(f.blob)}" alt="" style="width:100%;height:9rem;object-fit:contain">` : ''}<b>${esc(f.nombre)}</b> × ${f.cantidad}<br>${esc([f.marca, f.modelo].filter(Boolean).join(' '))}<br><span class="suave">${esc(S.get(f.sitio) || 'Sin sitio')} · ${esc(f.estado)}</span></button>`).join('')}</div>` : '<div class="panel vacio"><h3>Sin fichas</h3><p>Crea una para lo que quieras detallar, o tócalo en una foto y elige «Crear ficha».</p></div>');
    $('#nueva').onclick = () => editarFicha({}, ss); for (const b of $$('[data-f]')) b.onclick = () => editarFicha(ff.find(f => f.id === b.dataset.f), ss);
  },
  async buscar(_, __, vale) {
    const [ss, rr, fo, ff] = await Promise.all(['sitios', 'recuentos', 'fotos', 'fichas'].map(todos)); if (!vale()) return;
    const filas = [];
    for (const s of ss) { filas.push({ t: s.nombre, d: s.nota || 'Sitio', ir: 'sitio/' + s.id }); const u = rr.filter(r => r.sitio === s.id).sort((a, b) => b.fecha.localeCompare(a.fecha))[0]; if (u) for (const [n, k] of Object.entries(totales(u, fo.filter(f => f.recuento === u.id)))) filas.push({ t: `${n} × ${k}`, d: s.nombre, ir: 'recuento/' + u.id }); }
    for (const f of ff) filas.push({ t: [f.nombre, f.marca, f.modelo].filter(Boolean).join(' '), d: 'Ficha · ' + [ss.find(s => s.id === f.sitio)?.nombre, f.serie, f.codigo, f.nota].filter(Boolean).join(' · '), ficha: f });
    vista.innerHTML = '<div class="cab"><h2>Buscar</h2></div><div class="fila"><input id="q" type="text" inputmode="search" placeholder="Objeto, sitio, marca, serie, código…" aria-label="Buscar en todo" style="flex:1;width:auto"><button id="x" aria-label="Borrar la búsqueda" class="ico">✕</button><button id="cod">Leer código</button></div><div id="res" class="panel" style="margin-top:.9rem"></div>';
    const marca = (t, q) => { const T = sinTildes(t), i = T.length === t.length ? T.indexOf(q) : -1; return i < 0 ? esc(t) : esc(t.slice(0, i)) + '<mark>' + esc(t.slice(i, i + q.length)) + '</mark>' + esc(t.slice(i + q.length)); };
    const p = () => { const q = sinTildes($('#q').value.trim()), h = q ? filas.filter(f => q.split(/\s+/).every(w => sinTildes(f.t + ' ' + f.d).includes(w))) : []; $('#res').innerHTML = !q ? '<p class="suave">Busca en sitios, en el último recuento de cada uno y en las fichas.</p>' : h.length ? h.slice(0, 200).map((f, i) => `<div class="linea"><span>›</span><button data-h="${i}"><span>${marca(f.t, q)}<br><small>${marca(f.d, q)}</small></span></button><span></span></div>`).join('') : '<p>No hay resultados.</p>'; for (const b of $$('[data-h]')) b.onclick = () => { const f = h[+b.dataset.h]; f.ficha ? editarFicha(f.ficha, ss) : ir(f.ir); }; };
    p(); $('#q').oninput = p; $('#x').onclick = () => { $('#q').value = ''; p(); $('#q').focus(); }; $('#cod').onclick = () => leerCodigo(c => { if (c) { $('#q').value = c; p(); } }); $('#q').focus();
  },
  async ajustes(_, __, vale) {
    const uso = await navigator.storage?.estimate?.().catch(() => null), local = ['127.0.0.1', 'localhost'].includes(location.hostname), nc = (await todos('fotos')).filter(corregida).length; if (!vale()) return;
    vista.innerHTML = `<div class="cab"><h2>Ajustes</h2></div><div class="rejilla" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))"><div class="panel"><h3>Reconocimiento</h3><label class="campo"><span>Modelo</span><select id="mod"><option value="m">Preciso (43 MB)</option><option value="s">Rápido (20 MB), para móviles modestos</option></select></label><label class="fila"><input type="checkbox" id="comp" style="width:1.4rem;height:1.4rem"> ${PROPIO ? 'No usar el motor de Android (más lento, solo si algo falla)' : 'Modo compatible (más lento, si algo falla)'}</label></div>
    <div class="panel"><h3>Qué quieres contar</h3><p>Reconoce ${CLASES.length} tipos de objeto. Quita los grupos que no te interesen.</p>${GRUPOS.map(g => `<label class="fila"><input type="checkbox" data-g="${esc(g)}" style="width:1.4rem;height:1.4rem"> ${esc(g)} <span class="suave">(${CLASES.filter(c => c.grupo === g).length})</span></label>`).join('')}<div class="fila" style="margin-top:.7rem"><button id="gt">Contar todo</button><button id="lista">Ver la lista de objetos</button></div></div>
    <div class="panel"><h3>Tus datos</h3><p>Están solo en ${window.Android ? 'esta aplicación' : 'este navegador'}${uso?.usage ? `, y ocupan ${(uso.usage / 1e6).toFixed(0)} MB con el reconocedor` : ''}. Si ${window.Android ? 'desinstalas la aplicación o borras sus datos' : 'borras los datos del navegador'}, se pierden: guarda copias.</p><div class="fila"><button class="pri" id="copia">Guardar copia</button><label class="boton">Recuperar copia<input type="file" id="rec" accept=".json,application/json" class="oculto"></label><button id="xls">Exportar a Excel</button></div></div>
    <div class="panel"><h3>Enseñarle tus objetos</h3><p>Cada foto que corriges sirve para que aprenda. Exporta tus fotos corregidas, cópialas al ordenador y se puede volver a entrenar con ellas.</p><button id="corr">Exportar fotos corregidas${nc ? ` (${nc})` : ''}</button><p class="suave">El archivo lleva las fotos completas. No se envía a ningún sitio: tú decides dónde guardarlo.</p></div>
    <div class="panel"><h3>Acerca de</h3><p>Inventario con Foto 1.6.0<br>Aplicación creada por Jose Ferreirós Ferro.</p><p>Software libre con licencia AGPL-3.0. Usa YOLOE de Ultralytics y Birder. <a href="https://github.com/Hocombe/inventario-foto" target="_blank" rel="noopener">Código fuente</a> · <a href="LICENCIAS.txt" target="_blank" rel="noopener">Ver licencias</a></p>${local ? '<button id="fin" class="mal">Cerrar la aplicación</button>' : ''}</div></div>`;
    $('#mod').value = L.modelo || 'm'; $('#mod').onchange = e => { L.modelo = e.target.value; aviso('Se usará en la próxima foto'); }; { const k = PROPIO ? 'sinmotor' : 'compatible'; $('#comp').checked = L[k] === '1'; $('#comp').onchange = e => { L[k] = e.target.checked ? '1' : '0'; }; }
    const gs = $$('[data-g]'); for (const c of gs) { c.checked = !sinGrupos().has(c.dataset.g); c.onchange = () => { L.sinGrupos = JSON.stringify(gs.filter(x => !x.checked).map(x => x.dataset.g)); aviso('Se aplicará a partir de ahora'); }; }
    $('#gt').onclick = () => { for (const c of gs) c.checked = true; L.sinGrupos = '[]'; aviso('Se contará todo'); }; $('#lista').onclick = verLista; $('#corr').onclick = () => exportarCorregidas().catch(fallo);
    $('#copia').onclick = async () => { try { await bajar(await copia(), `inventario-copia-${new Date().toISOString().slice(0, 10)}.json`); } catch (e) { fallo(e); } }; $('#xls').onclick = () => excel().catch(fallo);
    $('#rec').onchange = async e => { const f = e.target.files[0]; e.target.value = ''; if (f && await preguntar('¿Recuperar esta copia? Añade lo que falte y sustituye lo que coincida; no borra nada más.', 'Recuperar')) try { const [a, b, , d] = await restaurar(await f.text()); aviso(`Recuperados ${a} sitios, ${b} recuentos y ${d} fichas`); pintar(); } catch (x) { fallo(x); } };
    if (local) $('#fin').onclick = async () => { if (await preguntar('¿Cerrar la aplicación?', 'Cerrar')) { await fetch('api/cierre', { method: 'POST', headers: { 'X-Inventario': '1' } }).catch(() => {}); document.body.innerHTML = '<main class="vacio"><h2>La aplicación está cerrada</h2><p>Ya puedes cerrar esta pestaña.</p></main>'; } };
  },
  async ayuda(_, __, vale) { const t = await (await fetch('ayuda.html')).text(); if (vale()) vista.innerHTML = t; },
};

async function bajar(blob, nombre) {
  const A = window.Android; // Puente del .apk: el visor de Android no sabe descargar por sí solo.
  if (A) {
    const b = new Uint8Array(await blob.arrayBuffer()), n = 393216; let bien = A.empezar();
    for (let i = 0; bien && i < b.length; i += n) { let s = ''; for (let k = i; k < Math.min(i + n, b.length); k += 8192) s += String.fromCharCode(...b.subarray(k, Math.min(k + 8192, i + n))); bien = A.trozo(btoa(s)); }
    if (!bien || !A.acabar(nombre, blob.type || 'application/json')) throw Error('No se pudo guardar el archivo');
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
export async function libro() {
  const [ss, rr, fo, ff] = await Promise.all(['sitios', 'recuentos', 'fotos', 'fichas'].map(todos)), S = new Map(ss.map(s => [s.id, s.nombre])), w = new ExcelJS.Workbook(); w.creator = 'Inventario con Foto';
  const hoja = (n, cols, filas) => { const h = w.addWorksheet(n, { views: [{ state: 'frozen', ySplit: 1 }] }); h.columns = cols.map(([header, width]) => ({ header, width })); h.addRows(filas); h.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }; h.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0B5D66' } }; h.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, filas.length + 1), column: cols.length } }; return h; };
  const inv = [], cam = [], gen = {};
  for (const s of ss.sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))) {
    const r = rr.filter(x => x.sitio === s.id).sort((a, b) => b.fecha.localeCompare(a.fecha)), t = r.slice(0, 2).map(x => totales(x, fo.filter(f => f.recuento === x.id)));
    if (t[0]) for (const [n, k] of Object.entries(t[0])) { inv.push([s.nombre, n, POR.get(n)?.grupo || 'Otros', k, new Date(r[0].fecha)]); gen[n] = (gen[n] || 0) + k; }
    if (t[1]) for (const c of comparar(t[1], t[0])) if (c.dif) cam.push([s.nombre, c.n, c.antes, c.ahora, c.dif]);
  }
  hoja('Inventario', [['Sitio', 28], ['Objeto', 28], ['Grupo', 26], ['Cantidad', 12], ['Fecha del recuento', 20]], inv).getColumn(5).numFmt = 'dd/mm/yyyy hh:mm';
  hoja('Totales', [['Objeto', 28], ['Grupo', 26], ['Cantidad', 12]], Object.entries(gen).sort((a, b) => b[1] - a[1]).map(([n, k]) => [n, POR.get(n)?.grupo || 'Otros', k]));
  const h = hoja('Fichas', [['Sitio', 26], ['Objeto', 24], ['Marca', 18], ['Modelo', 22], ['N.º de serie', 22], ['Código', 20], ['Unidades', 11], ['Precio (€)', 13], ['Valor (€)', 13], ['Estado', 14], ['Nota', 40]], ff.map(f => [S.get(f.sitio) || '', f.nombre, f.marca, f.modelo, f.serie, f.codigo, f.cantidad, f.precio, f.precio == null ? null : f.precio * f.cantidad, f.estado, f.nota]));
  h.getColumn(8).numFmt = h.getColumn(9).numFmt = '#,##0.00'; hoja('Cambios', [['Sitio', 28], ['Objeto', 28], ['Antes', 10], ['Ahora', 10], ['Diferencia', 13]], cam);
  return w.xlsx.writeBuffer();
}
const corregida = f => f.cajas.some(b => b.fija || b.fuera || (b.igual && !b.auto));
/** Fotos con lo que la persona ha corregido, para volver a entrenar el reconocedor en el ordenador. */
async function exportarCorregidas() {
  const ff = (await todos('fotos')).filter(corregida); if (!ff.length) throw Error('Todavía no hay fotos corregidas. Corrige algún recuento y vuelve.');
  if (!await preguntar(`Se guardará un archivo con ${ff.length} ${ff.length === 1 ? 'foto corregida' : 'fotos corregidas'} y sus nombres. Ten en cuenta que incluye las fotos completas.`, 'Exportar')) return;
  const red = v => Math.round(v * 1e5) / 1e5, dat = { app: 'inventario-foto', tipo: 'correcciones', version: 1, fecha: new Date().toISOString(), fotos: ff.map(f => ({ archivo: `fotos/${f.id}.jpg`, umbral: f.umbral, cajas: f.cajas.filter(b => b.fuera || cuenta(b, f)).map(b => ({ nombre: b.n, caja: [b.x1, b.y1, b.x2, b.y2].map(red), seguridad: red(b.p), corregida: !!b.fija, descartada: !!b.fuera, punto: !!b.punto, igual: !!b.igual, sola: !!b.auto })) })) };
  await bajar(await zip([['correcciones.json', JSON.stringify(dat)], ...ff.map(f => [`fotos/${f.id}.jpg`, f.blob])]), `inventario-corregidas-${new Date().toISOString().slice(0, 10)}.zip`); aviso('Fotos exportadas');
}
async function excel() { await bajar(new Blob([await libro()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `inventario-${new Date().toISOString().slice(0, 10)}.xlsx`); aviso('Excel creado'); }

const raiz = document.documentElement;
const escala = d => { const v = Math.min(1.6, Math.max(.85, +(L.escala || 1) + d)); L.escala = v.toFixed(2); raiz.style.setProperty('--escala', v); };
$('#menos').onclick = () => escala(-.1); $('#mas').onclick = () => escala(.1);
$('#tema').onclick = () => { raiz.dataset.tema = L.tema = raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro'; };
$('#plegar').onclick = () => { L.plegado = raiz.classList.toggle('plegado') ? '1' : '0'; };
if ('serviceWorker' in navigator && !window.Android) navigator.serviceWorker.register('sw.js').catch(e => console.warn(e));
pintar();
