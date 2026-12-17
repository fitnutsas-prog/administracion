// "Ventas Chess → app": suma las ventas facturadas del mes desde la API de Chess y las deja en la app (para Días en la calle).
// Se pega en un proyecto NUEVO de Google Apps Script (no toca ninguno de los viejos).
//
// Propiedades del script (Configuración del proyecto > Propiedades del script). NO van en este archivo:
//   CHESS_USER      usuario de la API de Chess
//   CHESS_PASS      clave de la API de Chess
//   SUPA_URL        https://udyvedlkmrtjymgtgjvm.supabase.co
//   SUPA_ANON       clave "anon" pública del proyecto Supabase (Project settings > API)
//   VENTAS_TOKEN    la clave que muestra sql/ventas.sql al correrlo
// Opcionales: EMPRESA_BLANCO (por defecto "1") y EMPRESA_DEMO (por defecto "2").
//
// Pasos: 1) correr probar() y mirar el registro de ejecución; 2) correr subirVentas(); 3) activador diario (ver instalarActivador()).

var CHESS = 'https://fitnut.chesserp.com/AR1175/web/api/chess/v1';

function prop_(k, def) { var v = PropertiesService.getScriptProperties().getProperty(k); return v || def || ''; }

function loginChess_() {
  var r = UrlFetchApp.fetch(CHESS + '/auth/login', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    payload: JSON.stringify({ usuario: prop_('CHESS_USER'), password: prop_('CHESS_PASS') }) });
  if (r.getResponseCode() !== 200) throw new Error('Login de Chess: HTTP ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 200));
  var j = JSON.parse(r.getContentText());
  if (!j.sessionId) throw new Error('Chess no devolvió sessionId');
  return j.sessionId;
}

// busca, en cualquier nivel de la respuesta, la lista de comprobantes (los que traen subtotalNeto)
function buscarFilas_(o) {
  if (Array.isArray(o)) { if (o.length && typeof o[0] === 'object' && o[0] && ('subtotalNeto' in o[0] || 'idEmpresa' in o[0])) return o; for (var i = 0; i < o.length; i++) { var x = buscarFilas_(o[i]); if (x) return x; } return null; }
  if (o && typeof o === 'object') for (var k in o) { var y = buscarFilas_(o[k]); if (y) return y; }
  return null;
}

function traerVentasMes_(ses, desde, hasta) {
  var todas = [];
  for (var lote = 1; lote <= 40; lote++) {
    var url = CHESS + '/ventas/?fechaDesde=' + desde + '&fechaHasta=' + hasta + '&detallado=false&nroLote=' + lote;
    var r = UrlFetchApp.fetch(url, { headers: { Cookie: ses }, muteHttpExceptions: true });
    var code = r.getResponseCode();
    if (code === 429) { Utilities.sleep(20000); r = UrlFetchApp.fetch(url, { headers: { Cookie: ses }, muteHttpExceptions: true }); code = r.getResponseCode(); }
    if (code !== 200) throw new Error('Ventas lote ' + lote + ': HTTP ' + code + ' ' + r.getContentText().slice(0, 200));
    var filas = buscarFilas_(JSON.parse(r.getContentText())) || [];
    if (!filas.length) break;
    todas = todas.concat(filas);
    if (filas.length < 1000) break;       // cada lote trae hasta 1000 comprobantes
    Utilities.sleep(1500);                 // pocas consultas y con pausa: Chess corta con 429 si se le pide mucho
  }
  return todas;
}

function resumir_(filas) {
  var blanco = String(prop_('EMPRESA_BLANCO', '1')), demo = String(prop_('EMPRESA_DEMO', '2'));
  var e1 = 0, e2 = 0, n = 0, porEmpresa = {};
  filas.forEach(function (f) {
    if (String(f.anulado).toUpperCase() === 'SI' || f.anulado === true) return;
    var emp = String(f.idEmpresa);
    var neto = Number(f.subtotalNeto) || 0, final = Number(f.subtotalFinal) || 0;
    var p = porEmpresa[emp] = porEmpresa[emp] || { docs: 0, neto: 0, final: 0, nombre: f.dsEmpresa || '' };
    p.docs++; p.neto += neto; p.final += final;
    if (emp === blanco) { e1 += neto; n++; } else if (emp === demo) { e2 += final; n++; }   // blanco: neto sin IVA · DEMO: con IVA
  });
  return { e1: Math.round(e1), e2: Math.round(e2), docs: n, porEmpresa: porEmpresa };
}

function rango_() {
  var h = new Date(), tz = 'America/Argentina/Cordoba';
  return { mes: Utilities.formatDate(h, tz, 'yyyy-MM'), desde: Utilities.formatDate(h, tz, 'yyyy-MM') + '-01', hasta: Utilities.formatDate(h, tz, 'yyyy-MM-dd') };
}

// 1) Correr primero: muestra qué empresas y qué importes trae Chess, para confirmar que 1 = blanco y 2 = DEMO.
function probar() {
  var rg = rango_(), ses = loginChess_(), filas = traerVentasMes_(ses, rg.desde, rg.hasta), r = resumir_(filas);
  Logger.log('Comprobantes traídos: ' + filas.length);
  Logger.log('Por empresa (docs / neto / final): ' + JSON.stringify(r.porEmpresa));
  Logger.log('Blanco neto: ' + r.e1 + ' · DEMO con IVA: ' + r.e2);
  if (filas.length) Logger.log('Ejemplo de comprobante (sin datos del cliente): ' + JSON.stringify({ emp: filas[0].idEmpresa, doc: filas[0].dsDocumento, anulado: filas[0].anulado, neto: filas[0].subtotalNeto, final: filas[0].subtotalFinal }));
}

// 2) Sube el total del mes a la app.
function subirVentas() {
  var rg = rango_(), ses = loginChess_(), filas = traerVentasMes_(ses, rg.desde, rg.hasta), r = resumir_(filas);
  var res = UrlFetchApp.fetch(prop_('SUPA_URL') + '/rest/v1/rpc/ventas_subir', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: prop_('SUPA_ANON'), Authorization: 'Bearer ' + prop_('SUPA_ANON') },
    payload: JSON.stringify({ p_token: prop_('VENTAS_TOKEN'), p_mes: rg.mes, p_e1: r.e1, p_e2: r.e2, p_docs: r.docs, p_detalle: { hasta: rg.hasta, porEmpresa: r.porEmpresa } }) });
  if (res.getResponseCode() >= 300) throw new Error('No se pudo subir: HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
  Logger.log('Subido ' + rg.mes + ': blanco neto ' + r.e1 + ' · DEMO con IVA ' + r.e2 + ' (' + r.docs + ' comprobantes)');
}

// 3) Deja la actualización programada: lunes a viernes 12:30, 15:30 y 18:30 (3 consultas por día alcanzan).
function instalarActivador() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'subirVentas') ScriptApp.deleteTrigger(t); });
  [12, 15, 18].forEach(function (h) { ScriptApp.newTrigger('subirVentas').timeBased().everyDays(1).atHour(h).nearMinute(30).inTimezone('America/Argentina/Cordoba').create(); });
}
