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
// una fila que se toca y se abre con el detalle; `carga` puede ser una lista ya armada o una función que la busca recién al abrir
const abre = (f, carga) => {
  const c = el('div', { class: 'td-de' }), d = el('details', { class: 'td-d' }, el('summary', {}, f), c); let listo = false;
  d.addEventListener('toggle', async () => { if (!d.open || listo) return; listo = true; c.replaceChildren(nada('Cargando…')); try { c.replaceChildren(...(typeof carga === 'function' ? await carga() : carga).filter(Boolean)); } catch (e) { listo = false; console.warn('detalle', e); c.replaceChildren(nada('No pude traer el detalle. Cerralo y volvé a abrirlo.')); } });
  return d;
};
const tit = t => el('p', { class: 'td-st' }, t);
const dif = (a, b) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
const nada = t => el('p', { class: 'td-n' }, t);

async function pagos(hoy) {
  const d = nombrarPagos(await cfg('FLUJO_PENDIENTES')); if (!d) return [nada('Todavía no llegó el flujo de caja.')];
  const l = (d.pendientes || []).filter(p => p.monto && p.fecha).sort((a, b) => a.fecha < b.fecha ? -1 : 1);
  const nom = p => { const pr = ((p.detalle || [])[0] || {}).proveedor || '', c = String(p.concepto).replace(/\s*\(?\d+\/\d+\)?$/, '').replace(/^Pago /, ''); return /CR[EÉ]DITO/i.test(c) && pr ? 'Nota de crédito ' + pr.replace(' A&B', '') : c; };
  const h = l.filter(p => p.fecha === hoy), v = l.filter(p => p.fecha < hoy), s = l.filter(p => p.fecha > hoy);
  if (!l.length) return [nada('No hay pagos sin marcar en el flujo de caja.')];
  // a la vista va un renglón por proveedor; al tocarlo se abre cada vencimiento con sus comprobantes
  const pago = p => {
    const n = dif(p.fecha, hoy), nc = p.monto < 0, x = (p.detalle || []).filter(d => d.doc);
    return el('div', { class: 'td-f td-p' + (n > 0 ? nc ? ' ok' : ' mal' : '') }, el('span', {}, nom(p)), el('b', {}, M(p.monto)), el('div', { class: 'td-pie' },
      el('em', { class: 'td-v' + (n > 0 && !nc ? ' mal' : '') }, n > 0 ? `${nc ? 'Se descontaba' : 'Venció'} el ${fc(p.fecha)}` : n ? 'Vence el ' + fc(p.fecha) : 'Vence hoy'),
      ...x.map(d => el('small', { class: 'td-doc' }, el('span', {}, d.doc), d.monto != null && x.length > 1 ? el('span', {}, M(d.monto)) : null))));
  };
  const grupos = (ps, venc) => {
    const g = {}; ps.forEach(p => { const k = nom(p).replace(/^Nota de crédito /, ''); (g[k] = g[k] || []).push(p); });
    return Object.entries(g).map(([k, q]) => ({ k, q, m: suma(q, p => p.monto), f: (q.find(p => p.monto > 0) || q[0]).fecha })).sort((x, y) => y.m - x.m)
      .map(x => { const n = dif(x.f, hoy); return abre(fila(x.k, MM(x.m), venc && x.m > 0 ? 'mal' : '', venc ? `desde el ${fc(x.f)}, hace ${plural(n, 'día', 'días')}` : ''), x.q.map(pago)); });
  };
  const pr = s[0] && s.filter(p => p.fecha === s[0].fecha), ya = h.concat(v);
  return [
    ya.length ? el('p', { class: 'td-g' }, M(suma(ya, p => p.monto))) : null, ya.length ? nada('para pagar ya') : null,
    h.length ? tit('Vence hoy') : nada('Hoy no vence ningún pago.'), ...grupos(h),
    v.length ? el('p', { class: 'td-st td-ve' }, el('span', {}, 'Venció antes y no se pagó'), el('b', {}, MM(suma(v, p => p.monto)))) : null, ...grupos(v, true),
    pr ? el('div', { class: 'td-sg' }, abre(fila('Lo que viene', MM(suma(s, p => p.monto)), '', `el próximo, el ${fc(pr[0].fecha)}: ${MM(suma(pr, p => p.monto))}`), s.map(pago))) : null];
}
async function reclamos(hoy) {
  await deudaAlDia();
  const [R, G, C, V, MG] = await Promise.all([filasDeuda(), todas('cob_gest', 'id,g'), todas('cob_mati', 'id,m').catch(() => []), sb.from('cob_vend').select('k,n').then(r => r.data || [], () => []), sb.from('mati_gest').select('k').eq('dec', 'incob').then(r => r.data || [], () => [])]);
  const g = {}, m = {}, vn = {}; G.forEach(x => g[x.id] = x.g || {}); MG.forEach(x => { const a = g[x.k] = g[x.k] || {}; if (a.incob !== 'no') a.incob = 'si'; }); C.forEach(x => m[x.id] = x.m || {}); V.forEach(x => vn[x.k] = x.n);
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
// Detalle de un día de venta: blanco y demo, los días anteriores y qué se vendió más
async function ventaDel(f, V, D, ds, prom) {
  const e = n => suma(V.filter(x => x.fecha === f && +x.empresa === n), x => n === 2 ? x.final : x.neto), A = [];
  for (let i = 0; ; i += 1000) { const r = await sb.from('chess_ventas_art').select('id_articulo,empresa,articulo,proveedor,neto,final,kilos').eq('fecha', f).gt('id_articulo', 0).order('id_articulo').order('empresa').range(i, i + 999); if (r.error) throw r.error; A.push(...(r.data || [])); if ((r.data || []).length < 1000) break; }
  const junta = k => { const o = {}; A.forEach(x => { const n = x[k] || 'Sin nombre', y = o[n] = o[n] || { n, m: 0, k: 0 }; y.m += +(+x.empresa === 2 ? x.final : x.neto) || 0; y.k += +x.kilos || 0; }); return Object.values(o).filter(x => x.m > 0).sort((a, b) => b.m - a.m); };
  const pv = junta('proveedor'), ar = junta('articulo'), kg = suma(A, x => x.kilos), K = x => Math.round(x).toLocaleString('es-AR') + ' kg', i = ds.indexOf(f);
  return [fila('Blanco', M(e(1)), '', 'sin IVA'), fila('Demo', M(e(2)), '', 'con IVA'), kg ? fila('Kilos', K(kg)) : null, prom ? fila('Un día normal', MM(prom), '', 'promedio de los últimos 20 días con venta') : null,
    pv.length ? tit('Por proveedor') : null, ...pv.slice(0, 4).map(x => fila(x.n, MM(x.m), '', x.k ? K(x.k) : '')),
    ar.length ? tit('Lo que más se vendió') : null, ...ar.slice(0, 6).map(x => fila(x.n, MM(x.m), '', x.k ? K(x.k) : '')),
    i > 0 ? tit('Los días anteriores') : null, ...ds.slice(Math.max(0, i - 4), i).reverse().map(x => fila(new Date(x + 'T12:00').toLocaleDateString('es-AR', { weekday: 'long' }) + ' ' + fc(x), MM(D[x])))];
}
async function cambios(hoy) {
  await deudaAlDia();
  const ant = new Date(hoy + 'T12:00'); ant.setDate(ant.getDate() - 35); const des = new Date(hoy + 'T12:00'); des.setDate(des.getDate() - 5);
  const [v, R, log, corte, can, vs] = await Promise.all([sb.from('chess_ventas_dia').select('fecha,empresa,neto,final').gte('fecha', iso(ant)).lt('fecha', hoy), filasDeuda(), cfg('DEUDA_LOG'), sb.from('cob_config').select('valor').eq('clave', 'FECHA_CORTE').maybeSingle(), sb.from('cob_canc').select('fecha,x').gte('fecha', iso(des)), sb.from('cob_vend').select('k,n').then(r => r.data || [], () => [])]);
  const vn = {}; vs.forEach(x => vn[x.k] = x.n);
  const cli = (n, v, m, cls, extra) => fila(n || 'Sin nombre', M(m), cls, [vn[v], extra].filter(Boolean).join(' · '));
  const D = {}, out = []; (v.data || []).forEach(x => { if (+x.empresa > 0) D[x.fecha] = (D[x.fecha] || 0) + (+(+x.empresa === 2 ? x.final : x.neto) || 0); });
  const ds = Object.keys(D).filter(f => D[f] > 0).sort(), u = ds[ds.length - 1], ot = ds.slice(-21, -1), prom = ot.length ? suma(ot, f => D[f]) / ot.length : 0, ayer = new Date(hoy + 'T12:00'); ayer.setDate(ayer.getDate() - 1);
  if (u) { const p = prom ? (D[u] / prom - 1) * 100 : 0; out.push(abre(fila(u === iso(ayer) ? 'Ayer se vendió' : 'El ' + fc(u) + ' se vendió', MM(D[u]), p > 5 ? 'ok' : p < -5 ? 'mal' : '', prom ? Math.abs(p) < 5 ? 'como un día normal' : Math.abs(p).toLocaleString('es-AR', { maximumFractionDigits: 0 }) + '% ' + (p > 0 ? 'más' : 'menos') + ' que un día normal' : ''), () => ventaDel(u, v.data || [], D, ds, prom))); }
  const s = suma(R, r => r.s), dia = t => new Date(Date.parse(t) - 3 * 36e5).toISOString().slice(0, 10), a = (Array.isArray(log) ? log : []).filter(x => dia(x.t) < hoy).pop();
  if (s && a && a.s) { const d = s - a.s; const mov = R.filter(r => r.sAnt != null && Math.abs(r.s - r.sAnt) >= 1), su = mov.filter(r => r.s > r.sAnt).sort((x, y) => (y.s - y.sAnt) - (x.s - x.sAnt)), ba = mov.filter(r => r.s < r.sAnt).map(r => ({ n: r.n, v: r.v, m: r.sAnt - r.s, e: 'le quedan ' + M(r.s) })), fA = (mov[0] || {}).fAnt;
    const cc = String((corte.data && corte.data.valor) || '').split('/').reverse().join('-'); (can.data || []).filter(x => x.fecha === cc).forEach(x => ba.push({ n: (x.x || {}).n, v: (x.x || {}).v, m: +(x.x || {}).s || 0, e: 'canceló todo' })); ba.sort((x, y) => y.m - x.m);
    const tS = suma(su, r => r.s - r.sAnt), tB = suma(ba, x => x.m), f = fila(Math.abs(d) < 1e4 ? 'La deuda de clientes sigue igual' : 'La deuda de clientes ' + (d < 0 ? 'bajó' : 'subió'), Math.abs(d) < 1e4 ? null : MM(Math.abs(d)), Math.abs(d) < 1e4 ? '' : d < 0 ? 'ok' : 'mal', `desde el ${fc(dia(a.t))}, ahora ${MM(s)}`);
    out.push(su.length || ba.length ? abre(f, () => [nada(`Comparado con el Excel de deuda ${fA ? 'del ' + fc(fA) : 'anterior'}: se sumaron ${MM(tS)} y se pagaron ${MM(tB)}.`),
      su.length ? tit(`Deben más · ${plural(su.length, 'cliente', 'clientes')}`) : null, su.length ? el('div', { class: 'td-l' }, ...su.slice(0, 15).map(r => cli(r.n, r.v, r.s - r.sAnt, 'mal', r.sAnt ? 'ahora debe ' + M(r.s) : 'no debía nada'))) : null, su.length > 15 ? nada(`y ${su.length - 15} más por ${MM(suma(su.slice(15), r => r.s - r.sAnt))}`) : null,
      ba.length ? tit(`Pagaron · ${plural(ba.length, 'cliente', 'clientes')}`) : null, ba.length ? el('div', { class: 'td-l' }, ...ba.slice(0, 15).map(x => cli(x.n, x.v, x.m, 'ok', x.e))) : null, ba.length > 15 ? nada(`y ${ba.length - 15} más por ${MM(suma(ba.slice(15), x => x.m))}`) : null]) : f); }
  const c = String((corte.data && corte.data.valor) || '').split('/').reverse().join('-'), cn = (can.data || []).filter(x => x.fecha === c).map(x => x.x || {}), nu = R.filter(r => r.alta && r.alta === c);
  if (cn.length) out.push(abre(fila(plural(cn.length, 'cliente canceló', 'clientes cancelaron') + ' todo', MM(suma(cn, x => x.s)), 'ok'), () => [nada('Tenían deuda en el Excel anterior y ya no deben nada.'), el('div', { class: 'td-l' }, ...cn.slice().sort((x, y) => y.s - x.s).map(x => cli(x.n, x.v, x.s, 'ok')))]));
  if (nu.length) out.push(abre(fila(plural(nu.length, 'cliente nuevo', 'clientes nuevos') + ' con deuda', MM(suma(nu, r => r.s))), () => [nada('No debían nada en el Excel anterior y ahora sí.'), el('div', { class: 'td-l' }, ...nu.slice().sort((x, y) => y.s - x.s).map(r => cli(r.n, r.v, r.s, '', +r.ve > 0 ? 'vencido ' + M(r.ve) : 'todavía no vence')))]));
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
    cuadro('💸', 'Lo que debemos pagar', ['Ver los pagos por mes', () => document.querySelector('.ini-pagos')?.scrollIntoView({ behavior: 'smooth', block: 'center' })], pagos),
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
