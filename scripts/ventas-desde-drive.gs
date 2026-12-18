// "Ventas Drive → app": suma las ventas del mes desde los Excel diarios ventas_AAAA-MM-DD.xlsx que ya quedan en Drive
// y deja el total en la app (para el indicador Días en la calle). No usa la API de Chess ni claves de Chess.
// Se pega en un proyecto NUEVO de Google Apps Script (no toca ninguno de los viejos).
//
// Antes (una sola vez):
//   a) En el editor SQL de Supabase corré sql/ventas.sql (crea la tabla y muestra una clave; guardala).
//   b) En este proyecto: "Servicios" (+) > agregar "Drive API" (versión v2). Sirve para leer los Excel.
//   c) Propiedades del script (Configuración del proyecto). NO van en este archivo:
//        SUPA_URL      https://udyvedlkmrtjymgtgjvm.supabase.co
//        SUPA_ANON     la clave "anon" pública (Supabase > Project settings > API)
//        VENTAS_TOKEN  la clave que mostró sql/ventas.sql
//
// Costo logístico: el mismo script lee el Excel "<Mes> presupuesto transporte" (carpeta CARPETA_COSTO_ID) y sube el costo del mes.
// Después: correr probar() para ver los totales en el registro; subirVentas() para subirlos; instalarActivador() para que sea automático.

var CARPETA_ID = '1e5zb2Brmo4jV3-EDNshITUjcaopCB07-';   // carpeta de Drive con los ventas_AAAA-MM-DD.xlsx
var CARPETA_COSTO_ID = '1oRWiIrleTPG8wEv7DyuOLvwUSkXqF3gW';   // carpeta del Excel "presupuesto transporte"
var TZ = 'America/Argentina/Cordoba';

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }

// Convierte el Excel a una hoja temporal, suma lo que corresponde y la borra.
function totalDeArchivo_(archivo) {
  var blob = archivo.getBlob(), temp = null;
  try {
    if (typeof Drive.Files.insert === 'function') temp = Drive.Files.insert({ title: 'tmp_ventas_' + archivo.getName(), mimeType: MimeType.GOOGLE_SHEETS }, blob, { convert: true });
    else temp = Drive.Files.create({ name: 'tmp_ventas_' + archivo.getName(), mimeType: MimeType.GOOGLE_SHEETS }, blob);
    var hoja = SpreadsheetApp.openById(temp.id).getSheets()[0], v = hoja.getDataRange().getValues();
    var h = -1; for (var i = 0; i < Math.min(v.length, 10); i++) { if (v[i].indexOf('idEmpresa') >= 0) { h = i; break; } }
    if (h < 0) return { e1: 0, e2: 0, docs: 0, nota: 'sin encabezado' };
    var c = {}; v[h].forEach(function (n, j) { c[String(n)] = j; });
    var e1 = 0, e2 = 0, n = 0;
    for (var r = h + 1; r < v.length; r++) {
      var f = v[r]; if (f[c.idEmpresa] === '' || f[c.idEmpresa] == null) continue;
      if (String(f[c.anulado]).toUpperCase() === 'SI') continue;
      var emp = String(f[c.idEmpresa]);
      if (emp === '1') { e1 += Number(f[c.subtotalNeto]) || 0; n++; }          // empresa 1 (blanco): neto sin IVA
      else if (emp === '2') { e2 += Number(f[c.subtotalFinal]) || 0; n++; }     // empresa 2 (DEMO): con IVA
    }
    return { e1: Math.round(e1 * 100) / 100, e2: Math.round(e2 * 100) / 100, docs: n };
  } finally { if (temp) { try { DriveApp.getFileById(temp.id).setTrashed(true); } catch (e) {} } }
}

// Totales por día del mes en curso. Los días ya leídos quedan guardados y no se vuelven a procesar (el Excel de un día cerrado no cambia).
function calcularMes_() {
  var mes = Utilities.formatDate(new Date(), TZ, 'yyyy-MM');
  var props = PropertiesService.getScriptProperties(), guardado = {};
  try { guardado = JSON.parse(props.getProperty('DIAS_' + mes) || '{}'); } catch (e) {}
  var hoy = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
  var it = DriveApp.getFolderById(CARPETA_ID).getFiles(), vistos = {};
  while (it.hasNext()) {
    var a = it.next(), m = /^ventas_(\d{4}-\d{2}-\d{2})\.xlsx$/.exec(a.getName());
    if (!m || m[1].slice(0, 7) !== mes) continue;
    var dia = m[1], ts = a.getLastUpdated().getTime();
    if (vistos[dia] && vistos[dia] >= ts) continue; vistos[dia] = ts;
    // un día anterior a hoy ya leído con el mismo archivo no se repite
    if (guardado[dia] && guardado[dia].ts === ts) continue;
    var t = totalDeArchivo_(a); t.ts = ts; guardado[dia] = t;
  }
  props.setProperty('DIAS_' + mes, JSON.stringify(guardado));
  var e1 = 0, e2 = 0, docs = 0, dias = Object.keys(guardado).sort();
  dias.forEach(function (d) { e1 += guardado[d].e1; e2 += guardado[d].e2; docs += guardado[d].docs; });
  return { mes: mes, e1: Math.round(e1), e2: Math.round(e2), docs: docs, dias: dias, porDia: guardado };
}

function probar() {
  var r = calcularMes_();
  Logger.log('Mes ' + r.mes + ' · días con archivo: ' + r.dias.length + ' (' + r.dias[0] + ' a ' + r.dias[r.dias.length - 1] + ')');
  r.dias.forEach(function (d) { Logger.log(d + ' · blanco neto ' + r.porDia[d].e1 + ' · DEMO con IVA ' + r.porDia[d].e2 + ' · ' + r.porDia[d].docs + ' comprobantes'); });
  Logger.log('TOTAL blanco neto: ' + r.e1 + ' · DEMO con IVA: ' + r.e2 + ' · suma: ' + (r.e1 + r.e2));
}

function subirVentas() {
  var r = calcularMes_();
  var res = UrlFetchApp.fetch(prop_('SUPA_URL') + '/rest/v1/rpc/ventas_subir', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: prop_('SUPA_ANON'), Authorization: 'Bearer ' + prop_('SUPA_ANON') },
    payload: JSON.stringify({ p_token: prop_('VENTAS_TOKEN'), p_mes: r.mes, p_e1: r.e1, p_e2: r.e2, p_docs: r.docs, p_detalle: { ultimoDia: r.dias[r.dias.length - 1] || null, dias: r.porDia } }) });
  if (res.getResponseCode() >= 300) throw new Error('No se pudo subir: HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
  Logger.log('Subido ' + r.mes + ': blanco neto ' + r.e1 + ' · DEMO con IVA ' + r.e2);
}

// Costo logístico del mes: se convierte el Excel a hoja de Google (así se recalculan sus fórmulas) y se lee la hoja Totales.
function calcularCosto_() {
  var mes = Utilities.formatDate(new Date(), TZ, 'yyyy-MM'), it = DriveApp.getFolderById(CARPETA_COSTO_ID).getFiles(), elegido = null;
  while (it.hasNext()) {
    var a = it.next(); if (!/presupuesto transporte/i.test(a.getName()) || !/\.xlsx$/i.test(a.getName())) continue;
    if (!elegido || a.getLastUpdated() > elegido.getLastUpdated()) elegido = a;
  }
  if (!elegido) throw new Error('No encontré el Excel "presupuesto transporte" en la carpeta.');
  var blob = elegido.getBlob(), temp = null;
  try {
    if (typeof Drive.Files.insert === 'function') temp = Drive.Files.insert({ title: 'tmp_costo', mimeType: MimeType.GOOGLE_SHEETS }, blob, { convert: true });
    else temp = Drive.Files.create({ name: 'tmp_costo', mimeType: MimeType.GOOGLE_SHEETS }, blob);
    var ss = SpreadsheetApp.openById(temp.id); SpreadsheetApp.flush();
    var t = ss.getSheetByName('Totales'), g = function (c) { return Number(t.getRange(c).getValue()) || 0; };
    return { mes: mes, archivo: elegido.getName(), costo: Math.round(g('B13')), nico: Math.round(g('B35')), nati: Math.round(g('B9')), extras: Math.round(g('B11')), marcos: Math.round(g('B12')) };
  } finally { if (temp) { try { DriveApp.getFileById(temp.id).setTrashed(true); } catch (e) {} } }
}
function probarCosto() { var c = calcularCosto_(); Logger.log(c.archivo + ' · costo ' + c.costo + ' (Nico ' + c.nico + ', Nati y Leo ' + c.nati + ', Extras ' + c.extras + ', Marcos ' + c.marcos + ')'); }
function subirCosto() {
  var c = calcularCosto_();
  var res = UrlFetchApp.fetch(prop_('SUPA_URL') + '/rest/v1/rpc/costo_subir', { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { apikey: prop_('SUPA_ANON'), Authorization: 'Bearer ' + prop_('SUPA_ANON') },
    payload: JSON.stringify({ p_token: prop_('VENTAS_TOKEN'), p_mes: c.mes, p_costo: c.costo, p_nico: c.nico, p_nati: c.nati, p_extras: c.extras, p_marcos: c.marcos }) });
  if (res.getResponseCode() >= 300) throw new Error('No se pudo subir el costo: HTTP ' + res.getResponseCode() + ' ' + res.getContentText().slice(0, 200));
  Logger.log('Costo subido ' + c.mes + ': ' + c.costo);
}
function subirTodo() { subirVentas(); subirCosto(); }

// Los Excel se generan temprano (alrededor de las 7): se revisa de lunes a sábado a las 8, 11 y 15.
function instalarActivador() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['subirVentas', 'subirTodo'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  [8, 11, 15].forEach(function (h) { ScriptApp.newTrigger('subirTodo').timeBased().everyDays(1).atHour(h).inTimezone(TZ).create(); });
}
