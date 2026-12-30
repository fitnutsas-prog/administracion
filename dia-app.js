// "Tu día en un vistazo": arriba de todo en el Inicio, solo para la jefa.
// Cuatro cuadros: qué se paga hoy, a quién reclamarle, reuniones y tareas, y qué cambió desde ayer. Cada uno carga por su cuenta.
(function(){
const M = n => (n < 0 ? '−' : '') + '$\u00a0' + Math.abs(Math.round(n)).toLocaleString('es-AR');
const MM = n => (n < 0 ? '−' : '') + '$\u00a0' + (Math.abs(n) / 1e6).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '\u00a0M';
const fc = f => String(f).split('-').reverse().slice(0, 2).join('/');
const suma = (l, f) => l.reduce((a, x) => a + (+f(x) || 0), 0);
const plural = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
const cfg = k => sb.from('cob_config').select('valor').eq('clave', k).maybeSingle().then(r => { try { return JSON.parse(r.data.valor); } catch (_) { return r.data ? r.data.valor : null; } }, () => null);
async function todas(tabla, cols) { // la base entrega de a 1000 filas
  const out = [];
  for (let i = 0; ; i += 1000) { const r = await sb.from(tabla).select(cols).order(cols.split(',')[0]).range(i, i + 999); if (r.error) throw r.error; out.push(...(r.data || [])); if ((r.data || []).length < 1000) return out; }
}
const fila = (a, b, cls, sub) => el('div', { class: 'td-f ' + (cls || '') }, el('span', {}, a, sub ? el('small', {}, sub) : null), b == null ? null : el('b', {}, b));
const nada = t => el('p', { class: 'td-n' }, t);

async function pagos(hoy) {
  const d = await cfg('FLUJO_PENDIENTES'); if (!d) return [nada('Todavía no llegó el flujo de caja.')];
  const l = (d.pendientes || []).filter(p => p.monto && p.fecha).sort((a, b) => a.fecha < b.fecha ? -1 : 1);
  const nom = p => { const pr = ((p.detalle || [])[0] || {}).proveedor || '', c = String(p.concepto).replace(/\s*\(?\d+\/\d+\)?$/, '').replace(/^Pago /, ''); return /CR[EÉ]DITO/i.test(c) && pr ? 'Nota de crédito ' + pr.replace(' A&B', '') : c; };
  const h = l.filter(p => p.fecha === hoy), v = l.filter(p => p.fecha < hoy), s = l.filter(p => p.fecha > hoy), sf = s[0] && s[0].fecha;
  return [
    h.length ? el('p', { class: 'td-g' }, M(suma(h, p => p.monto))) : nada('Hoy no vence ningún pago.'), ...h.slice(0, 4).map(p => fila(nom(p), M(p.monto))), h.length > 4 ? nada(`y ${h.length - 4} más`) : null,
    v.length ? fila(plural(v.length, 'pago vencido', 'pagos vencidos') + ' sin marcar', MM(suma(v, p => p.monto)), 'mal') : null,
    sf ? fila('Lo próximo, el ' + fc(sf), MM(suma(s.filter(p => p.fecha === sf), p => p.monto)), '', [...new Set(s.filter(p => p.fecha === sf).map(nom))].slice(0, 3).join(', ')) : null];
}
async function reclamos(hoy) {
  await deudaAlDia();
  const [R, G, C, V] = await Promise.all([filasDeuda(), todas('cob_gest', 'id,g'), todas('cob_mati', 'id,m').catch(() => []), sb.from('cob_vend').select('k,n').then(r => r.data || [], () => [])]);
  const g = {}, m = {}, vn = {}; G.forEach(x => g[x.id] = x.g || {}); C.forEach(x => m[x.id] = x.m || {}); V.forEach(x => vn[x.k] = x.n);
  const l = [];
  R.forEach(r => {
    const a = g[r.id] || {}, b = m[r.id] || {}, monto = Math.min(+r.ve > 0 ? +r.ve : +r.s, +r.s);
    if (!(+r.s > 0) || a.incob === 'si' || ['pago', 'cerro'].includes(a.estado) || ['cobro', 'cerro'].includes(b.res)) return;
    // promesa de pago: la que cargó el vendedor o la de Matías. Si ya pagó casi todo lo que debía ese día, no va.
    const p = b.fecha && ['compromiso', 'parcial'].includes(b.res) ? b : a.fecha && a.estado === 'gestionar' ? a : null;
    if (p) {
      const base = +p.vComp > 0 ? +p.vComp : +p.sComp || 0, ahora = +p.vComp > 0 ? +r.ve : +r.s;
      if (p.fecha > hoy || (base > 0 && ahora <= base * 0.1)) return;
      return l.push({ r, monto, o: p.fecha === hoy ? 0 : 1, t: p.fecha === hoy ? 'Prometió pagar hoy' : 'Prometió pagar el ' + fc(p.fecha) + ' y no pagó' });
    }
    if (+r.pr === 1 && +r.ve > 0) l.push({ r, monto, o: 2, t: 'Vencido' + (+r.d ? ' · deuda de ' + Math.round(r.d) + ' días' : '') });
  });
  l.sort((a, b) => a.o - b.o || b.monto - a.monto);
  const pr = l.filter(x => x.o < 2), ve = l.filter(x => x.o === 2), n = Math.min(pr.length, Math.max(3, 5 - ve.length)), ver = pr.slice(0, n).concat(ve.slice(0, 5 - n));
  if (!ver.length) return [nada('No hay nadie para reclamar hoy.')];
  return [pr.length ? nada(plural(pr.length, 'cliente prometió', 'clientes prometieron') + ' pagar y todavía ' + (pr.length === 1 ? 'debe.' : 'deben.')) : nada('Los que más deben vencido:'),
    ...ver.map(x => fila(x.r.n, MM(x.monto), x.o === 1 ? 'mal' : '', x.t + (vn[x.r.v] ? ' · ' + vn[x.r.v] : '')))];
}
async function agenda() {
  const l = await vicDelDia(), re = l.filter(x => x.reunion), ta = l.filter(x => !x.reunion), f = ta.filter(x => !x.hecho && !x.atrasada), at = ta.filter(x => !x.hecho && x.atrasada);
  return [
    ...(re.length ? re.map(x => fila('🤝 ' + x.t, x.h || null, x.hecho ? 'ok' : '')) : [nada('Hoy no tenés reuniones cargadas.')]),
    !ta.length ? null : f.length ? nada(`Te ${f.length === 1 ? 'falta 1 tarea' : 'faltan ' + f.length + ' tareas'} de hoy:`) : nada('✓ Hiciste todas las tareas de hoy.'),
    ...f.slice(0, 5).map(x => fila('• ' + x.t, x.h || null)), f.length > 5 ? nada(`y ${f.length - 5} más`) : null,
    at.length ? fila(plural(at.length, 'tarea quedó', 'tareas quedaron') + ' de otros días', null, '', at.slice(0, 3).map(x => x.t).join(', ') + (at.length > 3 ? '…' : '')) : null];
}
async function cambios(hoy) {
  await deudaAlDia();
  const ant = new Date(hoy + 'T12:00'); ant.setDate(ant.getDate() - 35); const des = new Date(hoy + 'T12:00'); des.setDate(des.getDate() - 5);
  const [v, R, log, corte, can] = await Promise.all([sb.from('chess_ventas_dia').select('fecha,empresa,neto,final').gte('fecha', iso(ant)).lt('fecha', hoy), filasDeuda(), cfg('DEUDA_LOG'), sb.from('cob_config').select('valor').eq('clave', 'FECHA_CORTE').maybeSingle(), sb.from('cob_canc').select('fecha,x').gte('fecha', iso(des))]);
  const D = {}, out = []; (v.data || []).forEach(x => { if (+x.empresa > 0) D[x.fecha] = (D[x.fecha] || 0) + (+(+x.empresa === 2 ? x.final : x.neto) || 0); });
  const ds = Object.keys(D).filter(f => D[f] > 0).sort(), u = ds[ds.length - 1], ot = ds.slice(-21, -1), prom = ot.length ? suma(ot, f => D[f]) / ot.length : 0, ayer = new Date(hoy + 'T12:00'); ayer.setDate(ayer.getDate() - 1);
  if (u) { const p = prom ? (D[u] / prom - 1) * 100 : 0; out.push(fila(u === iso(ayer) ? 'Ayer se vendió' : 'El ' + fc(u) + ' se vendió', MM(D[u]), p > 5 ? 'ok' : p < -5 ? 'mal' : '', prom ? Math.abs(p) < 5 ? 'como un día normal' : Math.abs(p).toLocaleString('es-AR', { maximumFractionDigits: 0 }) + '% ' + (p > 0 ? 'más' : 'menos') + ' que un día normal' : '')); }
  const s = suma(R, r => r.s), dia = t => new Date(Date.parse(t) - 3 * 36e5).toISOString().slice(0, 10), a = (Array.isArray(log) ? log : []).filter(x => dia(x.t) < hoy).pop();
  if (s && a && a.s) { const d = s - a.s; out.push(fila(Math.abs(d) < 1e4 ? 'La deuda de clientes sigue igual' : 'La deuda de clientes ' + (d < 0 ? 'bajó' : 'subió'), Math.abs(d) < 1e4 ? null : MM(Math.abs(d)), Math.abs(d) < 1e4 ? '' : d < 0 ? 'ok' : 'mal', `desde el ${fc(dia(a.t))}, ahora ${MM(s)}`)); }
  const c = String((corte.data && corte.data.valor) || '').split('/').reverse().join('-'), cn = (can.data || []).filter(x => x.fecha === c).map(x => x.x || {}), nu = R.filter(r => r.alta && r.alta === c);
  if (cn.length) out.push(fila(plural(cn.length, 'cliente canceló', 'clientes cancelaron') + ' todo', MM(suma(cn, x => x.s)), 'ok'));
  if (nu.length) out.push(fila(plural(nu.length, 'cliente nuevo', 'clientes nuevos') + ' con deuda', MM(suma(nu, r => r.s))));
  return out.length ? out : [nada('Todavía no hay datos de ayer.')];
}

window.tuDia = function(box){
  const d = new Date(), hoy = iso(d), aviso = el('div', {}), oculto = el('div', { style: 'display:none' });
  const cuadro = (ic, t, ir, fn) => {
    const c = el('div', { class: 'td-in' }, nada('Cargando…'));
    Promise.resolve().then(() => fn(hoy)).then(l => c.replaceChildren(...l.filter(Boolean)), e => { console.warn('tu día', t, e); c.replaceChildren(nada('No pude leerlo ahora. Probá recargando la página.')); });
    return el('div', { class: 'td-c' }, el('h4', {}, ic + ' ' + t), c, ir ? el('button', { class: 'td-ir', onclick: ir[1] }, ir[0] + ' →') : null);
  };
  box.replaceChildren(aviso, el('h3', { class: 'td-t' }, d.getHours() < 13 ? '☀️ Tu mañana en un vistazo' : '👀 Tu día en un vistazo'), el('div', { class: 'td-g4' },
    cuadro('💸', 'Se paga hoy', ['Ver todos los pagos', () => document.querySelector('.ini-pagos')?.scrollIntoView({ behavior: 'smooth', block: 'center' })], pagos),
    cuadro('📞', 'A quién reclamarle', ['Ir a Cobranzas', () => mostrar('cobranzas')], reclamos),
    cuadro('📅', 'Reuniones y tareas', ['Ir a mi calendario', () => mostrar('victoria')], agenda),
    cuadro('🔄', 'Qué cambió desde ayer', null, cambios)), oculto);
  // De fondo: deja al día la estimación del mes (aunque no se abra la Proyección) y guarda solo el cierre del mes que terminó.
  // Si se cambia de pantalla antes de terminar, no guarda nada: así no pisa lo que se esté escribiendo.
  (async () => {
    try { const r = await cierreAuto(); if (r && box.isConnected) aviso.replaceChildren(el('button', { class: 'td-av', onclick: () => mostrar('cierre') }, el('span', {}, '🏁 ', el('b', {}, r)), el('span', {}, 'Ver el cierre →'))); } catch (e) { console.warn('cierre', e); }
    try { await deudaAlDia(); if (oculto.isConnected && Date.now() - (window._proyOculta || 0) > 18e5) { window._proyOculta = Date.now(); await verProyeccion(oculto, { oculto: true }); } } catch (e) { console.warn('proyección', e); }
    oculto.replaceChildren();
  })();
};
})();
