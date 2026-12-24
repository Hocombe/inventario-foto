import { todos, uno, guardar, borrar, nuevoId, cuenta, totales, comparar, sinTildes, copia, restaurar } from './datos.js';
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const vista = $('#vista'), dlg = $('#dlg'), L = localStorage;
const fecha = f => new Date(f).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' });
const CLASES = await (await fetch('modelo/clases.json')).json();
const POR = new Map(CLASES.flatMap(c => [[c.uno, c]]));
const plural = (n, k) => k === 1 ? n : POR.get(n)?.varios || n;
const color = n => { let h = 7; for (const c of n) h = (h * 31 + c.codePointAt(0)) % 360; return `hsl(${h} 90% 70%)`; };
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
let obrero, espera = new Map(), progreso = () => {};
function detectar(blob, fondo, alAvanzar) {
  if (!obrero) {
    obrero = new Worker('detector.js', { type: 'module' });
    obrero.onmessage = ({ data: d }) => {
      if (d.tipo === 'listo' || d.tipo === 'error') { const p = espera.get(d.id); espera.delete(d.id); d.tipo === 'listo' ? p?.si(d) : p?.no(new Error(d.mensaje)); } else progreso(d);
    };
    obrero.onerror = () => { for (const p of espera.values()) p.no(new Error('El reconocimiento se ha detenido. Prueba el modelo rápido en Ajustes.')); espera.clear(); obrero.terminate(); obrero = null; };
  }
  progreso = alAvanzar;
  const id = nuevoId();
  return new Promise((si, no) => { espera.set(id, { si, no }); obrero.postMessage({ id, blob, fondo, modelo: L.modelo || 'm', compatible: L.compatible === '1', numClases: CLASES.length }); });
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
const SECCIONES = [['sitios', '▦', 'Sitios'], ['fichas', '▤', 'Fichas'], ['buscar', '⌕', 'Buscar'], ['ajustes', '⚙', 'Ajustes'], ['ayuda', '?', 'Ayuda']];
$('#menu').innerHTML = SECCIONES.map(([r, i, t]) => `<button data-ir="${r}" title="${t}"><span aria-hidden="true">${i}</span><span>${t}</span></button>`).join('');
for (const b of $$('[data-ir]')) b.onclick = () => ir(b.dataset.ir);
const ir = r => { if (location.hash === '#' + r) pintar(); else location.hash = r; };
let urls = [], turno = 0;
const url = b => { if (!b) return ''; const u = URL.createObjectURL(b); urls.push(u); return u; };
async function pintar() {
  const mio = ++turno, [r, id, x] = (location.hash.slice(1) || 'sitios').split('/');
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

// ---------- vistas ----------
const VISTAS = {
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
    let act = fotos.length - 1, sel = -1, modo = false, solo = '', ultimo = 'silla';
    const src = new Map(), U = f => src.get(f.id) || (src.set(f.id, url(f.blob)), src.get(f.id));
    const total = () => totales(r, fotos), salvar = () => guardar('fotos', fotos[act]).catch(fallo);
    vista.innerHTML = `<div class="cab"><button id="volver">‹ ${esc(s?.nombre || 'Volver')}</button><h2>Recuento</h2><button id="del" class="mal">Eliminar recuento</button></div><p class="suave">${fecha(r.fecha)} · Se guarda solo</p>
    <div class="fila" style="margin-bottom:.7rem"><label class="boton pri">Hacer foto<input type="file" accept="image/*" capture="environment" id="cam" class="oculto"></label><label class="boton">Elegir fotos<input type="file" accept="image/*" multiple id="gal" class="oculto"></label></div><div class="recuento"><div id="izq"></div><div id="der"></div></div>${LISTA}`;
    $('#volver').onclick = () => ir('sitio/' + r.sitio);
    $('#del').onclick = async () => { if (await preguntar('¿Eliminar este recuento y sus fotos? No se puede deshacer.', 'Eliminar')) { await quitarRecuento(id); ir('sitio/' + r.sitio); } };
    const entran = async e => {
      const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
      try { for (let i = 0; i < fs.length; i++) {
        esperaFoto(fs.length > 1 ? `Foto ${i + 1} de ${fs.length}` : 'Contando objetos'); const blob = await reducir(fs[i]), d = await detectar(blob, false, avance);
        const f = { id: nuevoId(), recuento: id, fecha: new Date().toISOString(), umbral: 0.3, motor: d.motor, ms: d.ms, blob, cajas: d.cajas.map(({ c, ...b }) => ({ ...b, n: CLASES[c].uno })) };
        await guardar('fotos', f); fotos.push(f); act = fotos.length - 1; sel = -1; if (vale()) { izq(); der(); }
      } } catch (x) { fallo(x); } finally { finEspera(); }
    };
    $('#cam').onchange = $('#gal').onchange = entran;
    const dibujar = () => {
      const c = $('#cv'), im = $('#im'), f = fotos[act]; if (!c || !im.naturalWidth) return;
      const e = devicePixelRatio || 1; c.width = im.clientWidth * e; c.height = im.clientHeight * e; const g = c.getContext('2d'), em = parseFloat(getComputedStyle(document.documentElement).fontSize) * e;
      g.font = `700 ${em * .85}px system-ui,sans-serif`; g.textBaseline = 'middle';
      f.cajas.forEach((b, i) => {
        if (!cuenta(b, f) || (solo && b.n !== solo && i !== sel)) return;
        const x = b.x1 * c.width, y = b.y1 * c.height, w = (b.x2 - b.x1) * c.width, h = (b.y2 - b.y1) * c.height, col = color(b.n);
        g.lineWidth = (i === sel ? 5 : 2.5) * e; g.strokeStyle = '#000'; g.strokeRect(x - e, y - e, w + 2 * e, h + 2 * e); g.strokeStyle = i === sel ? '#fff' : col; g.strokeRect(x, y, w, h);
        const t = b.n, tw = g.measureText(t).width + em * .5; if (i === sel || w > tw * .7) { const ty = Math.max(0, y); g.fillStyle = col; g.fillRect(x, ty, tw, em * 1.2); g.fillStyle = '#000'; g.fillText(t, x + em * .25, ty + em * .62); }
      });
    };
    const izq = () => {
      const f = fotos[act], z = $('#izq'); if (!f) { z.innerHTML = '<div class="panel vacio"><h3>Haz la primera foto</h3><p>Mejor de frente, con luz y sin objetos tapados. Si haces varias, procura que no se vea lo mismo dos veces: se contaría doble.</p></div>'; return; }
      z.innerHTML = `<div class="tira">${fotos.map((x, i) => `<button data-i="${i}" class="${i === act ? 'on' : ''}" aria-label="Foto ${i + 1}"><img src="${U(x)}" alt=""></button>`).join('')}</div><div class="lienzo"><img id="im" src="${U(f)}" alt="Foto con los objetos encontrados"><canvas id="cv"></canvas></div><div id="sel" class="panel" style="margin-top:.7rem"></div>
      <div class="panel"><label class="campo"><span>¿Cuánto quieres que proponga?</span><input type="range" id="um" min="0.12" max="0.7" step="0.01" value="${(0.82 - f.umbral).toFixed(2)}"></label><div class="fila" style="justify-content:space-between"><small>Solo lo seguro</small><small>Todo lo posible</small></div>
      <div class="fila" style="margin-top:.6rem"><button id="fondo">Buscar más a fondo</button><button id="qf" class="mal">Quitar esta foto</button></div><p class="suave">Reconocida en ${(f.ms / 1000).toLocaleString('es-ES', { maximumFractionDigits: 1 })} s con ${esc(f.motor)}.</p></div>`;
      for (const b of $$('[data-i]', z)) b.onclick = () => { act = +b.dataset.i; sel = -1; izq(); };
      $('#im').onload = dibujar; if ($('#im').complete) dibujar(); new ResizeObserver(dibujar).observe($('#im')); panelSel();
      $('#um').oninput = e => { f.umbral = +(0.82 - e.target.value).toFixed(2); if (sel >= 0 && !cuenta(f.cajas[sel], f)) { sel = -1; panelSel(); } dibujar(); der(); }; $('#um').onchange = salvar;
      $('#qf').onclick = async () => { if (await preguntar('¿Quitar esta foto y lo que se contó en ella?', 'Quitar')) { await borrar('fotos', f.id); fotos.splice(act, 1); act = Math.min(act, fotos.length - 1); sel = -1; izq(); der(); } };
      $('#fondo').onclick = async () => {
        try { esperaFoto('Buscando más a fondo'); const d = await detectar(f.blob, true, avance), fijas = f.cajas.filter(b => b.fija || b.fuera), choca = b => fijas.some(o => { const w = Math.min(o.x2, b.x2) - Math.max(o.x1, b.x1), h = Math.min(o.y2, b.y2) - Math.max(o.y1, b.y1); return w > 0 && h > 0 && w * h / Math.min((o.x2 - o.x1) * (o.y2 - o.y1), (b.x2 - b.x1) * (b.y2 - b.y1)) > .6 && w * h / Math.max((o.x2 - o.x1) * (o.y2 - o.y1), (b.x2 - b.x1) * (b.y2 - b.y1)) > .4; });
          f.cajas = [...fijas, ...d.cajas.map(({ c, ...b }) => ({ ...b, n: CLASES[c].uno })).filter(b => !choca(b))]; f.ms = d.ms; f.motor = d.motor; sel = -1; await salvar(); izq(); der(); } catch (x) { fallo(x); } finally { finEspera(); }
      };
      $('#cv').onclick = e => {
        const q = $('#cv').getBoundingClientRect(), x = (e.clientX - q.left) / q.width, y = (e.clientY - q.top) / q.height;
        if (modo) { const l = .035, a = q.width / q.height; f.cajas.push({ n: ultimo, p: 1, fija: true, x1: Math.max(0, x - l), x2: Math.min(1, x + l), y1: Math.max(0, y - l * a), y2: Math.min(1, y + l * a) }); sel = f.cajas.length - 1; salvar(); der(); }
        else { const d = f.cajas.map((b, i) => [i, b]).filter(([, b]) => cuenta(b, f) && (!solo || b.n === solo) && x >= b.x1 && x <= b.x2 && y >= b.y1 && y <= b.y2).sort(([, a], [, b]) => (a.x2 - a.x1) * (a.y2 - a.y1) - (b.x2 - b.x1) * (b.y2 - b.y1)), k = d.findIndex(([i]) => i === sel); sel = d.length ? d[(k + 1) % d.length][0] : -1; }
        panelSel(); dibujar();
      };
    };
    const panelSel = () => {
      const f = fotos[act], b = f?.cajas[sel], z = $('#sel'); if (!z) return;
      z.innerHTML = b && !modo ? `<label class="campo"><span>Este objeto es</span><input id="nom" list="nombres" value="${esc(b.n)}" maxlength="80"></label><div class="fila"><button class="pri" id="ok">Cambiar nombre</button><button id="todas">Cambiar todos los «${esc(b.n)}»</button><button id="fx">Crear ficha</button><button class="mal" id="no">No contar</button></div>`
        : modo ? `<label class="campo"><span>Toca la foto en cada objeto que falte. Se añade como</span><input id="nom" list="nombres" value="${esc(ultimo)}" maxlength="80"></label><button class="pri" id="fin">Terminar de añadir</button>` : `<div class="fila"><button id="an">＋ Añadir los que faltan</button><span class="suave">O toca un recuadro para corregirlo.</span></div>`;
      if (modo) { $('#nom').oninput = e => { ultimo = e.target.value.trim() || 'objeto'; }; $('#fin').onclick = () => { modo = false; sel = -1; panelSel(); dibujar(); }; return; }
      if (!b) { $('#an').onclick = () => { modo = true; sel = -1; if (solo) ultimo = solo; panelSel(); dibujar(); }; return; }
      const cambia = todas => { const n = $('#nom').value.trim(); if (!n) return; const v = b.n; for (const c of f.cajas) if (c === b || (todas && c.n === v && cuenta(c, f))) { c.n = n; c.fija = true; } solo = ''; salvar(); izq(); der(); };
      $('#ok').onclick = () => cambia(false); $('#todas').onclick = () => cambia(true);
      $('#no').onclick = () => { b.fuera = true; sel = -1; salvar(); panelSel(); dibujar(); der(); };
      $('#fx').onclick = async () => { const im = await createImageBitmap(f.blob), m = .02, x = Math.max(0, b.x1 - m) * im.width, y = Math.max(0, b.y1 - m) * im.height, w = Math.min(1, b.x2 + m) * im.width - x, h = Math.min(1, b.y2 + m) * im.height - y, c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').drawImage(im, x, y, w, h, 0, 0, w, h); im.close(); c.toBlob(blob => editarFicha({ nombre: b.n, sitio: r.sitio, blob }, ss), 'image/jpeg', .9); };
    };
    const der = () => {
      const t = total(), e = Object.entries(t), aj = Object.values(r.ajustes).some(Boolean); if (solo && !t[solo]) solo = '';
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
    const uso = await navigator.storage?.estimate?.().catch(() => null), local = ['127.0.0.1', 'localhost'].includes(location.hostname); if (!vale()) return;
    vista.innerHTML = `<div class="cab"><h2>Ajustes</h2></div><div class="rejilla" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,22rem),1fr))"><div class="panel"><h3>Reconocimiento</h3><label class="campo"><span>Modelo</span><select id="mod"><option value="m">Preciso (43 MB)</option><option value="s">Rápido (20 MB), para móviles modestos</option></select></label><label class="fila"><input type="checkbox" id="comp" style="width:1.4rem;height:1.4rem"> Modo compatible (más lento, si algo falla)</label></div>
    <div class="panel"><h3>Tus datos</h3><p>Están solo en ${window.Android ? 'esta aplicación' : 'este navegador'}${uso?.usage ? `, y ocupan ${(uso.usage / 1e6).toFixed(0)} MB con el reconocedor` : ''}. Si ${window.Android ? 'desinstalas la aplicación o borras sus datos' : 'borras los datos del navegador'}, se pierden: guarda copias.</p><div class="fila"><button class="pri" id="copia">Guardar copia</button><label class="boton">Recuperar copia<input type="file" id="rec" accept=".json,application/json" class="oculto"></label><button id="xls">Exportar a Excel</button></div></div>
    <div class="panel"><h3>Acerca de</h3><p>Inventario con Foto 1.0.0<br>Aplicación creada por Jose Ferreirós Ferro.</p><p>Software libre con licencia AGPL-3.0. Usa YOLOE de Ultralytics. <a href="https://github.com/Hocombe/inventario-foto" target="_blank" rel="noopener">Código fuente</a> · <a href="LICENCIAS.txt" target="_blank" rel="noopener">Ver licencias</a></p>${local ? '<button id="fin" class="mal">Cerrar la aplicación</button>' : ''}</div></div>`;
    $('#mod').value = L.modelo || 'm'; $('#mod').onchange = e => { L.modelo = e.target.value; aviso('Se usará en la próxima foto'); }; $('#comp').checked = L.compatible === '1'; $('#comp').onchange = e => { L.compatible = e.target.checked ? '1' : '0'; };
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
async function excel() { await bajar(new Blob([await libro()], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), `inventario-${new Date().toISOString().slice(0, 10)}.xlsx`); aviso('Excel creado'); }

const raiz = document.documentElement;
const escala = d => { const v = Math.min(1.6, Math.max(.85, +(L.escala || 1) + d)); L.escala = v.toFixed(2); raiz.style.setProperty('--escala', v); };
$('#menos').onclick = () => escala(-.1); $('#mas').onclick = () => escala(.1);
$('#tema').onclick = () => { raiz.dataset.tema = L.tema = raiz.dataset.tema === 'oscuro' ? 'claro' : 'oscuro'; };
$('#plegar').onclick = () => { L.plegado = raiz.classList.toggle('plegado') ? '1' : '0'; };
if ('serviceWorker' in navigator && !window.Android) navigator.serviceWorker.register('sw.js').catch(e => console.warn(e));
pintar();
