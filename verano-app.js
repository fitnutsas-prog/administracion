// Plan Verano: control de los bultos sin cargo (Dolca doypack 160 g al 100%). Solo la jefa.
// Lo entregado sale solo de Chess (plan_verano_chess, sql/plan-verano.sql); a mano se carga únicamente lo que no se facturó.
// La lista de clientes vive en la tabla plan_verano de Supabase, nunca en el repo (es público).
(function(){
const ARTICULO = 850; // Dolca original doypack 160 g (12 unidades). El Suave (851) no entra en el plan
const TOPE_DEF = 180, CLAVE_TOPE = 'PLAN_VERANO_TOPE', INICIO_PLAN = '2027-01-01', FIN_PLAN = '2027-03-31';
const nf = n => (+n || 0).toLocaleString('es-AR', { maximumFractionDigits: 2 });
const M = n => '$\u00a0' + Math.round(+n || 0).toLocaleString('es-AR');
const fc = f => f ? String(f).slice(0, 10).split('-').reverse().slice(0, 2).join('/') : '';
const bl = n => nf(n) + (+n === 1 ? ' bulto' : ' bultos');
const suma = (l, f) => l.reduce((a, x) => a + (+f(x) || 0), 0);
const chip = (t, cls) => el('span', { class: 'pv-chip ' + (cls || '') }, t);
let D = null, filtro = 'todos', abiertos = new Set(), caja = null, trayendo = false, aviso = '';

async function leer() {
  const q = async p => { const r = await p; if (r.error) throw r.error; return r.data || []; };
  const [cli, ent, chess, dias, conf] = await Promise.all([
    q(sb.from('plan_verano').select('*').order('orden')), q(sb.from('plan_verano_ent').select('*').order('fecha')),
    q(sb.from('plan_verano_chess').select('*').eq('id_articulo', ARTICULO).order('fecha')), q(sb.from('plan_verano_dias').select('ts').order('ts', { ascending: false }).limit(1)),
    q(sb.from('cob_config').select('clave,valor').in('clave', [CLAVE_TOPE, 'FECHA_CORTE']))]);
  const C = {}; conf.forEach(x => C[x.clave] = x.valor);
  const claves = [...new Set(cli.flatMap(c => c.claves || []))];
  // si la deuda no se puede leer (o la tabla está vacía) no se da por buena: deuda = null
  let deuda = null;
  try { const hay = await q(sb.from('cob_deuda').select('id').limit(1)); if (hay.length) { deuda = {}; (await q(sb.from('cob_deuda').select('id,r').in('id', claves))).forEach(x => deuda[x.id] = x.r || {}); } } catch (e) { console.warn('deuda', e); }
  return armar({ cli, ent, chess, deuda, tope: +C[CLAVE_TOPE] || TOPE_DEF, corte: C.FECHA_CORTE || '', ts: dias[0] && dias[0].ts });
}
function armar(d) {
  const enLista = new Set(d.cli.map(c => c.cod));
  d.cli.forEach(c => {
    c._ch = d.chess.filter(x => x.cod === c.cod && !x.ignorar); c._ma = d.ent.filter(x => x.cod === c.cod);
    c._ent = suma(c._ch, x => x.bultos) + suma(c._ma, x => x.bultos);
    c._cta = d.deuda ? (c.claves || []).filter(k => d.deuda[k] && +d.deuda[k].s > 0).map(k => ({ k, r: d.deuda[k] })) : [];
    c._s = suma(c._cta, x => x.r.s); c._ve = suma(c._cta, x => x.r.ve);
    c._exige = Math.min(c._s, c._ve); // lo vencido que hay que cobrar antes de mandarle bultos
    c._est = !d.deuda ? 'nose' : c._ve > 0 ? 'vencida' : c._s > 0 ? 'plazo' : 'no';
    // el OK deja de valer si después apareció deuda vencida que no estaba cuando se aprobó
    c._ok = !!c.ok && !(c._est === 'vencida' && !c.ok_deuda);
    c._falta = [!c.desde && 'fecha', !c.surtido && 'surtido', !c.espacio && 'espacio'].filter(Boolean);
    c._usa = Math.max(+c.bultos || 0, c._ent);
  });
  d.fuera = d.chess.filter(x => !enLista.has(x.cod) && !x.ignorar);
  d.entregado = suma(d.cli, c => c._ent) + suma(d.fuera, x => x.bultos);
  d.usado = suma(d.cli, c => c._usa) + suma(d.fuera, x => x.bultos);
  d.queda = d.tope - d.usado;
  d.dia = {}; [...d.chess.filter(x => !x.ignorar), ...d.ent].forEach(x => { const f = String(x.fecha).slice(0, 10); d.dia[f] = (d.dia[f] || 0) + (+x.bultos || 0); });
  return d;
}

async function verVerano(c) {
  caja = el('div', { class: 'pv' }, el('p', { class: 'fuente' }, 'Cargando el Plan Verano…')); c.append(caja);
  const mia = caja;
  try { D = await leer(); } catch (e) {
    caja.replaceChildren(el('div', { class: 'tarjeta' }, el('b', {}, 'No pude abrir el Plan Verano'),
      el('p', { class: 'fuente' }, /plan_verano/.test(e.message || '') ? 'Falta crear las tablas: correr una vez en Supabase el archivo plan-verano.sql.' : (e.message || String(e)))));
    return;
  }
  pintar();
  // en segundo plano: el Excel de deuda más nuevo y, si pasaron más de 2 horas, lo último de Chess
  if (typeof deudaAlDia === 'function') deudaAlDia().then(() => { if (caja === mia && mia.isConnected) refrescar(); }).catch(() => {});
  if (!D.ts || Date.now() - Date.parse(D.ts) > 2 * 36e5) traer();
}
// no se redibuja mientras hay un campo tocado sin guardar
const editando = () => !!(caja && caja.querySelector('[data-sucio]'));
async function refrescar(forzar) {
  if (!caja || !caja.isConnected) return;
  const n = await leer().catch(e => { console.warn('plan verano', e); return null; });
  if (!n || (!forzar && editando())) return;
  D = n; pintar();
}
async function traer() {
  if (trayendo) return; trayendo = true; aviso = 'Consultando Chess…'; pintarPie();
  const r = await sb.rpc('plan_verano_chess_actualizar').then(x => x, e => ({ error: e }));
  trayendo = false; aviso = r.error ? '⚠ No pude consultar Chess (' + (r.error.message || r.error) + '). Lo entregado puede estar atrasado.' : '';
  await refrescar(); pintarPie();
}
function pintarPie() {
  const p = caja && caja.querySelector('.pv-pie'); if (!p) return;
  const t = D.ts ? new Date(D.ts).toLocaleString('es-AR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
  p.replaceChildren(el('span', { class: 'fuente' }, aviso || (t ? 'Entregas leídas de Chess el ' + t : iso(new Date()) < INICIO_PLAN ? 'Las entregas se leen de Chess desde el 1/1' : 'Todavía no se consultó Chess') + (D.corte ? ' · deuda al ' + D.corte : '')),
    el('button', { class: 'sec mini', disabled: trayendo, onclick: traer }, '↻ Actualizar'));
}
// Control diario: lo vendido hoy contra el día hábil anterior y, plegado, cada día de enero a marzo con lo que iba quedando
function hoyYayer(d) {
  const h = new Date(), a = new Date(h); do a.setDate(a.getDate() - 1); while (a.getDay() === 0 || a.getDay() === 6);
  return { hoy: d.dia[iso(h)] || 0, ant: d.dia[iso(a)] || 0, fa: iso(a), arranco: iso(h) >= INICIO_PLAN };
}
const contra = x => x.hoy === x.ant ? 'igual que el ' + fc(x.fa) : `${nf(Math.abs(x.hoy - x.ant))} ${x.hoy > x.ant ? 'más' : 'menos'} que el ${fc(x.fa)} (${nf(x.ant)})`;
function diario() {
  const x = hoyYayer(D), resta = D.tope - D.entregado;
  if (!x.arranco && !D.entregado) return el('div', { class: 'tarjeta pv-dia' }, el('b', {}, '📆 Día a día'), el('p', {}, 'El conteo diario arranca el 1/1 y va hasta el 31/3.'));
  const h = iso(new Date()), filas = []; let ac = 0, primero = Object.keys(D.dia).sort()[0] || INICIO_PLAN; if (primero > INICIO_PLAN) primero = INICIO_PLAN;
  for (const d = new Date(primero + 'T12:00'); iso(d) <= h && (iso(d) <= FIN_PLAN || D.dia[iso(d)]); d.setDate(d.getDate() + 1)) {
    const f = iso(d), n = D.dia[f] || 0; ac += n; if (n || (d.getDay() > 0 && d.getDay() < 6)) filas.push([f, n, ac]);
  }
  const mes = {}; Object.keys(D.dia).forEach(f => { mes[f.slice(0, 7)] = (mes[f.slice(0, 7)] || 0) + D.dia[f]; });
  return el('div', { class: 'tarjeta pv-dia' }, el('b', {}, '📆 Día a día'),
    el('p', {}, `Hoy ${x.hoy === 1 ? 'salió' : 'salieron'} ${bl(x.hoy)}, ${contra(x)}. Van ${nf(D.entregado)} de ${nf(D.tope)} y ${resta < 0 ? 'nos pasamos por ' + nf(-resta) : 'quedan ' + nf(resta) + ' sin entregar'}.`),
    el('details', {}, el('summary', {}, 'Ver cada día'), el('p', { class: 'fuente' }, Object.keys(mes).sort().map(m => new Date(m + '-15T12:00').toLocaleDateString('es-AR', { month: 'long' }).replace(/^./, c => c.toUpperCase()) + ': ' + bl(mes[m])).join(' · ')),
      el('table', { class: 'pv-tb' }, el('thead', {}, el('tr', {}, ['Día', 'Vendidos', 'Van', 'Quedan'].map(t => el('th', {}, t)))), el('tbody', {}, filas.reverse().map(([f, n, a]) => el('tr', { class: n ? '' : 'cero' }, [fc(f), nf(n), nf(a), nf(D.tope - a)].map(t => el('td', {}, t))))))));
}
// Indicador chico del Inicio
window.veranoKpi = async function (lugar, tarj) {
  if (iso(new Date()) > '2027-04-07') return lugar.remove();
  try {
    const d = await leer(); if (!d.cli.length) return lugar.remove();
    const x = hoyYayer(d), resta = d.tope - d.entregado;
    lugar.replaceWith(tarj('☀️', 'Plan Verano', resta < 0 ? 'Pasados ' + nf(-resta) : 'Quedan ' + nf(resta), `de ${bl(d.tope)} sin cargo · ` + (x.arranco ? `hoy ${bl(x.hoy)}, ${contra(x)}` : 'el conteo arranca el 1/1') + (d.fuera.length ? ` · ⛔ ${bl(suma(d.fuera, q => q.bultos))} fuera de la lista` : ''), resta < 0 || d.fuera.length ? 'mal' : '', 'verano'));
  } catch (e) { console.warn('plan verano', e); lugar.remove(); } // si todavía no se creó la tabla, no se muestra
};
const guardar = async (cod, x) => { const r = await sb.from('plan_verano').update(Object.assign({ ts: new Date().toISOString() }, x)).eq('cod', cod).select('cod'); if (r.error || !(r.data || []).length) { alert('No se pudo guardar: ' + (r.error ? r.error.message : 'sin permiso')); return false; } return true; };

function resumen() {
  const pc = n => Math.max(0, Math.min(100, 100 * n / D.tope)), pend = Math.max(0, D.usado - D.entregado);
  const cls = D.queda < 0 ? 'mal' : D.queda <= D.tope * 0.1 ? 'ojo' : '';
  return el('div', { class: 'tarjeta pv-res ' + cls },
    el('div', { class: 'pv-n' }, [['Entregados', D.entregado], ['Asignados sin entregar', pend], [D.queda < 0 ? 'Pasados del tope' : 'Quedan para asignar', Math.abs(D.queda), 'q']].map(([t, n, k]) => el('div', { class: k || '' }, el('b', {}, nf(n)), el('span', {}, t)))),
    el('div', { class: 'pv-bar' }, el('i', { class: 'e', style: 'width:' + pc(D.entregado) + '%' }), el('i', { class: 'a', style: 'width:' + Math.min(100 - pc(D.entregado), pc(pend)) + '%' })),
    el('p', { class: 'fuente' }, 'Tope: ' + bl(D.tope) + ' de Dolca original doypack 160 g sin cargo. ', el('a', { href: '#', onclick: async e => {
      e.preventDefault(); const v = prompt('¿Cuántos bultos hay en total para el plan?', D.tope); if (v == null) return;
      const n = Number(v.replace(',', '.')); if (!(n > 0)) return alert('Poné un número mayor que cero.');
      const r = await sb.from('cob_config').upsert({ clave: CLAVE_TOPE, valor: String(n) }); if (r.error) return alert('No se pudo guardar: ' + r.error.message); refrescar(true);
    } }, 'Cambiar tope')),
    D.queda < 0 ? el('p', { class: 'pv-al mal' }, `⛔ Nos pasamos del tope por ${bl(-D.queda)}.`) : cls === 'ojo' ? el('p', { class: 'pv-al ojo' }, D.queda ? `⚠️ Quedan solo ${bl(D.queda)} para asignar.` : '⚠️ Ya está todo asignado: no quedan bultos.') : null);
}
function alertas() {
  const a = [];
  if (!D.deuda) a.push(['mal', 'No pude leer la deuda: antes de dar un OK, revisala en Cobranzas.']);
  D.cli.forEach(c => {
    if (c._ent > 0 && !c._ok) a.push(['mal', `${c.nombre}: ya recibió ${bl(c._ent)} y no tiene el OK vigente.`]);
    else if (c._ent > (+c.bultos || 0)) a.push(['mal', `${c.nombre}: recibió ${bl(c._ent)} y tenía ${nf(c.bultos)} asignados.`]);
    else if (c._est === 'vencida' && c._ok && c._usa > 0) a.push(['mal', `${corto(c)}: tiene ${bl(c._usa)} del plan y todavía debe ${M(c._exige)} vencido. Hay que exigirle el pago.`]);
    else if (c.ok && !c._ok) a.push(['ojo', `${c.nombre}: tenía el OK, pero ahora tiene deuda vencida. Hay que volver a aprobarlo.`]);
  });
  const fuera = D.fuera.map(x => el('div', { class: 'pv-al mal' }, el('span', {}, `⛔ Fuera de la lista: ${x.cliente || 'cliente'} (N° ${x.cod}), ${bl(x.bultos)} al 100% el ${fc(x.fecha)} · ${x.articulo || ''} · ${x.doc}`),
    el('button', { class: 'sec mini', onclick: async e => { if (!confirm('¿Este sin cargo es de otra promoción? Deja de contar para el tope del Plan Verano.')) return; e.target.disabled = true;
      const r = await sb.from('plan_verano_chess').update({ ignorar: true }).match({ fecha: x.fecha, empresa: x.empresa, doc: x.doc, id_articulo: x.id_articulo }); if (r.error) { e.target.disabled = false; return alert('No se pudo guardar: ' + r.error.message); } refrescar(true); } }, 'No es del plan')));
  return a.length || fuera.length ? el('div', { class: 'pv-als' }, fuera, a.map(([k, t]) => el('p', { class: 'pv-al ' + k }, (k === 'mal' ? '⛔ ' : '⚠️ ') + t))) : null;
}
// Cliente con deuda vencida: se le exige el pago para mandarle los bultos
const corto = c => c.nombre.replace(/\s*\(.*\)$/, '');
const reclamo = c => `Hola! ¿Cómo estás? Tenemos preparada para ${corto(c)} la acción de verano, con bultos de Dolca sin cargo. Para poder enviarlos necesitamos que primero se cancele el saldo vencido de ${M(c._exige)}. ¿Qué día lo podemos coordinar? ¡Gracias! FitNut`;
function listaReclamo() {
  const v = new Set(), l = D.cli.filter(c => c._est === 'vencida').sort((a, b) => b._exige - a._exige).filter(c => { const k = c._cta.map(x => x.k).join(); if (v.has(k)) return false; v.add(k); return true; });
  return 'Plan Verano: para recibir los bultos sin cargo, primero tienen que pagar lo vencido:\n' + l.map(c => `• ${corto(c)}: ${M(c._exige)}`).join('\n');
}
const copiar = f => async e => { const b = e.target, t = b.textContent; try { await navigator.clipboard.writeText(f()); b.textContent = '✓ Copiado'; } catch (_) { prompt('Copiá el texto:', f()); } setTimeout(() => { b.textContent = t; }, 1800); };
const FILTROS = [['todos', 'Todos', () => true], ['deuda', 'Con deuda vencida', c => c._est === 'vencida'], ['sinok', 'Falta el OK', c => !c._ok], ['pactar', 'Falta pactar', c => c._ok && c._falta.length > 0], ['entregar', 'Falta entregar', c => c.bultos > c._ent]];
function pintar() {
  const f = (FILTROS.find(x => x[0] === filtro) || FILTROS[0])[2], l = D.cli.filter(f);
  caja.replaceChildren(...[resumen(), alertas(), diario(),
    el('div', { class: 'pv-fil' }, FILTROS.map(([k, t, fn]) => el('button', { class: k === filtro ? '' : 'sec', onclick: () => { filtro = k; pintar(); } }, `${t} (${D.cli.filter(fn).length})`))),
    filtro === 'deuda' && l.length ? el('div', { class: 'pv-ok' }, el('span', {}, 'Tienen que pagar lo vencido para recibir los bultos.'), el('button', { class: 'sec', onclick: copiar(listaReclamo) }, '📋 Copiar la lista para Mati y Javier')) : null,
    el('div', { class: 'pv-l' }, l.length ? l.map(fila) : el('p', { class: 'fuente' }, D.cli.length ? 'Ningún cliente en este grupo.' : 'Todavía no está cargada la lista de clientes.')),
    el('div', { class: 'pv-pie' })].filter(Boolean));
  pintarPie();
}
function chipsDe(c) {
  return [c._est === 'vencida' ? chip('Exigir pago: ' + M(c._exige), 'mal') : c._est === 'plazo' ? chip('Debe ' + M(c._s) + ', sin vencer', 'ojo') : c._est === 'nose' ? chip('Deuda sin leer', 'ojo') : null,
    c._ok ? chip('✓ OK Administración', 'ok') : chip(c.ok ? 'Volver a aprobar' : 'Falta el OK'),
    c._ok && c._falta.length ? chip('Falta pactar ' + c._falta.join(', ')) : null].filter(Boolean);
}
function fila(c) {
  const d = el('details', { class: 'pv-c ' + (c._est === 'vencida' ? 'mal' : c._ok ? 'ok' : ''), open: abiertos.has(c.cod) },
    el('summary', {}, el('div', { class: 'pv-t' }, el('b', {}, c.nombre), el('small', {}, `N° ${c.cod} · ${c.accion || ''}${c.lugar ? ' · ' + c.lugar : ''}`), el('div', { class: 'pv-chs' }, chipsDe(c))),
      el('div', { class: 'pv-b' + (c._ent > (+c.bultos || 0) ? ' mal' : '') }, el('b', {}, nf(c._ent) + ' / ' + nf(c.bultos)), el('small', {}, 'entregados / asignados'))));
  let hecho = false;
  const llenar = () => { if (!hecho) { hecho = true; d.append(detalle(c)); } };
  if (d.open) llenar();
  d.addEventListener('toggle', () => { if (d.open) { abiertos.add(c.cod); llenar(); } else abiertos.delete(c.cod); });
  return d;
}
function detalle(c) {
  const campo = (t, n) => el('label', { class: 'pv-f' }, t, n);
  const inp = (k, a) => { const n = el('input', Object.assign({ value: c[k] == null ? '' : c[k] }, a)); n.oninput = () => { n.dataset.sucio = '1'; }; return n; };
  const I = { desde: inp('desde', { type: 'date' }), hasta: inp('hasta', { type: 'date' }), surtido: inp('surtido', { placeholder: 'Qué productos van' }), espacio: inp('espacio', { placeholder: 'Qué lugar y de qué tamaño' }),
    bultos: inp('bultos', { type: 'number', min: 0, step: 'any', disabled: !c._ok }), autoejec: inp('autoejec', { placeholder: 'Ej. 20 bolsas y 10 cuadernos' }), nota: inp('nota', { placeholder: 'Nota (opcional)' }) };
  const err = el('p', { class: 'error' });
  const darOk = async e => {
    const v = c._est === 'vencida';
    if (v && !confirm(`${c.nombre} debe ${M(c._s)} y tiene ${M(c._ve)} vencido.\nPrimero hay que exigirle el pago: los bultos se mandan cuando paga.\n\n¿Aprobar igual, como excepción?`)) return;
    if (c._est === 'nose' && !confirm('No pude leer la deuda de este cliente. ¿Aprobar igual?')) return;
    e.target.disabled = true;
    if (await guardar(c.cod, { ok: true, ok_por: (perfil && perfil.nombre) || '', ok_fecha: iso(new Date()), ok_deuda: v })) refrescar(true); else e.target.disabled = false;
  };
  const sacarOk = async e => { if (!confirm(`¿Sacarle el OK a ${c.nombre}?` + (c.bultos > 0 ? ' Los bultos asignados que no se entregaron quedan libres.' : ''))) return; e.target.disabled = true;
    if (await guardar(c.cod, { ok: false, ok_deuda: false, ok_por: null, ok_fecha: null, bultos: 0 })) refrescar(true); else e.target.disabled = false; };
  const grabar = async e => {
    err.textContent = '';
    const b = I.bultos.value === '' ? 0 : Number(I.bultos.value), x = {};
    if (!(b >= 0)) { err.textContent = 'Los bultos tienen que ser un número.'; return; }
    if (I.desde.value && I.hasta.value && I.hasta.value < I.desde.value) { err.textContent = 'La fecha "hasta" es anterior a la fecha en que se arma.'; return; }
    e.target.disabled = true;
    try {
      if (b !== +c.bultos) { // se mira el tope con lo último guardado, no con lo que había al abrir
        const n = await leer(), yo = n.cli.find(q => q.cod === c.cod), libre = n.queda + yo._usa;
        if (b > +yo.bultos && !yo._ok) { err.textContent = 'Primero hace falta el OK de Administración.'; return; }
        if (b > +yo.bultos && b > libre) { err.textContent = `No alcanza: para este cliente se pueden asignar hasta ${bl(Math.max(0, libre))}.`; return; }
        x.bultos = b;
      }
      ['desde', 'hasta', 'surtido', 'espacio', 'autoejec', 'nota'].forEach(k => { x[k] = I[k].value.trim() || null; });
      if (await guardar(c.cod, x)) await refrescar(true);
    } catch (er) { err.textContent = 'No se pudo guardar: ' + (er.message || er); } finally { e.target.disabled = false; }
  };
  const eF = el('input', { type: 'date', value: iso(new Date()) }), eB = el('input', { type: 'number', min: 0, step: 'any', placeholder: 'Bultos' }), eN = el('input', { placeholder: 'Nota (opcional)' });
  const cargarEnt = async e => {
    const b = Number(eB.value); if (!(b > 0) || !eF.value) return alert('Poné la fecha y los bultos.');
    e.target.disabled = true;
    try {
      const n = await leer(), yo = n.cli.find(q => q.cod === c.cod), av = [];
      if (yo._est === 'vencida') av.push(`debe ${M(yo._exige)} vencido y hay que cobrarlo antes`); if (!yo._ok) av.push('no tiene el OK de Administración vigente'); if (yo._ent + b > +yo.bultos) av.push(`quedaría con ${nf(yo._ent + b)} entregados y ${nf(yo.bultos)} asignados`);
      if (n.usado - yo._usa + Math.max(+yo.bultos, yo._ent + b) > n.tope) av.push('se pasa el tope de ' + bl(n.tope));
      if (av.length && !confirm(`⚠️ Ojo con ${c.nombre}: ${av.join('; ')}.\n\n¿Cargar la entrega igual?`)) return;
      const r = await sb.from('plan_verano_ent').insert({ cod: c.cod, fecha: eF.value, bultos: b, nota: eN.value.trim() || null, por: (perfil && perfil.nombre) || '' });
      if (r.error) return alert('No se pudo guardar: ' + r.error.message);
      await refrescar(true);
    } catch (er) { alert('No se pudo guardar: ' + (er.message || er)); } finally { e.target.disabled = false; }
  };
  const borrar = x => async e => { if (!confirm(`¿Borrar la entrega de ${bl(x.bultos)} del ${fc(x.fecha)}?`)) return; e.target.disabled = true; const r = await sb.from('plan_verano_ent').delete().eq('id', x.id); if (r.error) { e.target.disabled = false; return alert('No se pudo borrar: ' + r.error.message); } refrescar(true); };
  const ents = [...c._ch.map(x => ({ x, f: x.fecha, t: `${x.doc} · ${x.articulo || ''}`, o: 'Chess' })), ...c._ma.map(x => ({ x, f: x.fecha, t: x.nota || '', o: 'a mano' }))].sort((a, b) => a.f < b.f ? -1 : 1);
  return el('div', { class: 'pv-d' },
    c._cta.length ? el('p', { class: 'pv-al ' + (c._est === 'vencida' ? 'mal' : 'ojo') }, c._cta.map(({ k, r }) => `${k.startsWith('CJ') ? 'Cuenta conjunta ' + k : k === 'CL-' + c.cod ? 'Cuenta ' + k : 'Otra cuenta del mismo titular ' + k}: debe ${M(r.s)}` + (+r.ve > 0 ? `, vencido ${M(r.ve)}` : ', todo sin vencer')).join(' · ')) : null,
    c._est === 'vencida' ? el('div', { class: 'pv-ok' }, el('span', {}, `Para mandarle bultos tiene que pagar ${M(c._exige)}.`), el('button', { class: 'sec', onclick: copiar(() => reclamo(c)) }, '📋 Copiar el reclamo')) : null,
    el('div', { class: 'pv-ok' }, c._ok ? [el('span', {}, `✓ Aprobado${c.ok_por ? ' por ' + c.ok_por : ''}${c.ok_fecha ? ' el ' + fc(c.ok_fecha) : ''}${c.ok_deuda ? ' (con deuda)' : ''}`), el('button', { class: 'sec mini', onclick: sacarOk }, 'Sacar el OK')]
      : [el('span', {}, 'Sin el OK de Administración no se pueden asignar bultos.'), el('button', { onclick: darOk }, 'Dar el OK')]),
    el('div', { class: 'pv-g' }, campo('Se arma el', I.desde), campo('Queda hasta', I.hasta), campo('Surtido pactado', I.surtido), campo('Espacio pactado', I.espacio), campo('Bultos sin cargo asignados', I.bultos), campo('Autoejecutables', I.autoejec), campo('Nota', I.nota)),
    err, el('button', { onclick: grabar }, 'Guardar'),
    el('div', { class: 'pv-e' }, el('b', {}, 'Entregas'), ents.length ? ents.map(({ x, f, t, o }) => el('div', { class: 'pv-ef' }, el('span', {}, `${fc(f)} · ${bl(x.bultos)} · ${o}${t ? ' · ' + t : ''}`), o === 'a mano' ? el('button', { class: 'sec mini', onclick: borrar(x) }, 'Borrar') : null)) : el('p', { class: 'fuente' }, 'Todavía nada. Lo que se factura en Chess al 100% aparece solo.')),
    el('details', { class: 'pv-m' }, el('summary', {}, 'Cargar una entrega a mano (solo si no salió por Chess)'), el('div', { class: 'form-linea' }, eF, eB, eN, el('button', { class: 'sec', onclick: cargarEnt }, 'Cargar entrega'))));
}
window.verVerano = verVerano;
})();
