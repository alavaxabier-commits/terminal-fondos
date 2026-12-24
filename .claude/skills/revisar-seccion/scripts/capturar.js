// Capturas y medidas de la web (ver SKILL.md). node capturar.js --out DIR (--rutas "inicio cartera/7" --datos DIR [--oscuro] | --html a.html,b.html) [--anchos 1280,960,390] [--web DIR] [--pestana métricas]
const { chromium } = require('playwright'), fs = require('fs'), os = require('os'), path = require('path'), { pathToFileURL } = require('url');
const raiz = path.resolve(__dirname, '../../../..'), arg = process.argv.slice(2);
const op = (n, d) => { const i = arg.indexOf('--' + n); return i < 0 ? d : arg[i + 1]; }, si = n => arg.includes('--' + n);
const falla = t => { console.error(t); process.exit(1); };
const dentro = d => (path.resolve(d) + path.sep).startsWith(raiz + path.sep);
const html = (op('html') || '').split(',').filter(Boolean).map(f => path.resolve(f)), rutas = (op('rutas') || '').split(/\s+/).filter(Boolean);
if (!op('out') || !(html.length || (rutas.length && op('datos')))) falla('Uso: --out DIR y --rutas "inicio cartera/7" --datos DIR, o --html dibujo.html');
if (dentro(op('out')) || (op('datos') && dentro(op('datos')))) falla('--out y --datos tienen que estar fuera del repositorio, que es público.');
const out = path.resolve(op('out')), web = path.resolve(op('web', path.join(raiz, 'web')));

// Cada fichero de --datos es la salida de execute_sql tal cual (o el JSON de una fila): cada columna, una tabla o una función (rpc_NOMBRE).
const T = {};
for (const f of op('datos') ? fs.readdirSync(op('datos')) : []) {
  let t = fs.readFileSync(path.join(op('datos'), f), 'utf8');
  try { t = JSON.parse(t).result ?? t; } catch { /* no venía envuelto */ }
  const m = t.match(/<untrusted-data-([\w-]+)>\s*\n([\s\S]*?)\n\s*<\/untrusted-data-\1>/);
  let j; try { j = JSON.parse(m ? m[2] : t); } catch { falla(`${f}: no es una salida de execute_sql ni JSON`); }
  Object.assign(T, Array.isArray(j) ? j[0] : j);
}

// Lo justo de la API de Supabase para lo que pide web/src/datos: filtros y páginas. El orden y las tablas enlazadas los trae la consulta.
const faltan = new Set(), ignorados = new Set();
const lee = (fila, campo) => campo.split('.').reduce((o, k) => o?.[k], fila);
const compara = (a, b) => typeof a === 'number' ? a - Number(b) : String(a) < b ? -1 : String(a) > b ? 1 : 0;
const FILTRO = { eq: (a, b) => String(a) === b, neq: (a, b) => String(a) !== b, gt: (a, b) => compara(a, b) > 0, gte: (a, b) => compara(a, b) >= 0, lt: (a, b) => compara(a, b) < 0, lte: (a, b) => compara(a, b) <= 0,
  in: (a, b) => (b.slice(1, -1).match(/"(?:[^"\\]|\\.)*"|[^,]+/g) || []).some(x => x.replace(/^"|"$/g, '') === String(a)), 'not.is': a => a != null, is: a => a == null };
const responder = async ruta => {
  const q = ruta.request(), u = new URL(q.url()), rest = u.pathname.split('/rest/v1/')[1];
  const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*' };
  const da = (cuerpo, h = {}, status = 200) => ruta.fulfill({ status, headers: { ...cors, 'content-type': 'application/json', ...h }, body: JSON.stringify(cuerpo) });
  if (q.method() === 'OPTIONS') return da({});
  if (!rest) return da({}); // la sesión es inventada: nada que consultar
  const rpc = rest.startsWith('rpc/'), nombre = rest.replace('rpc/', 'rpc_');
  if (!rpc && !['GET', 'HEAD'].includes(q.method())) return da({ message: 'capturar.js no guarda' }, {}, 403);
  if (!(nombre in T)) { faltan.add(nombre); if (rpc) return da({ message: `falta ${nombre} en --datos` }, {}, 404); }
  if (rpc) { // con un argumento puede venir como {argumento: resultado}
    const [a] = Object.values(q.postDataJSON() || {}), r = T[nombre];
    return da(typeof a === 'string' && !Array.isArray(r) ? r?.[a] ?? [] : r);
  }
  let filas = T[nombre] || [];
  for (const [k, v] of u.searchParams) {
    if (['select', 'order', 'limit', 'offset'].includes(k)) continue;
    const m = v.match(/^(not\.is|eq|neq|gte?|lte?|in|is)\.(.*)$/s);
    if (!m || k === 'or') { ignorados.add(`${nombre}: ${k}=${v}`); continue; }
    filas = filas.filter(f => { const a = lee(f, k); return a === undefined || FILTRO[m[1]](a, m[2]); }); // sin la columna (tabla enlazada) no filtra
  }
  const total = filas.length, desde = +(u.searchParams.get('offset') || 0);
  filas = filas.slice(desde, desde + +(u.searchParams.get('limit') || 1000));
  if ((q.headers().accept || '').includes('pgrst.object')) return filas.length === 1 ? da(filas[0]) : da({ code: 'PGRST116', details: `The result contains ${filas.length} rows`, message: 'no es una fila' }, {}, 406);
  return da(filas, { 'content-range': `${total ? `${desde}-${desde + filas.length - 1}` : '*'}/${total}` });
};

const medir = () => {
  const P = 'section, .panel', caja = e => e.getBoundingClientRect(), doc = document.documentElement, main = document.querySelector('main') || document.body, t = main.innerText;
  const S = [...main.querySelectorAll(P)].filter(s => caja(s).height && s.checkVisibility() && !s.parentElement.closest(P));
  return { alto: doc.scrollHeight, datos: S.length ? Math.round(caja(S[0]).top) : null, palabras: t.split(/\s+/).filter(Boolean).length, cifras: (t.match(/\d[\d.]*(,\d+)?\s?[%€]/g) || []).length,
    desborda: doc.scrollWidth > innerWidth, paneles: S.map(s => { const c = caja(s), h = s.querySelector('h1, h2, h3'); return `${((h && h.innerText) || s.getAttribute('aria-label') || s.innerText).trim().split('\n')[0].slice(0, 40)}: y ${Math.round(c.top)}, ${Math.round(c.width)}×${Math.round(c.height)}`; }) };
};

(async () => {
  fs.mkdirSync(out, { recursive: true });
  const vite = path.join(web, 'node_modules/vite/dist/node/index.js');
  if (!fs.existsSync(vite)) falla(`Faltan las dependencias: npm ci en ${web} (o un enlace a node_modules)`);
  process.chdir(web);
  const { build, preview } = await import(pathToFileURL(vite));
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'capturar-')); process.on('exit', () => fs.rmSync(dist, { recursive: true, force: true }));
  await build({ root: web, logLevel: 'error', build: { outDir: dist, emptyOutDir: true } });
  const s = await preview({ root: web, logLevel: 'error', build: { outDir: dist }, preview: { host: '127.0.0.1', port: 0 } });
  const css = path.join(dist, 'assets', fs.readdirSync(path.join(dist, 'assets')).find(f => /^index-.*\.css$/.test(f)));
  const base = `http://127.0.0.1:${s.httpServer.address().port}`, b = await chromium.launch(); let mal = false;
  const proyecto = fs.readFileSync(path.join(web, 'src/datos/supabase.ts'), 'utf8').match(/https:\/\/(\w+)\.supabase\.co/)[1];
  const sesion = { access_token: 'x.x.x', refresh_token: 'x', token_type: 'bearer', expires_in: 1e9, expires_at: 9999999999, user: { id: 'captura', email: 'captura@example.com', user_metadata: {}, app_metadata: {}, aud: 'authenticated' } };
  const anchos = op('anchos', html.length ? '1280' : '1280,960,390').split(',').map(Number);
  const cola = (html.length ? html.map((f, i) => [`/_dibujo/${i}`, path.basename(f, '.html')]) : rutas.map(r => [`/#/${r === 'inicio' ? '' : r}`, r.replace(/[/,]/g, '-')])).flatMap(x => anchos.map(w => [...x, w]));
  await Promise.all([0, 1, 2, 3].map(async () => { for (let q; (q = cola.shift());) {
    const [url, nombre, w] = q, c = await b.newContext({ viewport: { width: w, height: html.length ? 100 : w < 700 ? 844 : 900 }, deviceScaleFactor: html.length ? 2 : 1, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
    try {
      await c.route('**/*.supabase.co/**', responder);
      await c.route('**/_dibujo/*', r => r.fulfill({ contentType: 'text/html; charset=utf-8', body: fs.readFileSync(html[+r.request().url().split('/').pop()], 'utf8') }));
      await c.route('**/src/estilos.css', r => r.fulfill({ path: css, contentType: 'text/css' }));
      await c.addInitScript(([k, v, t]) => { localStorage.setItem(k, v); localStorage.setItem('tema', t); }, [`sb-${proyecto}-auth-token`, JSON.stringify(sesion), si('oscuro') ? 'oscuro' : 'claro']);
      const p = await c.newPage(), err = []; p.on('pageerror', e => err.push(e.message));
      await p.goto(base + url, { waitUntil: 'networkidle' }); if (si('oscuro')) await p.evaluate(() => { document.documentElement.dataset.tema = 'oscuro'; });
      await p.evaluate(() => document.fonts.ready); 
      if (!html.length) await p.waitForFunction(() => document.querySelector('main')?.innerText.trim() && !/Cargando/.test(document.querySelector('main').innerText), null, { timeout: 15000 }).catch(() => err.push('sigue cargando a los 15 s'));
      await p.waitForTimeout(html.length ? 200 : 1200); // animaciones de los gráficos
      if (op('pestana')) { await p.locator('main').getByRole('tab', { name: new RegExp(`^${op('pestana')}`, 'i') }).click(); await p.waitForTimeout(1500); }
      const m = await p.evaluate(medir), f = path.join(out, `${nombre}${op('pestana') ? '-' + op('pestana') : ''}-${w}${si('oscuro') ? '-oscuro' : ''}.png`);
      await p.screenshot({ path: f, fullPage: true });
      if (err.length) mal = true;
      console.log([`${f}\n  alto ${m.alto} · datos desde ${m.datos} · ${m.palabras} palabras · ${m.cifras} cifras en % o €${m.desborda ? ' · DESBORDA A LO ANCHO' : ''}`, ...m.paneles.map(t => '  - ' + t), ...err.map(e => '  ERROR: ' + e)].join('\n'));
    } catch (e) { mal = true; console.error(`${nombre} ${w}: ${e.message}`); } finally { await c.close(); }
  } }));
  if (faltan.size) console.log(`SIN DATOS (la pantalla los pide y no están en --datos): ${[...faltan].join(', ')}`);
  if (ignorados.size) console.log(`Filtros sin aplicar: ${[...ignorados].join(' · ')}`);
  await b.close(); process.exit(mal ? 1 : 0);
})();
