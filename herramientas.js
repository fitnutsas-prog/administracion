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

// ───────── Cobranzas por Vendedor ─────────
const ESTADOS_COB = { '': 'Sin gestión', gestionar: 'A gestionar', pago: 'Pago', boleta: 'Boleta', vico: 'Vico', gon: 'Gonzalo', ir_mati: 'Para Mati', es_mati: 'De Mati' };
const nomEstado = e => ESTADOS_COB[e || ''] || e;
const fechaAR = f => f ? String(f).slice(0, 10).split('-').reverse().join('/') : '';
async function verCobranzas(c, h) {
  cargando(c);
  let d;
  try { d = await datosScript(h); } catch (e) { return errorDatos(c, h, e); }
  const G = d.G || {};
  const nomV = k => (d.vend || []).find(v => v.k === k)?.n || k;
  let vend = '', est = '', buscar = '';
  const filas = () => d.data.map(r => ({ ...r, g: G[r.id] || {} }))
    .filter(r => (!vend || r.v === vend) && (!est || (r.g.estado || '') === est) &&
      (!buscar || r.n.toLowerCase().includes(buscar)))
    .sort((a, b) => b.ve - a.ve);
  const cuerpo = el('div');
  function dibujar() {
    const fs = filas();
    const sum = k => fs.reduce((t, r) => t + (Number(r[k]) || 0), 0);
    const porVend = {};
    d.data.forEach(r => { const p = porVend[r.v] ||= { v: r.v, n: 0, s: 0, ve: 0, viejos: 0 }; p.n++; p.s += r.s; p.ve += r.ve; if (r.d > d.riskDays) p.viejos++; });
    cuerpo.replaceChildren(
      el('div', { class: 'kpis' }, kpi('Clientes con deuda', fs.length), kpi('Saldo', pesos(sum('s'))), kpi('Vencido', pesos(sum('ve'))),
        kpi('Más de ' + d.riskDays + ' días', fs.filter(r => r.d > d.riskDays).length)),
      vend ? null : el('div', { class: 'tarjeta' }, el('h2', { style: 'margin-top:0' }, 'Por vendedor'),
        tabla([{ t: 'Vendedor', f: p => nomV(p.v) }, { t: 'Clientes', k: 'n', num: 1 }, { t: 'Saldo', f: p => pesos(p.s), num: 1 },
          { t: 'Vencido', f: p => pesos(p.ve), num: 1 }, { t: '+' + d.riskDays + ' días', k: 'viejos', num: 1 }],
          Object.values(porVend).sort((a, b) => b.ve - a.ve))),
      el('div', { class: 'tarjeta' }, el('h2', { style: 'margin-top:0' }, 'Clientes'),
        tabla([{ t: 'Cliente', f: r => r.n }, { t: 'Vendedor', f: r => nomV(r.v) }, { t: 'Vencido', f: r => pesos(r.ve), num: 1 },
          { t: 'Saldo', f: r => pesos(r.s), num: 1 }, { t: 'Días', k: 'd', num: 1 }, { t: 'Gestión', f: r => nomEstado(r.g.estado) },
          { t: 'Compromiso', f: r => r.g.vComp ? pesos(r.g.vComp) + ' ' + fechaAR(r.g.fComp) : '' }, { t: 'Nota', f: r => r.g.nota || '' }],
          fs.slice(0, 200)),
        fs.length > 200 ? el('p', { class: 'fuente' }, 'Muestro los 200 con más vencido. Usá los filtros para ver el resto.') : null),
      el('details', { class: 'tarjeta' }, el('summary', {}, 'Cancelaron la deuda (' + (d.canc || []).length + ')'),
        tabla([{ t: 'Fecha', f: r => fechaAR(r.fecha) }, { t: 'Cliente', k: 'n' }, { t: 'Vendedor', f: r => nomV(r.v) },
          { t: 'Vencido que tenía', f: r => pesos(r.ve), num: 1 }, { t: 'Gestión', f: r => nomEstado(r.estado) }],
          [...(d.canc || [])].sort((a, b) => String(b.fecha).localeCompare(String(a.fecha))))));
  }
  const selV = el('select', { onchange: e => { vend = e.target.value; dibujar(); } },
    el('option', { value: '' }, 'Todos los vendedores'), (d.vend || []).map(v => el('option', { value: v.k }, v.n)));
  const selE = el('select', { onchange: e => { est = e.target.value; dibujar(); } },
    el('option', { value: '' }, 'Todas las gestiones'), Object.entries(ESTADOS_COB).map(([k, t]) => k ? el('option', { value: k }, t) : null));
  const busc = el('input', { placeholder: 'Buscar cliente', oninput: e => { buscar = e.target.value.trim().toLowerCase(); dibujar(); } });
  c.replaceChildren(
    el('p', { class: 'fuente' }, 'Deuda importada de Chess el ' + (d.importado || d.fecha) + '.'),
    el('div', { class: 'form-linea' }, selV, selE, busc), cuerpo, pieOriginal(h));
  dibujar();
}

// ───────── Clientes de Mati (sale del Portal Rutas) ─────────
async function datosMati(c, h) {
  cargando(c, 'Cargando clientes de Mati…');
  let d;
  try { d = await datosScript(h); if (d.error) throw new Error(d.error); } catch (e) { return errorDatos(c, h, e); }
  const lista = d.lista || [], incob = d.incob || [];
  const sugeridos = incob.filter(x => !x.dec), marcados = incob.filter(x => x.dec);
  const sum = (arr, k) => arr.reduce((t, x) => t + (Number(x[k]) || 0), 0);
  const cols = [{ t: 'Cliente', k: 'n' }, { t: 'Vendedor', k: 'vend' }, { t: 'Vencido', f: x => pesos(x.sv), num: 1 },
    { t: 'Saldo', f: x => pesos(x.st), num: 1 }, { t: 'Días', k: 'dd', num: 1 }, { t: 'Comentario', f: x => [x.nota, x.com].filter(Boolean).join(' · ') }];
  c.replaceChildren(
    el('div', { class: 'tarjeta' }, el('h2', { style: 'margin-top:0' }, 'Clientes de Mati'),
      el('div', { class: 'kpis' }, kpi('A cobrar', lista.length), kpi('Vencido a cobrar', pesos(sum(lista, 'sv'))),
        kpi('Sugeridos incobrables', sugeridos.length), kpi('Marcados incobrables', marcados.length)),
      el('p', { class: 'fuente' }, 'Datos del ' + fechaAR(d.fecha) + '. Los comentarios se cargan en la herramienta original.'),
      tabla([...cols, { t: 'Dirección', f: x => x.dir || '' }], [...lista].sort((a, b) => b.sv - a.sv))),
    el('details', { class: 'tarjeta' }, el('summary', {}, 'Sugeridos como incobrables (' + sugeridos.length + ')'), tabla(cols, sugeridos)),
    el('details', { class: 'tarjeta' }, el('summary', {}, 'Marcados como incobrables (' + marcados.length + ')'), tabla(cols, marcados)),
    pieOriginal(h));
}

// ───────── Cada script tal cual, adentro de la app ─────────
// Muestra la página del script (sus colores, sus botones de guardar) dentro de la app.
// Si el navegador no la deja cargar, queda el botón para abrirla en otra pestaña.
function verScript(c, h, abajo) {
  if (!h?.url) return c.append(el('p', { class: 'error' }, 'Esta herramienta no tiene link cargado.'));
  const marco = el('iframe', { class: 'script-marco', src: h.url, title: h.nombre, allow: 'clipboard-write' });
  c.append(el('div', { class: 'script-barra' },
    el('span', { class: 'fuente' }, 'Si no carga, abrí la herramienta en otra pestaña.'),
    el('a', { href: h.url, target: '_blank', rel: 'noopener' }, el('button', { class: 'sec' }, 'Abrir en otra pestaña'))),
    marco);
  if (!abajo) document.getElementById('app')?.classList.add('ancho');
}

// Cobranzas por Vendedor hecho dentro de la app: guarda en la base de la app, no en el script.
function verCobranzasApp(c, h) {
  const src = 'cobranzas.html?v=21';
  c.append(el('div', { class: 'script-barra' },
    el('span', { class: 'fuente' }, 'Esta versión guarda en la base de la app. El script viejo sigue andando aparte.'),
    el('a', { href: src, target: '_blank', rel: 'noopener' }, el('button', { class: 'sec' }, 'Abrir en otra pestaña')),
    h?.url ? el('a', { href: h.url, target: '_blank', rel: 'noopener' }, el('button', { class: 'sec' }, 'Ver el script viejo')) : ''),
    el('iframe', { class: 'script-marco app-marco', src, title: 'Cobranzas por Vendedor', allow: 'clipboard-write', scrolling: 'no' }));
  document.getElementById('app')?.classList.add('ancho');
}

// Mensajes de Cobranza hecho dentro de la app: lee la deuda de la app y guarda los "Enviado" en la base.
function verMensajesApp(c, h) {
  const src = 'mensajes.html?v=21';
  c.append(el('div', { class: 'script-barra' },
    el('span', { class: 'fuente' }, 'Esta versión usa la deuda de la app y guarda los enviados en la base. El script viejo sigue andando aparte.'),
    el('a', { href: src, target: '_blank', rel: 'noopener' }, el('button', { class: 'sec' }, 'Abrir en otra pestaña')),
    h?.url ? el('a', { href: h.url, target: '_blank', rel: 'noopener' }, el('button', { class: 'sec' }, 'Ver el script viejo')) : ''),
    el('iframe', { class: 'script-marco app-marco', src, title: 'Mensajes de Cobranza', allow: 'clipboard-write', scrolling: 'no' }));
  document.getElementById('app')?.classList.add('ancho');
}
