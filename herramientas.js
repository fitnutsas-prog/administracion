// Herramientas que leen los datos de los scripts de Apps Script
// ───────── datos que entregan los scripts ─────────
// Cada script tiene una salida ?formato=json (agregada el 16/12/2026). Los scripts y sus links originales siguen igual.
async function datosScript(h) {
  const u = new URL(h.url);
  u.searchParams.set('formato', 'json');
  const r = await fetch(u.toString());
  if (!r.ok) throw new Error('El script respondió ' + r.status);
  return r.json();
}
const pesos = n => (n == null || n === '') ? '' : '$ ' + Math.round(Number(n)).toLocaleString('es-AR');
function tabla(columnas, filas) {
  if (!filas.length) return el('p', { class: 'fuente' }, 'Nada para mostrar.');
  return el('div', { class: 'tabla-cont' }, el('table', { class: 'tabla' },
    el('thead', {}, el('tr', {}, columnas.map(c => el('th', { class: c.num ? 'num' : '' }, c.t)))),
    el('tbody', {}, filas.map(f => el('tr', {}, columnas.map(c => el('td', { class: c.num ? 'num' : '' }, c.f ? c.f(f) : (f[c.k] ?? ''))))))));
}
function cargando(c, texto) { c.replaceChildren(el('p', { class: 'fuente' }, texto || 'Cargando datos…')); }
function errorDatos(c, h, e) {
  c.replaceChildren(el('div', { class: 'tarjeta' },
    el('p', { class: 'error' }, 'No pude traer los datos: ' + e.message),
    el('p', { class: 'fuente' }, 'Mientras tanto podés usar la herramienta original.'), botonAbrir(h)));
}
function pieOriginal(h) {
  return el('p', { class: 'fuente' }, 'Sale de: ' + (h.fuente || '—') + ' · ',
    el('a', { href: h.url, target: '_blank', rel: 'noopener' }, 'abrir la versión original'));
}

// ───────── Control de pedidos ─────────
async function verPedidos(c, h) {
  cargando(c);
  let d;
  try { d = await datosScript(h); } catch (e) { return errorDatos(c, h, e); }
  let vend = '';
  const filtro = arr => vend ? arr.filter(x => x.vendedor === vend) : arr;
  const cuerpo = el('div');
  const sel = el('select', { onchange: e => { vend = e.target.value; dibujar(); } },
    el('option', { value: '' }, 'Todos los vendedores'),
    (d.vendedores || []).map(v => el('option', { value: v.n }, `${v.n} (${v.p} pedidos)`)));
  const inf = d.informe || {};
  c.replaceChildren(
    el('div', { class: 'tarjeta' },
      el('div', { class: 'kpis' },
        kpi('Pedidos sin facturar', d.pedidos), kpi('Clientes', d.clientes),
        kpi('Fuera del padrón ARCA', inf.no_padron), kpi('Con error real', inf.error_real)),
      el('p', { class: 'fuente' }, d.padron || ''),
      el('p', { class: 'fuente' }, 'Próxima actualización: ' + (d.proxima || '—')),
      el('label', {}, 'Vendedor', sel)),
    cuerpo, pieOriginal(h));
  function dibujar() {
    const cambiar = vend ? [] : (d.cambiarTipo || []);
    cuerpo.replaceChildren(
      el('div', { class: 'tarjeta' }, el('h2', {}, 'Clientes con problema en ARCA'),
        tabla([{ t: 'Vendedor', k: 'vendedor' }, { t: 'Pedido', k: 'nroped', num: 1 }, { t: 'Cliente', k: 'cliente' },
          { t: 'IVA', k: 'tipoiva' }, { t: 'Motivo', k: 'motivo' }, { t: 'Empresa', k: 'empresa' }], filtro(d.arca || []))),
      el('div', { class: 'tarjeta' }, el('h2', {}, 'Pedidos de clientes con más de 2 facturas vencidas'),
        tabla([{ t: 'Vendedor', k: 'vendedor' }, { t: 'Pedido', k: 'nroped', num: 1 }, { t: 'Cliente', k: 'cliente' },
          { t: 'Vencidas', k: 'vencidas', num: 1 }, { t: 'Deuda', f: x => pesos(x.deuda), num: 1 }, { t: 'Más antigua', k: 'antigua' }], filtro(d.ctacte || []))),
      cambiar.length ? el('div', { class: 'tarjeta' }, el('h2', {}, 'Revisar tipo de IVA'),
        tabla([{ t: 'Cliente', k: 'cliente' }, { t: 'Hoy', k: 'tipoiva' }, { t: 'CUIT', k: 'cuit' },
          { t: 'Sugerido', k: 'sugerido' }, { t: 'Detalle', k: 'sugerencia' }], cambiar)) : null,
      el('details', { class: 'tarjeta' }, el('summary', {}, `Todos los clientes con más de 2 facturas vencidas (${filtro(d.deudores || []).length})`),
        tabla([{ t: 'Vendedor', k: 'vendedor' }, { t: 'Cliente', k: 'cliente' }, { t: 'Vencidas', k: 'vencidas', num: 1 },
          { t: 'Deuda', f: x => pesos(x.deuda), num: 1 }, { t: 'Más antigua', k: 'antigua' }], filtro(d.deudores || []))),
      (!vend && d.demo) ? el('details', { class: 'tarjeta' }, el('summary', {}, 'Clientes en DEMO'),
        el('p', { class: 'fuente' }, d.demo.resumen || ''),
        tabla([{ t: 'Cliente', k: 'cliente' }, { t: 'Nota', k: 'nota' }], d.demo.clientes || [])) : null);
  }
  dibujar();
}
function kpi(t, v) { return el('div', { class: 'kpi' }, el('span', { class: 'kpi-n' }, v ?? '—'), el('span', { class: 'kpi-t' }, t)); }
