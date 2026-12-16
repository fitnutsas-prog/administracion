// Mensajes de Cobranza: lo que hacía el Apps Script (leer los Excel de Drive y guardar los "Enviado") ahora contra la base de la app.
(function(){
const sb = window.cobSb;
const TZ = 'America/Argentina/Cordoba';
const hoy = () => new Date().toLocaleDateString('en-CA', { timeZone: TZ });
const DIAS_ENVIOS = 21;
const TELS_BASE = { Javier: '', Vir: '', 'Andrés': '', 'Germán': '', Brenda: '', Gabi: '', 'Tomás': '', Gonzalo: '', 'Matías': '' };
let YO = '';
function chk(res){ if (res.error) throw new Error(res.error.message); return res.data; }
async function todo(tabla, cols){
  const out = []; const N = 1000;
  for (let i = 0; ; i += N) { const d = chk(await sb.from(tabla).select(cols || '*').range(i, i + N - 1)); out.push(...d); if (d.length < N) break; }
  return out;
}
const iso_ = f => { const p = String(f || '').split('/'); return p.length === 3 ? p[2] + '-' + p[1] + '-' + p[0] : ''; };
const json = (t, d) => { try { return t ? JSON.parse(t) : d; } catch (e) { return d; } };

async function envios(){
  const lim = new Date(Date.now() - DIAS_ENVIOS * 864e5).toLocaleDateString('en-CA', { timeZone: TZ });
  const filas = await todo('msg_env');
  const viejos = filas.filter(x => x.fecha < lim).map(x => x.id);
  if (viejos.length) { try { await sb.from('msg_env').delete().in('id', viejos); } catch (e) {} }
  const out = {}; filas.filter(x => x.fecha >= lim).forEach(x => out[x.id] = { fecha: x.fecha, ts: x.ts, por: x.por || '' });
  return out;
}

async function getDatos(){
  try { await window.COB.autoImportar(); } catch (e) { console.warn('auto', e); }
  const [deuda, maestro, vend, conf] = await Promise.all([todo('cob_deuda'), todo('cob_maestro'), todo('cob_vend'), todo('cob_config')]);
  const C = {}; conf.forEach(x => C[x.clave] = x.valor);
  const rutas = json(C.RUTAS, null);
  if (!rutas) throw new Error('Todavía no están cargadas las rutas de venta. Se cargan solas con el próximo Excel de clientes de Drive.');
  const vn = {}; vend.forEach(v => vn[v.k] = v.n);
  const porCod = {}, porConj = {}, telCL = {};
  maestro.forEach(x => { const m = x.m; porCod[String(m.cod)] = m; telCL[String(m.cod)] = m.tel || ''; const k = String(m.conj || '0'); if (k !== '0') (porConj[k] = porConj[k] || []).push(m); });
  const punto = m => ({ cod: m.cod, ruta: parseInt(m.ruta, 10) || 0, fan: String(m.fa || '').trim(), tel: m.tel || '', anul: false });
  const clientes = deuda.map(x => x.r).filter(r => Number(r.s) > 0).map(r => {
    const pts = r.t === 'CL' ? (porCod[String(r.c)] ? [punto(porCod[String(r.c)])] : []) : (porConj[String(r.c)] || []).map(punto);
    const s = Number(r.s) || 0, ve = Number(r.ve) || 0;
    return { k: r.id, t: r.t, cod: r.c, nom: String(r.n || '').split(/\s+/).join(' ').trim(), saldo: s, venc: Math.round(Math.max(Math.min(ve, s), 0) * 100) / 100,
      ant: Number(r.d) || 0, vend: vn[r.v] || 'Supervisor', pts };
  });
  const A = json(C.MSG_ASIG, { asig: {}, config: {} });
  const asig = {};
  Object.keys(A.asig || {}).forEach(k => {
    const x = A.asig[k];
    const a = { resp: x.resp, nota: x.nota || '', nom: x.nom || '', vend: x.vend || '', tambien: x.tambien || [], sigueVend: !!x.sigueVend, accion: x.accion || '', manual: x.manual || null };
    if (k.indexOf('CL-') === 0) a.tel = telCL[k.slice(3)] || '';
    if (x.tel && !a.tel) a.tel = x.tel;
    asig[k] = a;
  });
  return {
    corte: iso_(C.FECHA_CORTE) || hoy(), archivos: [C.ULTIMO_ARCHIVO || '—', C.ULTIMO_MAESTRO || '—'], rutas, clientes,
    cfg: { refSemana1: (A.config || {}).refSemana1 || '2026-10-05', refJavierNorte: (A.config || {}).refJavierNorte || '2026-10-12' },
    asig, asigAl: A.actualizado || '', tels: Object.assign({}, TELS_BASE, json(C.MSG_TELS, {})), envios: await envios(), yo: YO
  };
}

async function marcarEnviado(id, valor){
  if (valor) chk(await sb.from('msg_env').upsert({ id, fecha: valor.fecha, ts: new Date().toISOString(), por: YO }));
  else chk(await sb.from('msg_env').delete().eq('id', id));
  return envios();
}

async function arrancar(){
  const { data: { session } } = await sb.auth.getSession();
  if (!session) throw new Error('Entrá a la app primero.');
  const p = chk(await sb.from('perfiles').select('*').eq('id', session.user.id).maybeSingle());
  if (!p || !['jefa','pasante'].includes(p.rol)) throw new Error('Tu usuario no tiene acceso.');
  YO = p.nombre || p.usuario || session.user.email || '';
}

// Mismo formato que google.script.run del script: .withSuccessHandler(..).withFailureHandler(..).funcion(args)
function runner(){
  let ok = () => {}, mal = () => {};
  const r = { withSuccessHandler(f){ ok = f; return r; }, withFailureHandler(f){ mal = f; return r; } };
  const llamar = fn => (...a) => { fn(...a).then(v => ok(v), e => mal(e instanceof Error ? e : new Error(String(e)))); };
  r.getDatos = llamar(async () => { if (!YO) await arrancar(); return getDatos(); });
  r.marcarEnviado = llamar(marcarEnviado);
  return r;
}
window.google = { script: { get run(){ return runner(); } } };
})();
