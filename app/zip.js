// Archivo .zip sin comprimir (las fotos ya vienen comprimidas).
const TABLA = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = ~0; for (const x of b) c = TABLA[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
/** archivos: [[nombre, Blob | texto]…] */
export async function zip(archivos) {
  const partes = [], indice = []; let pos = 0; const d = new Date(), hora = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, dia = (d.getFullYear() - 1980) << 9 | (d.getMonth() + 1) << 5 | d.getDate();
  const cab = (firma, campos) => { const v = new DataView(new ArrayBuffer(4 + campos.reduce((a, [n]) => a + n, 0))); v.setUint32(0, firma, true); let p = 4; for (const [n, x] of campos) { n === 2 ? v.setUint16(p, x, true) : v.setUint32(p, x, true); p += n; } return v.buffer; };
  for (const [nombre, x] of archivos) {
    const n = new TextEncoder().encode(nombre), b = typeof x === 'string' ? new TextEncoder().encode(x) : new Uint8Array(await x.arrayBuffer()), c = [[2, 20], [2, 0x800], [2, 0], [2, hora], [2, dia], [4, crc(b)], [4, b.length], [4, b.length], [2, n.length], [2, 0]];
    indice.push(cab(0x02014b50, [[2, 20], ...c, [2, 0], [2, 0], [2, 0], [4, 0], [4, pos]]), n); const h = cab(0x04034b50, c); partes.push(h, n, new Blob([b])); pos += h.byteLength + n.length + b.length;
  }
  const t = indice.reduce((a, x) => a + (x.byteLength ?? x.length), 0);
  return new Blob([...partes, ...indice, cab(0x06054b50, [[2, 0], [2, 0], [2, archivos.length], [2, archivos.length], [4, t], [4, pos], [2, 0]])], { type: 'application/zip' });
}
