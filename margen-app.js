// Margen bruto en detalle: por producto, con el mix de ventas y el margen real contra el que daría la lista de precios actual.
// Los datos salen de la API de Chess (Supabase los guarda en chess_ventas_art) y de las listas de precios guardadas en chess_cache.
(function(){
const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });
const pf = (x, d = 1) => (x * 100).toLocaleString('es-AR', { maximumFractionDigits: d, minimumFractionDigits: d }) + '%';
const M = n => (n < 0 ? '−' : '') + '$ ' + nf.format(Math.abs(Math.round(n)));
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let estado = { mes: null, emp: 'todo', agrupar: 'producto', orden: 'venta', filas: null, listas: null };

async function listas() {
  if (estado.listas) return estado.listas;
  const r = await sb.from('chess_cache').select('clave,datos').in('clave', ['lista1', 'lista2']);
  const out = { 1: {}, 2: {} };
  (r.data || []).forEach(x => {
    const n = x.clave === 'lista2' ? 2 : 1, arr = (x.datos && x.datos.dsListaPreciosApi) || [];
    arr.forEach(f => { if (f.Anulado || f.fecha_hora_vigente_hasta) return; out[n][f.id_articulo] = { base: +f.Precio_Base || 0, final: +f.Precio_Final || 0 }; });
  });
  return (estado.listas = out);
}
async function traer(mes) {
  const [y, m] = mes.split('-').map(Number), ult = new Date(y, m, 0).getDate();
  const r = await sb.rpc('chess_margen', { p_desde: mes + '-01', p_hasta: mes + '-' + String(ult).padStart(2, '0') });
  if (r.error) throw new Error(r.error.message);
  return r.data || [];
}
// una fila por producto y empresa → valores listos para mostrar
function armar(filas, L) {
  return filas.map(f => {
    const demo = f.empresa === 2, venta = demo ? +f.final : +f.neto, costo = +f.costo, cant = +f.cant;
    const cu = cant > 0 ? costo / cant : null, lista = (L[demo ? 2 : 1] || {})[f.id_articulo], pl = lista ? (demo ? lista.final : lista.base) : 0;
    return { emp: f.empresa, id: f.id_articulo, nombre: f.articulo || ('Artículo ' + f.id_articulo), prov: f.proveedor || 'Sin proveedor', venta, costo, cant, bonif: +f.bonif, bruto: +f.bruto, sinCosto: +f.sin_costo,
      mg: venta - costo, mgp: venta ? (venta - costo) / venta : null, pl, mglp: pl && cu != null && cu > 0 ? (pl - cu) / pl : null };
  });
}
function agrupar(filas, por) {
  if (por === 'producto') return filas;
  const g = {};
  filas.forEach(f => { const k = f.prov; const o = g[k] || (g[k] = { emp: f.emp, id: k, nombre: k, prov: k, venta: 0, costo: 0, cant: 0, bonif: 0, bruto: 0, sinCosto: 0, pl: 0, mglp: null, _lp: 0, _lv: 0 });
    o.venta += f.venta; o.costo += f.costo; o.cant += f.cant; o.bonif += f.bonif; o.bruto += f.bruto; o.sinCosto += f.sinCosto;
    if (f.mglp != null) { o._lp += f.mglp * f.venta; o._lv += f.venta; } });
  return Object.values(g).map(o => (o.mg = o.venta - o.costo, o.mgp = o.venta ? o.mg / o.venta : null, o.mglp = o._lv ? o._lp / o._lv : null, o));
}
function bloque(titulo, color, filas, por) {
  const tot = filas.reduce((a, f) => ({ v: a.v + f.venta, c: a.c + f.costo, b: a.b + f.bonif, br: a.br + f.bruto, sc: a.sc + f.sinCosto }), { v: 0, c: 0, b: 0, br: 0, sc: 0 });
  const rows = agrupar(filas, por).filter(f => f.venta || f.costo);
  const key = { venta: f => -f.venta, margen: f => -f.mg, pct: f => (f.mgp == null ? 9 : f.mgp), dif: f => (f.mgp != null && f.mglp != null ? f.mgp - f.mglp : 9) }[estado.orden];
  rows.sort((a, b) => key(a) - key(b));
  const mgT = tot.v - tot.c;
  const tr = rows.map(f => {
    const dif = f.mgp != null && f.mglp != null ? f.mgp - f.mglp : null;
    return `<tr><td>${esc(f.nombre)}${f.sinCosto > f.venta * 0.5 && f.venta ? ' <span class="mg-aviso" title="No trae costo en Chess">sin costo</span>' : ''}</td><td class="n">${tot.v ? pf(f.venta / tot.v) : '—'}</td><td class="n">${M(f.venta)}</td><td class="n">${M(f.mg)}</td>
      <td class="n"><b class="${f.mgp != null && f.mgp < 0.1 ? 'mal' : ''}">${f.mgp == null ? '—' : pf(f.mgp)}</b></td><td class="n">${f.mglp == null ? '—' : pf(f.mglp)}</td>
      <td class="n ${dif == null ? '' : dif < -0.02 ? 'mal' : dif > 0.02 ? 'bien' : ''}">${dif == null ? '—' : (dif > 0 ? '+' : '') + (dif * 100).toLocaleString('es-AR', { maximumFractionDigits: 1 }) + ' pp'}</td></tr>`;
  }).join('');
  return `<section class="mg-bloque" style="--c:${color}"><h3>${titulo}</h3>
    <div class="mg-res"><div><small>Ventas</small><b>${M(tot.v)}</b></div><div><small>Costo mercadería</small><b>${M(tot.c)}</b></div><div><small>Margen bruto</small><b>${M(mgT)}</b></div><div><small>Margen %</small><b class="${tot.v && mgT / tot.v < 0.1 ? 'mal' : 'bien'}">${tot.v ? pf(mgT / tot.v) : '—'}</b></div></div>
    <div class="mg-tabla"><table><thead><tr><th>${por === 'producto' ? 'Producto' : 'Proveedor'}</th><th class="n">Mix</th><th class="n">Ventas</th><th class="n">Margen $</th><th class="n">Margen real</th><th class="n">Margen con lista actual</th><th class="n">Diferencia</th></tr></thead><tbody>${tr || '<tr><td colspan="7">Sin ventas en el período</td></tr>'}</tbody></table></div></section>`;
}
function pintar(c) {
  const f = estado.filas, box = c.querySelector('#mgCuerpo');
  const ver = e => estado.emp === 'todo' || estado.emp === e;
  box.innerHTML = (ver('1') ? bloque('⚪ Blanco · FIT NUT (ventas sin IVA)', '#2563eb', f.filter(x => x.emp === 1), estado.agrupar) : '') +
    (estado.emp === 'todo' ? '<hr class="mg-linea">' : '') +
    (ver('2') ? bloque('🟠 Demo (ventas con IVA)', '#d97706', f.filter(x => x.emp === 2), estado.agrupar) : '') +
    '<p class="fuente">Margen real = (venta − costo de mercadería) ÷ venta, con el costo de compra que trae Chess en cada venta. Margen con lista actual = (precio de la lista de hoy − costo) ÷ precio: blanco con la Lista 1 sin IVA, demo con la Lista 2 con IVA. Una diferencia negativa quiere decir que se está vendiendo con menos margen que el de la lista (bonificaciones, descuentos o precios viejos). Los combos y promos no traen costo en Chess.</p>';
}
async function cargar(c) {
  const box = c.querySelector('#mgCuerpo'); box.textContent = 'Cargando…';
  try {
    const [filas, L] = await Promise.all([traer(estado.mes), listas()]);
    estado.filas = armar(filas, L); pintar(c);
  } catch (e) { box.innerHTML = '<p class="error">No pude traer el margen: ' + esc(e.message || e) + '. ¿Corriste el SQL de ventas de Chess (versión 2)?</p>'; }
}
window.verMargen = function(c) {
  const hoy = new Date(), mes0 = hoy.getFullYear() + '-' + String(hoy.getMonth() + 1).padStart(2, '0');
  estado.mes = estado.mes || mes0;
  const sel = (id, opciones, val) => `<select id="${id}">${opciones.map(([v, t]) => `<option value="${v}"${v === val ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  c.innerHTML = `<div class="mg-barra"><label>Mes <input type="month" id="mgMes" value="${estado.mes}"></label>
    <label>Ver ${sel('mgEmp', [['todo', 'Blanco y demo'], ['1', 'Solo blanco'], ['2', 'Solo demo']], estado.emp)}</label>
    <label>Agrupar por ${sel('mgAgr', [['producto', 'Producto'], ['proveedor', 'Proveedor']], estado.agrupar)}</label>
    <label>Ordenar por ${sel('mgOrd', [['venta', 'Más vendido'], ['margen', 'Más margen $'], ['pct', 'Menor margen %'], ['dif', 'Más lejos de la lista']], estado.orden)}</label></div><div id="mgCuerpo"></div>`;
  c.querySelector('#mgMes').onchange = e => { estado.mes = e.target.value || mes0; cargar(c); };
  c.querySelector('#mgEmp').onchange = e => { estado.emp = e.target.value; pintar(c); };
  c.querySelector('#mgAgr').onchange = e => { estado.agrupar = e.target.value; pintar(c); };
  c.querySelector('#mgOrd').onchange = e => { estado.orden = e.target.value; pintar(c); };
  document.getElementById('app')?.classList.add('ancho');
  cargar(c);
};
})();
