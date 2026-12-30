// Cierre de mes: cómo cerró cada mes contra lo proyectado y contra el anterior. Se arma solo y queda guardado en cob_config, clave PROY_CIERRE_<AAAA-MM>.
// El último mes terminado se vuelve a calcular durante todo el mes siguiente (por ventas o facturas que entran tarde); después queda fijo. Las declaraciones de impuestos reales entran cuando llegan.
(function(){
const M = n => (n < 0 ? '−' : '') + '$\u00a0' + Math.abs(Math.round(n)).toLocaleString('es-AR');
const MM = n => (n < 0 ? '−' : '') + '$\u00a0' + (Math.abs(n) / 1e6).toLocaleString('es-AR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + '\u00a0M';
const N1 = n => n.toLocaleString('es-AR', { maximumFractionDigits: 1 });
const esc = x => String(x == null ? '' : x).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const NOM = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const nom = m => NOM[+m.slice(5, 7) - 1], May = t => t[0].toUpperCase() + t.slice(1), sum = a => a.reduce((s, x) => s + (+x || 0), 0);
const mover = (m, n) => { const d = new Date(+m.slice(0, 4), +m.slice(5, 7) - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
const mesHoy = () => iso(new Date()).slice(0, 7), json = t => { try { return JSON.parse(t); } catch (_) { return null; } };
const vs = (a, b) => a != null && b ? (a / b - 1) * 100 : null;

async function leer(meses) {
  const K = ['PROY_CALIB', 'PROY_HIST', 'FLUJO_PENDIENTES', 'COSTO_LOG', ...meses.flatMap(m => ['PROY_' + m, 'PROY_CIERRE_' + m, 'CIERRE_' + m, 'COSTO_LOG_' + m])];
  const [c, v, k] = await Promise.all([sb.from('cob_config').select('clave,valor').in('clave', K),
    sb.from('chess_ventas_dia').select('fecha,empresa,neto,final,costo').gte('fecha', meses[0] + '-01').lte('fecha', finMes(meses[meses.length - 1])),
    sb.rpc('chess_kilos', { p_desde: meses[0] + '-01', p_hasta: finMes(meses[meses.length - 1]) }).then(r => (r.data && r.data.dias) || [], () => [])]);
  if (c.error || v.error) throw (c.error || v.error);
  const C = {}; (c.data || []).forEach(x => C[x.clave] = json(x.valor));
  // cierres de impuestos que llegan con el flujo de caja: completan los guardados
  const H = C.PROY_HIST || {}, hf = (C.FLUJO_PENDIENTES || {}).historial || {}; Object.keys(hf).forEach(l => { const t = {}; [...(H[l] || []), ...hf[l]].forEach(x => t[String(x.p).toLowerCase()] = x); H[l] = Object.values(t); });
  return { C, H, V: v.data || [], K: k };
}
const real = (B, m, l) => (B.H[l] || []).find(x => String(x.p).toLowerCase() === nom(m) + ' ' + m.slice(0, 4));
// impuestos presentados de un mes: positivo = a pagar, negativo = a favor. En IVA el saldo a favor suma el técnico (tec), que también se usa el mes siguiente.
const presentados = (B, m) => { const a = real(B, m, 'iva'), b = real(B, m, 'iibb'), c = real(B, m, 'ci'), d = real(B, m, 'perc'); return { iva: a ? a.res - (a.tec || 0) : null, iibb: b ? -b.fav : null, ci: c ? c.pagar : null, perc: d ? d.pag : null }; };

// Los números de un mes. Si todavía no terminó, ventas y kilos van proyectados al cierre.
async function foto(B, m) {
  const hoy = iso(new Date()), abierto = m === mesHoy(), dias = habilesDe(+m.slice(0, 4), +m.slice(5, 7) - 1), P = B.C['PROY_' + m] || {}, est = P.est || {}, cal = B.C.PROY_CALIB, F = B.C.FLUJO_PENDIENTES || {};
  const l = B.V.filter(x => String(x.fecha).startsWith(m)), tot = (e, k, hasta) => sum(l.filter(x => +x.empresa === e && (!hasta || x.fecha < hasta)).map(x => x[k]));
  const o = { mes: m, abierto, ts: hoy };
  if (l.length) {
    const cerr = dias.filter(d => d < hoy).length, fA = n => cal && cal.fA && n < dias.length ? cal.fA[Math.min(3, Math.floor(n / dias.length * 4))] : 1;
    const proy = n => { const h = dias[n] || '9999', a = tot(1, 'neto', h), b = tot(2, 'final', h); return { a: (a + a / n * (dias.length - n)) * fA(n), b: b + b / n * (dias.length - n) }; };
    const A = tot(1, 'neto'), D = tot(2, 'final'), co = sum(l.map(x => x.costo)), p = abierto && cerr && cerr < dias.length ? proy(cerr) : null;
    o.a = p ? Math.max(p.a, A) : A; o.b = p ? Math.max(p.b, D) : D; o.t = o.a + o.b; o.vamos = A + D; o.mg = A + D ? (A + D - co) / (A + D) : null; o.hab = dias.length;
    if (dias.length > 5 && cerr > 5) { const q = proy(5); o.ini = q.a + q.b; }
  }
  const kl = B.K.filter(x => String(x.fecha).startsWith(m) && String(x.fecha).slice(0, 10) < (abierto ? hoy : '9999')).map(x => ({ k: +x.kilos || 0, v: +x.venta || 0, ok: x.listo })), pv = kl.filter(x => x.v > 0), pr = pv.length ? sum(pv.map(x => x.v)) / pv.length : 0;
  if (pv.length && (abierto || kl.every(x => x.ok))) { o.dias = pv.filter(x => x.v >= pr * 0.1).length; o.kg = sum(kl.map(x => x.k)); o.kgDia = o.kg / o.dias; if (abierto) { const f = Math.max(dias.filter(d => d >= hoy).length, 0); o.kg += o.kgDia * f; o.dias += f; } }
  // meses anteriores a que la app guardara las ventas: lo recuperado de los Excel y las declaraciones llega con el flujo (cierres)
  const rec = !l.length && (F.cierres || {})[m]; if (rec) { o.rec = 1; ['a', 'b', 'dias', 'nota'].forEach(k => { if (rec[k] != null) o[k] = rec[k]; }); if (o.a != null && o.b != null) o.t = o.vamos = o.a + o.b; }
  // deuda de clientes
  let ci = B.C['CIERRE_' + m];
  if (abierto) { const f = await filasDeuda(); ci = { total: sum(f.map(r => r.s)), p: sum(f.filter(r => +r.pr === 1 && +r.s > 0).map(r => r.s)) }; }
  else if (!(ci && ci.total) && m === mover(mesHoy(), -1)) ci = await cierreAnterior();
  if (!(ci && ci.total) && rec && rec.deuda) ci = { total: rec.deuda, p: rec.deudaP };
  if (ci && ci.total) { o.deuda = ci.total; const u = new Date(+m.slice(0, 4), +m.slice(5, 7), 0), n = diasHabilesMes(abierto ? new Date() : u); if (ci.p && o.vamos) o.calle = ci.p / (o.vamos / n); }
  // impuestos: lo estimado (con las ventas y compras finales) y, cuando está, lo presentado
  const hp = presentados(B, mover(m, -1)), pe = (B.C['PROY_' + mover(m, -1)] || {}).est || {}, fc = (F.compras || []).filter(x => String(x.fecha).startsWith(m)), compras = P.compras != null && P.compras !== '' ? +P.compras : Math.max(sum(fc.map(x => x.monto)), 0) || (F.compras_mes || {})[m] || est.compras || 0;
  o.compras = compras || null; o.est = {};
  if (o.a != null) {
    if (abierto && est.iva != null) o.est = { iva: est.iva, iibb: est.iibb, ci: est.ci, perc: est.perc };
    else {
      const kD = cal ? cal.kDeb : 1, kC = cal ? cal.kCred : 1, ld = P.libreDisp != null && P.libreDisp !== '' ? +P.libreDisp : Math.max(-(hp.iva != null ? hp.iva : pe.iva || 0), 0), ib = P.iibbFavor != null && P.iibbFavor !== '' ? +P.iibbFavor : Math.max(-(hp.iibb != null ? hp.iibb : pe.iibb || 0), 0);
      if (compras) o.est.iva = o.a * .21 * kD - compras / 1.21 * .21 * kC - (+P.saldoIva || 0) - ld - (P.retPerc != null && P.retPerc !== '' ? +P.retPerc : compras / 1.24 * .03);
      o.est.iibb = o.a * .05 - ib; o.est.ci = o.a * .007 * 1.05 * 1.5 + 39507; o.est.perc = o.a * (cal ? cal.rate : .03);
    }
  }
  const pt = (F.prestamos || []).filter(p => p.cuotas && p.cuotas.length);
  if (pt.length) { o.prest = sum(pt.map(p => { const q = p.cuotas.filter(x => x.f.slice(0, 7) <= m); return q.length ? q[q.length - 1].saldo : p.capital; })); if (rec && !pt.some(p => p.cuotas.some(x => x.f.slice(0, 7) <= m))) o.prest = rec.prest; o.cuotas = sum(pt.flatMap(p => p.cuotas.filter(x => x.f.startsWith(m)).map(x => x.tot))); }
  const PL = ['banco', 'efectivo', 'cheques', 'fci', 'adelanto'], cj = (F.cierres || {})[m] || {}; if (cj.caja != null) o.caja = cj.caja; else if (P.banco != null && P.banco !== '') o.caja = sum(PL.map(k => P[k]));
  if (est.act && est.pas) o.neto = est.act - est.pas;
  const cl = B.C['COSTO_LOG_' + m] || (B.C.COSTO_LOG && B.C.COSTO_LOG.mes === m ? B.C.COSTO_LOG : null); if (cl && cl.costo && o.vamos && !abierto) o.log = cl.costo / o.vamos;
  return o;
}
// el guardado manda en los meses viejos; el último que terminó se recalcula
async function mesDe(B, m) {
  const g = B.C['PROY_CIERRE_' + m], reciente = m === mover(mesHoy(), -1);
  const o = m === mesHoy() || reciente || !g ? await foto(B, m) : g;
  if (o === g && g.caja == null && ((B.C.FLUJO_PENDIENTES || {}).cierres || {})[m]) o.caja = B.C.FLUJO_PENDIENTES.cierres[m].caja;
  if (m !== mesHoy() && o !== g && o.t && !o.rec) { const { ts, ...x } = o, { ts: _, ...y } = g || {}; if (JSON.stringify(x) !== JSON.stringify(y)) await sb.from('cob_config').upsert({ clave: 'PROY_CIERRE_' + m, valor: JSON.stringify(o) }); }
  const r = presentados(B, m), imp = {}; ['iva', 'iibb', 'ci', 'perc'].forEach(k => { const e = (o.est || {})[k]; imp[k] = { v: r[k] != null ? r[k] : e != null ? e : null, real: r[k] != null, e }; });
  const va = (real(B, m, 'perc') || {}).va; // de los meses sin ventas cargadas se conoce al menos la venta en blanco
  return { ...o, a: o.a != null ? o.a : va != null ? +va : null, imp };
}
// Lo que estimaba la app contra lo que presentó el contador, el mes elegido y todos los meses
const IMP = [['iva', 'IVA'], ['iibb', 'Ingresos Brutos'], ['ci', 'Comercio e Industria'], ['perc', 'Percepciones de clientes']];
function compara(o, hist, sel) {
  const di = x => x == null ? '—' : x === 0 ? '$\u00a00' : (x > 0 ? 'a pagar ' : 'a favor ') + M(Math.abs(x));
  const dif = x => { const d = x.v - x.e; return Math.abs(d) < 1e5 ? '<span class="bien">le pegamos</span>' : `<span class="${d > 0 ? 'mal' : 'bien'}">${MM(Math.abs(d))} ${d > 0 ? 'peor' : 'mejor'}</span>`; };
  const n = IMP.filter(([k]) => o.imp[k].real).length, fin = !o.abierto;
  const cab = n === 4 ? `Los cuatro impuestos de ${nom(sel)} ya están presentados.` : !fin ? `${May(nom(sel))} todavía no cerró: esto es lo que estimamos hoy. Lo real aparece solo cuando llega el mail de Juan Pablo.` : `De ${nom(sel)} ${n ? `están ${n} de 4 presentados` : 'todavía no llegó ninguna presentación'}. Lo que falta aparece solo cuando llega el mail de Juan Pablo.`;
  const uno = `<div class="pj-tw"><table><thead><tr><th></th><th>Presentó</th><th>Estimábamos</th><th>Diferencia</th></tr></thead><tbody>${IMP.map(([k, t]) => { const x = o.imp[k]; return `<tr><td>${t}</td><td>${x.real ? '<b>' + di(x.v) + '</b>' : '<span class="ci-fa">falta presentar</span>'}</td><td>${x.e == null ? '—' : di(x.e)}</td><td>${x.real && x.e != null ? dif(x) : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  const an = hist.filter(x => x.mes <= sel).slice().reverse();
  // si el error va casi siempre para el mismo lado, lo decimos
  const ap = IMP.map(([k, t]) => { const l = an.filter(x => x.imp[k].real && x.imp[k].e != null).slice(0, 6).map(x => x.imp[k].v - x.imp[k].e); if (l.length < 3) return ''; const pr = sum(l) / l.length, f = l.filter(d => d * pr > 0).length / l.length; return Math.abs(pr) < 3e5 || f < .8 ? '' : `<li><i>${pr > 0 ? '⚠️' : '💡'}</i><span>${t}: en los últimos ${l.length} meses dio en promedio ${MM(Math.abs(pr))} ${pr > 0 ? 'peor' : 'mejor'} de lo que estimábamos.</span></li>`; }).join('');
  const todos = IMP.map(([k, t]) => { const l = an.filter(x => x.imp[k].real); return l.length < 2 ? '' : `<div class="pj-eb">${t}</div><div class="pj-tw"><table><thead><tr><th>Mes</th><th>Presentó</th><th>Estimábamos</th><th>Diferencia</th></tr></thead><tbody>${l.map(x => `<tr><td>${May(nom(x.mes))} ${x.mes.slice(0, 4)}</td><td><b>${di(x.imp[k].v)}</b></td><td>${x.imp[k].e == null ? '—' : di(x.imp[k].e)}</td><td>${x.imp[k].e == null ? '' : dif(x.imp[k])}</td></tr>`).join('')}</tbody></table></div>`; }).join('');
  return `<p class="pj-n">${cab}</p>${uno}${ap ? `<ul class="ci-l">${ap}</ul>` : ''}${todos ? `<details class="pj-det"><summary>Ver la comparación de todos los meses</summary>${todos}<p class="pj-n">En los meses que ya habían pasado, «estimábamos» es la misma cuenta que usa hoy la app, hecha con las ventas y compras de ese mes. En IVA, el saldo a favor suma el técnico y el de libre disponibilidad. Comercio e Industria e Ingresos Brutos se presentan ya descontado lo que nos retuvieron.</p></details>` : ''}`;
}
// Del Inicio: guarda el cierre del mes que terminó y, los primeros 10 días, devuelve el aviso para mostrar
window.cierreAuto = async function(){
  const m = mover(mesHoy(), -1), a = mover(m, -1), B = await leer([a, m]), o = await mesDe(B, m);
  if (new Date().getDate() > 10 || !o.t) return null;
  const p = await mesDe(B, a), d = vs(o.t, p.t);
  return `${May(nom(m))} cerró en ${MM(o.t)}` + (d == null ? '' : Math.abs(d) < .5 ? `, igual que ${nom(a)}` : `, ${N1(Math.abs(d))}% ${d > 0 ? 'más' : 'menos'} que ${nom(a)}`);
};

window.verCierre = async function(c, _h, elegido){
  const R = el('div', { class: 'pj ci' }, el('p', { class: 'pj-n' }, 'Armando el cierre…')); c.replaceChildren(R);
  document.getElementById('app')?.classList.add('ancho');
  try {
    if (mesHoy()) await deudaAlDia();
    const h = mesHoy(), sel = elegido || (new Date().getDate() <= 20 ? mover(h, -1) : h), a = mover(sel, -1);
    const [g, fl] = await Promise.all([sb.from('cob_config').select('clave').like('clave', 'PROY_CIERRE_%'), sb.from('cob_config').select('valor').eq('clave', 'FLUJO_PENDIENTES').maybeSingle()]);
    const meses = [...new Set([...(g.data || []).map(x => x.clave.slice(12)), ...Object.keys((json((fl.data || {}).valor) || {}).cierres || {}), mover(h, -1), h])].sort();
    const B = await leer([...new Set([...meses, a, sel])].sort()), o = await mesDe(B, sel), p = await mesDe(B, a), hist = await Promise.all(meses.filter(m => m !== h).map(m => m === sel ? o : m === a ? p : mesDe(B, m)));
    if (!R.isConnected) return;
    const n = nom(sel), na = nom(a), ab = o.abierto, sg = nom(mover(sel, 1));
    const chips = `<div class="ci-m">${meses.slice(-13).map(m => `<button type="button" data-m="${m}" class="${m === sel ? 'on' : ''}">${May(nom(m))}${m.slice(0, 4) !== h.slice(0, 4) ? ' ' + m.slice(0, 4) : ''}${m === h ? ' <small>en curso</small>' : ''}</button>`).join('')}</div>`, tocar = () => R.querySelectorAll('.ci-m button').forEach(b => b.onclick = () => verCierre(c, null, b.dataset.m));
    if (o.t == null && o.a == null) { R.innerHTML = chips + `<p class="pj-n">Todavía no hay ventas de ${n}.</p>`; tocar(); return; }
    const chip = (x, y, bien, pts) => { const d = pts ? (x != null && y != null ? (x - y) * 100 : null) : vs(x, y); if (d == null || !isFinite(d)) return ''; const z = Math.abs(d) < (pts ? .05 : .5); return `<em class="kc-chip ${z || !bien ? '' : d * bien > 0 ? 'sube' : 'baja'}">${z ? '= igual' : (d > 0 ? '▲ ' : '▼ ') + N1(Math.abs(d)) + (pts ? (N1(Math.abs(d)) === '1' ? ' punto' : ' puntos') : '%')}</em>`; };
    const imp = x => x == null ? '—' : (x > 0 ? 'a pagar ' : 'a favor ') + M(Math.abs(x)), pag = x => { const l = Object.values(x.imp).map(i => i.v); return l.every(v => v == null) ? null : sum(l.map(v => Math.max(v || 0, 0))); };
    const iO = pag(o), iP = ['iva', 'iibb', 'ci', 'perc'].every(k => p.imp[k].v != null) ? pag(p) : null, faltan = ['iva', 'iibb', 'ci', 'perc'].filter(k => !o.imp[k].real);
    const tarj = (ic, t, v, l) => v == null ? '' : `<div class="pj-t"><div class="pj-th">${ic} ${t}</div><b>${v}</b><p>${l.filter(Boolean).join('<br>')}</p></div>`;
    const ant = (x, f, y, bien, pts) => x == null ? '' : `${May(na)}: ${f(x)} ${chip(y, x, bien, pts)}`, K = x => Math.round(x).toLocaleString('es-AR') + ' kg', pc = x => N1(x * 100) + '%';
    // lo más importante, en palabras
    const VT = o.t == null ? MM(o.a) + ' en blanco' : MM(o.t), dv = vs(o.t, p.t), di = vs(o.t, o.ini), dk = vs(o.kg, p.kg), dd = o.deuda && p.deuda ? o.deuda - p.deuda : null, L = [];
    if (di != null && !ab) L.push([di > 2 ? '🚀' : di < -2 ? '⚠️' : '✅', `La primera semana proyectábamos ${MM(o.ini)} de ventas y cerramos ${Math.abs(di) < 2 ? 'casi igual' : MM(Math.abs(o.t - o.ini)) + (di > 0 ? ' arriba' : ' abajo')}.`]);
    if (di != null && ab) L.push([di > 2 ? '🚀' : di < -2 ? '⚠️' : '✅', `Vendimos ${MM(o.vamos)} hasta ahora. La primera semana proyectábamos cerrar en ${MM(o.ini)} y hoy la cuenta da ${MM(o.t)}.`]);
    if (dk != null && o.dias && p.dias) { const dr = vs(o.kgDia, p.kgDia); L.push(['⚖️', `En kilos, ${Math.abs(dk) < .5 ? 'igual que ' + na : N1(Math.abs(dk)) + '% ' + (dk > 0 ? 'más' : 'menos') + ' que ' + na}, con ${o.dias === p.dias ? 'los mismos días' : Math.abs(o.dias - p.dias) + (Math.abs(o.dias - p.dias) === 1 ? ' día ' : ' días ') + (o.dias > p.dias ? 'más' : 'menos')} de facturación. Por día, ${Math.abs(dr) < .5 ? 'lo mismo' : N1(Math.abs(dr)) + '% ' + (dr > 0 ? 'más' : 'menos')}.`]); }
    if (dd != null) L.push([dd > 0 ? '⚠️' : '✅', `Los clientes nos deben ${MM(o.deuda)}: ${Math.abs(dd) < 1e5 ? 'igual que' : MM(Math.abs(dd)) + (dd > 0 ? ' más que' : ' menos que')} al cierre de ${na}.`]);
    if (o.imp.iva.v != null) L.push(['🧾', o.imp.iva.real ? `El IVA dio ${imp(o.imp.iva.v)}${o.imp.iva.e != null ? '. La app estimaba ' + imp(o.imp.iva.e) : ''}.` : `El IVA daría ${imp(o.imp.iva.v)}. Es una estimación hasta que el contador lo presente.`]);
    const lun = (() => { let d = new Date(+h.slice(0, 4), +h.slice(5, 7), 1); return habilesDe(d.getFullYear(), d.getMonth())[0].split('-').reverse().slice(0, 2).join('/'); })();
    const f = (t, pr, v, q, df) => v == null && q == null ? '' : `<tr><td>${t}</td><td><b>${v == null ? '—' : v}</b></td><td>${q == null ? '—' : q}</td><td>${df || ''}</td><td>${pr || ''}</td></tr>`;
    const fi = (t, k) => f(t, o.imp[k].real && o.imp[k].e != null ? imp(o.imp[k].e) : '', o.imp[k].v == null ? null : imp(o.imp[k].v) + (o.imp[k].real ? '' : ' <small>estimado</small>'), p.imp[k].v == null ? null : imp(p.imp[k].v) + (p.imp[k].real ? '' : ' <small>estimado</small>'), o.imp[k].v != null && p.imp[k].v != null ? `<span class="${o.imp[k].v > p.imp[k].v ? 'mal' : 'bien'}">${M(Math.abs(o.imp[k].v - p.imp[k].v))} ${o.imp[k].v > p.imp[k].v ? 'más' : 'menos'}</span>` : '');
    const fm = (t, k, bien, F = M) => f(t, '', o[k] == null ? null : F(o[k]), p[k] == null ? null : F(p[k]), chip(o[k], p[k], bien));
    R.innerHTML = `
${chips}
<div class="pj-est ${ab ? '' : dv == null || Math.abs(dv) < 2 ? 'ok' : dv > 0 ? 'mej' : 'peo'}"><i>${ab ? '⏳' : '🏁'}</i><div><b>${May(n)} ${ab ? 'todavía no cerró: vendría a cerrar' : 'cerró'} en ${VT}${dv == null ? '' : Math.abs(dv) < .5 ? `, igual que ${na}` : `, ${N1(Math.abs(dv))}% ${dv > 0 ? 'más' : 'menos'} que ${na}`}</b>${ab ? `<p class="ci-s">El ${lun}, primer día hábil de ${sg}, queda armado y guardado solo.</p>` : ''}${o.nota ? `<p class="ci-s">${esc(o.nota)}</p>` : ''}</div></div>
<div class="ci-g">${tarj('📈', 'Ventas', VT, o.t == null ? ['No quedó guardada la venta de demo.'] : [ant(p.t, MM, o.t, 1), `Blanco ${MM(o.a)} · Demo ${MM(o.b)}`])}${tarj('💵', 'Ganancia bruta', o.mg == null ? null : MM(o.t * o.mg), [`${pc(o.mg || 0)} de la venta`, ant(p.mg, pc, o.mg, 1, 1)])}${tarj('⚖️', 'Kilos', o.kg == null ? null : K(o.kg), [ant(p.kg, K, o.kg, 1), `${o.dias} días de facturación`])}${tarj('🧾', 'Impuestos del mes', iO == null ? null : MM(iO), [ant(iP, MM, iO, -1), faltan.length ? 'Estimado: falta ' + (faltan.length === 4 ? 'lo que presente el contador' : 'presentar ' + faltan.map(k => ({ iva: 'IVA', iibb: 'Ingresos Brutos', ci: 'Comercio e Industria', perc: 'percepciones' }[k])).join(', ')) : 'Ya presentados'])}${tarj('💰', 'Nos deben los clientes', o.deuda == null ? null : MM(o.deuda), [ant(p.deuda, MM, o.deuda, -1), o.calle ? N1(o.calle) + ' días en la calle' : ''])}${tarj('🏦', 'Debemos de préstamos', o.prest == null ? null : MM(o.prest), [ant(p.prest, MM, o.prest, -1), o.cuotas ? `Cuotas del mes ${MM(o.cuotas)}` : ''])}${tarj('🏧', 'Plata disponible', o.caja == null ? null : MM(o.caja), [ant(p.caja, MM, null), 'Banco, efectivo y cheques'])}</div>
<section class="pj-card"><h3>Lo más importante</h3><ul class="ci-l">${L.map(([i, t]) => `<li><i>${i}</i><span>${t}</span></li>`).join('')}</ul>
<details class="pj-det"><summary>Ver todos los números</summary><div class="pj-tw"><table><thead><tr><th></th><th>${ab ? 'Cerraría' : 'Cerró'}</th><th>${May(na)}</th><th>Diferencia</th><th>Se proyectaba</th></tr></thead><tbody>
${f('Ventas', o.ini ? M(o.ini) : '', o.t == null ? null : M(o.t), p.t == null ? null : M(p.t), chip(o.t, p.t, 1))}${fm('Blanco <small>sin IVA</small>', 'a', 1)}${fm('Demo <small>con IVA</small>', 'b', 1)}${f('Ganancia bruta', '', o.mg == null ? null : pc(o.mg), p.mg == null ? null : pc(p.mg), chip(o.mg, p.mg, 1, 1))}${fm('Kilos', 'kg', 1, K)}${fm('Días de facturación', 'dias', 0, x => x)}${fm('Kilos por día', 'kgDia', 1, K)}${fm('Compras del mes <small>con IVA</small>', 'compras', 0)}
${fi('IVA', 'iva')}${fi('Ingresos Brutos', 'iibb')}${fi('Comercio e Industria', 'ci')}${fi('Percepciones de clientes', 'perc')}${fm('Cuentas corrientes', 'deuda', -1)}${fm('Días en la calle', 'calle', -1, N1)}${f('Costo logístico <small>sobre la venta</small>', '', o.log == null ? null : N1(o.log * 100) + '%', p.log == null ? null : N1(p.log * 100) + '%', chip(o.log, p.log, -1, 1))}${fm('Deuda de préstamos', 'prest', -1)}${f('Plata disponible <small>banco, efectivo y cheques</small>', '', o.caja == null ? null : M(o.caja), p.caja == null ? null : M(p.caja), '')}${f('Activo − pasivo', '', o.neto == null ? null : M(o.neto), p.neto == null ? null : M(p.neto), '')}
</tbody></table></div><p class="pj-n">«Se proyectaba»: en ventas, lo que daba la cuenta al quinto día hábil; en impuestos, lo que estimaba la app antes de la declaración.</p></details>
${hist.length > 1 ? `<details class="pj-det"><summary>Ver mes a mes</summary><div class="pj-tw"><table><thead><tr><th>Mes</th><th>Ventas</th><th>Impuestos a pagar</th><th>Nos deben</th><th>Plata disponible</th><th>Préstamos</th><th>Kilos</th><th>Ganancia</th></tr></thead><tbody>${hist.slice().reverse().map(x => `<tr><td>${May(nom(x.mes))} ${x.mes.slice(0, 4)}</td><td>${x.t != null ? MM(x.t) : x.a != null ? MM(x.a) + ' <small>solo blanco</small>' : '—'}</td><td>${pag(x) == null ? '—' : MM(pag(x))}</td><td>${x.deuda == null ? '—' : MM(x.deuda)}</td><td>${x.caja == null ? '—' : MM(x.caja)}</td><td>${x.prest == null ? '—' : MM(x.prest)}</td><td>${x.kg == null ? '—' : K(x.kg)}</td><td>${x.mg == null ? '—' : pc(x.mg)}</td></tr>`).join('')}</tbody></table></div><p class="pj-n">Una raya quiere decir que ese dato no quedó guardado en ningún lado.</p></details>` : ''}
</section>
<section class="pj-card"><h3>Impuestos: lo que estimábamos y lo que presentó Juan Pablo</h3>${compara(o, hist, sel)}</section>`;
    tocar();
  } catch (e) { console.warn('cierre', e); if (R.isConnected) R.replaceChildren(el('p', { class: 'pj-n' }, 'No pude armar el cierre ahora. Probá recargando la página.')); }
};
})();
