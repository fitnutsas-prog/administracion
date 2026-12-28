// Objetivos del mes del Calendario de Juan, con avance registrado.
// Dos tipos: "numero" (ej. cuentas corrientes bajadas: meta, llevamos X, faltan Y) y "pasos" (una lista que se va tildando).
// Todo queda guardado en la tabla cal_objetivos con el historial de cada avance (fecha, cuánto, nota, quién).
(function(){
const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const fAR = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[3] + '/' + m[2] : ''; };
const quien = () => (typeof perfil !== 'undefined' && perfil && perfil.nombre) || '';
function habilesRestantes(desde){
  const fin = new Date(desde.getFullYear(), desde.getMonth() + 1, 0); let n = 0;
  for (const d = new Date(desde); d <= fin; d.setDate(d.getDate() + 1)) { const w = d.getDay(); if (w >= 1 && w <= 5) n++; }
  return n;
}
function frase(p, falta, unidad, rest, ritmo){
  if (p >= 100) return '🎉 ¡Objetivo cumplido! Esto se festeja.';
  if (p === 0) return '🚀 Todavía no empezamos: el primer avance es el más importante.';
  if (p < 25) return '💪 Ya arrancamos. Cada avance suma.';
  if (p < 50) return '🔥 Vamos agarrando ritmo, ¡no aflojemos!';
  if (p < 75) return '⭐ Más de la mitad hecha. Seguimos.';
  return '🏁 ¡Ya casi! Un último empujón.';
}
const hoyIso = () => (typeof iso === 'function' ? iso(new Date()) : new Date().toISOString().slice(0, 10));


// Objetivo automático: bajar la deuda total de cuentas corrientes hasta la meta. Sale solo de Cobranzas por Vendedor (cob_hist y META_TOTAL).
const fM = n => '$ ' + (Math.abs(n) >= 1e6 ? nf.format(Math.round(Math.abs(n) / 1e5) / 10) + ' M' : Math.round(Math.abs(n)).toLocaleString('es-AR'));
// Un objetivo cargado a mano sobre la deuda en pesos (ej. "Bajar cuentas corrientes", 140.000.000) también se calcula solo:
// la meta es la deuda a la que se quiere llegar, y "actual" (opcional) es la deuda con la que arrancó el mes.
const sinTilde = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
const esDeuda = o => o.tipo === 'numero' && Number(o.meta) >= 1e6 && /deuda|cuentas? corrientes?|cta.? ?c(te|orriente)/.test(sinTilde(o.titulo));
async function serieDeuda(mes, ref){
  const antes = new Date(ref.getFullYear(), ref.getMonth() - 1, 1);
  const desde = antes.getFullYear() + '-' + String(antes.getMonth() + 1).padStart(2, '0') + '-01';
  const [h, c] = await Promise.all([sb.from('cob_hist').select('fecha,x').gte('fecha', desde).order('fecha').limit(5000), sb.from('cob_config').select('valor').eq('clave', 'META_TOTAL').maybeSingle()]);
  if (h.error || !(h.data || []).length) return null;
  const por = {};
  h.data.forEach(r => { por[r.fecha] = (por[r.fecha] || 0) + (+(r.x && r.x.total) || 0); });
  const serie = Object.keys(por).sort().filter(f => f.slice(0, 7) <= mes).map(fecha => ({ fecha, total: por[fecha] }));
  return serie.length ? { serie, meta: Number(c.data && c.data.valor) || 150e6 } : null;
}
function objetivoDeuda(datos, mes, ref, o){
  const serie = datos.serie, meta = o ? Number(o.meta) : datos.meta;
  const delMes = serie.filter(x => x.fecha.slice(0, 7) === mes), previos = serie.filter(x => x.fecha.slice(0, 7) < mes);
  const fin = delMes[delMes.length - 1] || serie[serie.length - 1];
  const manual = o && Number(o.actual) >= 1e6 ? Number(o.actual) : 0;
  const ini = manual ? { total: manual, txt: 'Arrancamos el mes' } : (x => ({ total: x.total, txt: 'El ' + fAR(x.fecha) + ' arrancamos' }))(previos[previos.length - 1] || delMes[0]);
  const ant = serie[serie.indexOf(fin) - 1];
  const bajo = ini.total - fin.total, total = ini.total - meta;
  const falta = Math.max(0, fin.total - meta);
  const pct = falta === 0 ? 100 : total > 0 ? Math.max(0, Math.min(99, Math.round(100 * bajo / total))) : 0;
  const rest = habilesRestantes(ref), ritmo = falta > 0 && rest > 0 ? falta / rest : 0;
  const card = el('div', { class: 'obj' + (pct >= 100 ? ' ok' : '') });
  card.append(el('div', { class: 'obj-top' }, el('b', { class: 'obj-t' }, '💳 ' + (o ? o.titulo : 'Bajar la deuda de cuentas corrientes hasta la meta')), el('span', { class: 'obj-pct' }, pct + '%')),
    el('div', { class: 'obj-bar' }, el('div', { style: 'width:' + pct + '%' })),
    el('p', { class: 'obj-d' }, `Hoy nos deben ${fM(fin.total)} y queremos llegar a ${fM(meta)}. ` + (falta > 0 ? `Falta bajar ${fM(falta)}.` : `¡Meta cumplida! Estamos ${fM(meta - fin.total)} por debajo.`)));
  if (ant) {
    const dif = fin.total - ant.total, igual = Math.abs(dif) < 5e4;
    card.append(el('p', { class: 'obj-mov ' + (igual ? '' : dif < 0 ? 'cerca' : 'lejos') }, igual ? `➖ Igual que el ${fAR(ant.fecha)}.`
      : dif < 0 ? `✅ Nos acercamos: bajó ${fM(dif)} desde el ${fAR(ant.fecha)}.` : `⚠️ Nos alejamos: subió ${fM(dif)} desde el ${fAR(ant.fecha)}.`));
  }
  card.append(el('p', { class: 'obj-f' }, (Math.abs(bajo) >= 5e4 ? `${ini.txt} en ${fM(ini.total)}: en el mes ${bajo > 0 ? 'bajó' : 'subió'} ${fM(bajo)}. ` : '') + (ritmo ? `Quedan ${rest} días hábiles: hay que bajar unos ${fM(ritmo)} por día.` : '')));
  const pts = serie.slice(0, serie.indexOf(fin) + 1).slice(-8), max = Math.max(...pts.map(x => x.total)), min = Math.min(...pts.map(x => x.total), meta) * 0.97;
  card.append(el('div', { class: 'obj-spark', title: 'Deuda total en los últimos Excel' }, pts.map(x => el('div', { class: 'sp', title: fAR(x.fecha) + ': ' + fM(x.total) }, el('i', { style: 'height:' + Math.round(20 + 80 * (x.total - min) / Math.max(1, max - min)) + '%' }), el('small', {}, fAR(x.fecha))))),
    el('p', { class: 'fuente' }, `Se actualiza solo con el Excel de gestión de cobranzas de Drive (último: ${fAR(fin.fecha)}).`));
  return card;
}

window.cartelObjetivos = async function(box, mes, ref){
  const [r, deuda, off] = await Promise.all([sb.from('cal_objetivos').select('*').eq('mes', mes).eq('activo', true).order('id'), serieDeuda(mes, ref).catch(() => null), sb.from('cal_aviso').select('texto').eq('k', 'obj-deuda-off')]);
  const sinTabla = !!r.error;
  const norm = sinTilde;
  // si un objetivo se cargó dos veces (mismo título), se muestra una sola vez
  const vistos = new Set(), todos = r.data || [], lista = todos.filter(o => { const k = norm(o.titulo); if (vistos.has(k)) return false; vistos.add(k); return true; });
  // el objetivo automático de deuda no se repite si ya hay uno cargado a mano sobre lo mismo, y se puede quitar
  const autoOculto = !!(off.data && off.data[0] && off.data[0].texto === mes) || lista.some(o => /deuda|cuentas? corrientes?/.test(norm(o.titulo)));
  const auto = deuda && !autoOculto ? objetivoDeuda(deuda, mes, ref) : null;
  if (auto && esJefa()) auto.append(el('div', { class: 'obj-acc' }, el('button', { class: 'sec mini', onclick: async e => { if (!confirm('¿Sacar este objetivo del mes? Se puede cargar uno propio con "+ Objetivo".')) return; e.target.disabled = true;
    const x = await sb.from('cal_aviso').upsert({ k: 'obj-deuda-off', texto: mes, por: '', ts: new Date().toISOString() }); if (x.error) { e.target.disabled = false; return alert('No se pudo quitar: ' + x.error.message); } refresco(); } }, 'Quitar')));
  const refresco = () => { box.replaceChildren(); return window.cartelObjetivos(box, mes, ref); };
  // Al abrir (jefa) se fija si en Drive hay un Excel de deuda más nuevo, lo carga y vuelve a dibujar si cambió algo.
  const ultimo = s => { const x = s && s.serie[s.serie.length - 1]; return x ? x.fecha + '|' + x.total : ''; };
  const siCambio = async () => { const n = await serieDeuda(mes, ref).catch(() => null); if (n && ultimo(n) !== ultimo(deuda) && box.isConnected && !box.querySelector('.obj-form')) { await refresco(); return true; } return false; };
  if (!box._drive && esJefa() && typeof deudaAlDia === 'function') { box._drive = true; deudaAlDia().then(siCambio).catch(() => {}); }
  const botonDrive = () => el('button', { class: 'sec mini', onclick: async e => {
    const b = e.target; b.disabled = true; b.textContent = 'Buscando en Drive…';
    try {
      const g = await sb.from('cob_config').select('valor').eq('clave', 'GOOGLE_CLIENT_ID').maybeSingle();
      await googleToken(g.data.valor, true); window._deudaAlDia = null; await deudaAlDia();
      if (!await siCambio()) { b.textContent = 'Ya está el último Excel'; }
    } catch (_) { b.disabled = false; b.textContent = 'No pude entrar a Drive, probar de nuevo'; }
  } }, '↻ Buscar Excel nuevo');
  const guardar = async (o, cambios) => {
    const x = await sb.from('cal_objetivos').update(cambios).eq('id', o.id);
    if (x.error) { alert('No se pudo guardar: ' + x.error.message); return false; }
    return true;
  };
  const acciones = o => el('div', { class: 'obj-acc' }, esDeuda(o) && typeof deudaAlDia === 'function' ? botonDrive() : null,
      el('button', { class: 'sec mini', onclick: () => formulario(o) }, 'Editar objetivo'),
      el('button', { class: 'sec mini', onclick: async e => { if (!confirm('¿Quitar este objetivo? El historial queda guardado.')) return; e.target.disabled = true;
        const x = await sb.from('cal_objetivos').update({ activo: false }).eq('mes', mes).in('id', todos.filter(q => norm(q.titulo) === norm(o.titulo)).map(q => q.id));
        if (x.error) { e.target.disabled = false; return alert('No se pudo quitar: ' + x.error.message); } refresco(); } }, 'Quitar'));
  const dibujar = o => {
    if (esDeuda(o)) {
      const card = deuda ? objetivoDeuda(deuda, mes, ref, o) : el('div', { class: 'obj' }, el('b', { class: 'obj-t' }, '💳 ' + o.titulo), el('p', { class: 'obj-f' }, `Meta: llegar a ${fM(Number(o.meta))}. Todavía no hay ningún Excel de deuda cargado.`));
      if (esJefa()) card.append(acciones(o));
      return card;
    }
    const esNum = o.tipo === 'numero';
    const pasos = o.pasos || [], hist = o.hist || [];
    const meta = Number(o.meta) || 0, actual = Number(o.actual) || 0;
    const pct = esNum ? (meta ? Math.min(100, Math.round(100 * actual / meta)) : 0) : (pasos.length ? Math.round(100 * pasos.filter(p => p.hecho).length / pasos.length) : 0);
    const falta = esNum ? Math.max(0, meta - actual) : pasos.filter(p => !p.hecho).length;
    const unidad = o.unidad || (esNum ? '' : 'pasos');
    const rest = habilesRestantes(ref);
    const ritmo = esNum && falta > 0 && rest > 0 ? Math.ceil(falta / rest) : 0;
    const card = el('div', { class: 'obj' + (pct >= 100 ? ' ok' : '') });
    card.append(el('div', { class: 'obj-top' }, el('b', { class: 'obj-t' }, o.titulo), el('span', { class: 'obj-pct' }, pct + '%')),
      el('div', { class: 'obj-bar' }, el('div', { style: 'width:' + pct + '%' })),
      el('p', { class: 'obj-d' }, esNum
        ? `Llevamos ${nf.format(actual)} de ${nf.format(meta)} ${unidad}. ` + (falta > 0 ? `Nos faltan ${nf.format(falta)}.` : 'Meta alcanzada.')
        : `${pasos.filter(p => p.hecho).length} de ${pasos.length} pasos hechos. ` + (falta > 0 ? `Faltan ${falta}.` : 'Todos hechos.')),
      el('p', { class: 'obj-f' }, frase(pct) + (ritmo ? ` Quedan ${rest} días hábiles: hay que sumar unos ${nf.format(ritmo)} por día.` : '')));
    if (esNum) {
      const inN = el('input', { type: 'number', step: 'any', placeholder: 'Hoy sumamos…', class: 'obj-n' });
      const inNota = el('input', { placeholder: 'Nota (opcional)', class: 'obj-nota' });
      card.append(el('div', { class: 'form-linea obj-reg' }, inN, inNota, el('button', { onclick: async () => {
        const d = Number(inN.value); if (!d) return;
        const nuevo = actual + d;
        const h = hist.concat([{ f: hoyIso(), d, de: actual, a: nuevo, nota: inNota.value.trim(), por: quien() }]);
        if (await guardar(o, { actual: nuevo, hist: h, ts: new Date().toISOString() })) refresco();
      } }, 'Registrar avance')));
    } else {
      card.append(el('div', {}, pasos.map((p, i) => el('label', { class: 'obj-paso' + (p.hecho ? ' hecho' : '') },
        el('input', { type: 'checkbox', checked: !!p.hecho, onchange: async e => {
          const np = pasos.map((q, k) => k === i ? Object.assign({}, q, { hecho: e.target.checked, fecha: e.target.checked ? hoyIso() : null }) : q);
          const h = hist.concat([{ f: hoyIso(), nota: (e.target.checked ? 'Hecho: ' : 'Desmarcado: ') + p.t, por: quien() }]);
          if (await guardar(o, { pasos: np, hist: h, ts: new Date().toISOString() })) refresco();
        } }), el('span', {}, p.t), p.hecho && p.fecha ? el('small', {}, ' · ' + fAR(p.fecha)) : null))));
    }
    if (hist.length) card.append(el('details', { class: 'obj-h' }, el('summary', {}, 'Historial del avance (' + hist.length + ')'),
      hist.slice().reverse().slice(0, 15).map(h => el('div', { class: 'obj-hl' }, `${fAR(h.f)} · ` + (h.d != null ? `${h.d > 0 ? '+' : ''}${nf.format(h.d)} (de ${nf.format(h.de)} a ${nf.format(h.a)})` : '') + (h.nota ? ` ${h.nota}` : '') + (h.por ? ` · ${h.por}` : '')))));
    if (esJefa()) card.append(acciones(o));
    return card;
  };
  function formulario(o){
    const nuevo = !o;
    const tit = el('input', { placeholder: 'Objetivo (ej. Bajar cuentas corrientes)', value: o ? o.titulo : '' });
    const tipo = el('select', {}, el('option', { value: 'numero' }, 'Con meta numérica'), el('option', { value: 'pasos' }, 'Lista de pasos'));
    if (o) tipo.value = o.tipo; if (!nuevo) tipo.disabled = true;
    const meta = el('input', { type: 'number', step: 'any', placeholder: 'Meta (ej. 40)', value: o && o.meta != null ? o.meta : '' });
    const unidad = el('input', { placeholder: 'Unidad (ej. cuentas corrientes)', value: o ? (o.unidad || '') : '' });
    const actual = el('input', { type: 'number', step: 'any', placeholder: o && esDeuda(o) ? 'Deuda al arrancar el mes (opcional)' : 'Llevamos hasta hoy', value: o && o.actual != null && !(esDeuda(o) && !Number(o.actual)) ? o.actual : '' });
    const pasosT = el('textarea', { rows: 4, placeholder: 'Un paso por línea' }, o && o.pasos ? o.pasos.map(p => p.t).join('\n') : '');
    const numBox = el('div', { class: 'form-linea' }, meta, unidad, actual), pasBox = el('div', {}, pasosT);
    const mostrar = () => { numBox.style.display = tipo.value === 'numero' ? '' : 'none'; pasBox.style.display = tipo.value === 'pasos' ? '' : 'none'; };
    tipo.onchange = mostrar; mostrar();
    const f = el('div', { class: 'obj obj-form' }, tit, tipo, numBox, pasBox, el('div', { class: 'form-linea' },
      el('button', { onclick: async e => {
        const titulo = tit.value.trim(); if (!titulo) return;
        if (e.target.disabled) return; e.target.disabled = true; const rehab = () => { e.target.disabled = false; };
        let fila;
        if (tipo.value === 'numero') {
          const m = Number(meta.value); if (!m) { rehab(); return alert('Poné la meta.'); }
          const act = Number(actual.value) || 0;
          fila = { titulo, tipo: 'numero', meta: m, unidad: unidad.value.trim(), actual: act };
          if (nuevo && act) fila.hist = [{ f: hoyIso(), d: act, de: 0, a: act, nota: 'Punto de partida', por: quien() }];
        } else {
          const ts = pasosT.value.split('\n').map(x => x.trim()).filter(Boolean); if (!ts.length) { rehab(); return alert('Escribí al menos un paso.'); }
          const prev = (o && o.pasos) || [];
          fila = { titulo, tipo: 'pasos', pasos: ts.map(t => Object.assign({ t, hecho: false }, prev.find(p => p.t === t) || {})) };
        }
        const x = nuevo ? await sb.from('cal_objetivos').insert(Object.assign({ mes, activo: true }, fila)) : await sb.from('cal_objetivos').update(Object.assign(fila, { ts: new Date().toISOString() })).eq('id', o.id);
        if (x.error) { rehab(); return alert('No se pudo guardar: ' + x.error.message); }
        refresco();
      } }, 'Guardar'), el('button', { class: 'sec', onclick: refresco }, 'Cancelar')));
    box.replaceChildren(f);
  }
  box.append(el('div', { class: 'dias' }, el('p', { class: 'marca', style: 'margin:0;flex:1' }, '🎯 OBJETIVOS DEL MES'),
    esJefa() && !sinTabla ? el('button', { class: 'sec mini', onclick: () => formulario(null) }, '+ Objetivo') : null));
  if (auto) box.append(auto);
  if (sinTabla && esJefa()) box.append(el('p', { class: 'fuente' }, 'Para sumar más objetivos con avance falta crear una tabla (archivo sql/calendario.sql).'));
  if (!lista.length && !auto && !sinTabla) box.append(el('p', { class: 'fuente' }, esJefa() ? 'Todavía no hay objetivos cargados este mes. Tocá "+ Objetivo".' : 'Todavía no hay objetivos cargados este mes.'));
  lista.forEach(o => box.append(dibujar(o)));
};
})();
