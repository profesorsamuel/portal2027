// Unifica la versión de caché (?v=AAAAMMDD) en todos los HTML y en el cargador de Excel.
// Uso:  node scripts/portal2027-version.mjs 20261015
// Sin argumento, solo muestra las versiones encontradas.
// Con "auto", unifica todo a la versión más reciente que ya exista (la usa GitHub Actions).
import { readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const patron = /\?v=[0-9A-Za-z_-]+(?:&(?:amp;)?[a-z]+=[0-9A-Za-z_-]+)*/g;
// En los .js solo se tocan versiones de 8 dígitos (?v=AAAAMMDD o &v=AAAAMMDD), para no dañar otras URL (p. ej. ?v=IDvideo).
const patronJs = /([?&])v=(20\d{6})(?!\d)/g;
const esJs = ruta => ruta.endsWith('.js');
const vendor = ruta => ruta.split(path.sep).includes('vendor');

async function archivos(dir) {
  const salida = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const ruta = path.join(dir, e.name);
    if (e.isDirectory()) salida.push(...await archivos(ruta));
    else if (e.name.endsWith('.html')) salida.push(ruta);
    else if (e.name.endsWith('.js') && !vendor(ruta) && !ruta.includes(path.sep + 'tests' + path.sep)) salida.push(ruta);
  }
  return salida;
}

const lista = [...new Set(await archivos(raiz))];
let nueva = process.argv[2];
if (nueva === 'auto') {
  const todas = new Set();
  for (const archivo of lista) {
    const texto = await readFile(archivo, 'utf8');
    if (esJs(archivo)) { for (const m of texto.matchAll(patronJs)) todas.add(m[2]); continue; }
    for (const m of texto.match(patron) || []) {
      const n = m.slice(3).match(/^\d{8}/);
      if (n) todas.add(n[0]);
    }
  }
  nueva = [...todas].sort().pop();
  if (!nueva) { console.log('No hay versiones que unificar.'); process.exit(0); }
  console.log('Modo auto: se usará la versión más reciente, ' + nueva);
}
if (nueva && !/^\d{8}$/.test(nueva)) {
  console.error('La versión debe tener 8 dígitos, por ejemplo 20261015.');
  process.exit(1);
}

const encontradas = new Map();
let cambiados = 0;
for (const archivo of lista) {
  const texto = await readFile(archivo, 'utf8');
  const js = esJs(archivo);
  for (const m of js ? [...texto.matchAll(patronJs)].map(x => '?v=' + x[2]) : texto.match(patron) || []) encontradas.set(m, (encontradas.get(m) || 0) + 1);
  if (!nueva) continue;
  const nuevo = js ? texto.replace(patronJs, (_, sep) => sep + 'v=' + nueva) : texto.replace(patron, '?v=' + nueva);
  if (nuevo !== texto) { await writeFile(archivo, nuevo); cambiados++; }
}

console.log('Versiones encontradas:');
for (const [v, n] of [...encontradas].sort()) console.log('  ' + v + '  (' + n + ')');
if (nueva) console.log('Todas pasaron a ?v=' + nueva + ' en ' + cambiados + ' archivos.');
