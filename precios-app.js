// Control de precios y stock como parte de la app (antes se veía solo la página del Apps Script "Control de precios y stock").
// El script sigue consultando Chess (stock y listas) y las plantillas de compra; la app trae su salida ?formato=json y la muestra
// con el mismo aspecto que el resto: faltantes, venta menor o igual a la compra y productos repetidos con distinto código.
(function(){
const ESTADOS = ['Completo', 'Falta compra', 'Falta venta', 'Falta compra y venta'];
const COLORES = ['#c9cec7', '#d99a2b', '#c4552d', '#7a1f1a'];
const nf = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 2 });
const pesos = new Intl.NumberFormat('es-AR', { style: 'currency', currency: 'ARS', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const quitar = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

let D = null, RAIZ = null, HERR = null, cargando = false, error = '';
let filtro = 'faltas', q = '', clave = 'codigo', dir = 1;

async function traer(forzar){
  const u = new URL(HERR.url);
  u.searchParams.set('formato', 'json');
  if (forzar) u.searchParams.set('forzar', '1');
  const r = await fetch(u.toString());
  if (!r.ok) throw new Error('El script respondió ' + r.status);
  const d = await r.json();
  if (d && d.error) throw new Error(d.error);
  return d;
}
async function cargar(forzar){
  if (cargando) return;
  cargando = true; error = ''; render();
  try { D = await traer(forzar); } catch (e) { error = e.message; }
  cargando = false; render();
}

const pasa = r => {
  if (filtro === 'faltas' && r.estado === 'Completo') return false;
  if (filtro === 'compra' && !/compra/.test(r.estado)) return false;
  if (filtro === 'venta' && !/venta/.test(r.estado)) return false;
  if (q && !quitar(r.codigo + ' ' + r.producto).includes(q)) return false;
  return true;
};
function orden(a, b){
  let x = a[clave], y = b[clave];
  if (x == null && y == null) return 0;
  if (x == null) return 1;
  if (y == null) return -1;
  if (clave === 'codigo') { x = Number(x); y = Number(y); }
  if (typeof x === 'string') return x.localeCompare(y, 'es') * dir;
  return (x - y) * dir;
}
const precio = v => v == null ? '<td class="n falta">Falta</td>' : `<td class="n">${pesos.format(v)}</td>`;
const pill = e => `<span class="pill ${e === 'Completo' ? 'ok' : e === 'Falta compra' ? 'med' : 'mal'}">${esc(e)}</span>`;
const fAR = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s || ''); return m ? m[3] + '/' + m[2] + '/' + m[1] : 'sin cargar'; };

function filasHTML(){
  const filas = D.filas || [];
  const vis = filas.filter(pasa).sort(orden);
  const cab = [['codigo', 'Código'], ['producto', 'Producto'], ['bultos', 'Bultos', 1], ['unidades', 'Unidades', 1], ['compra', 'Compra', 1], ['venta_l1', 'Lista 1 General', 1], ['venta_l2', 'Lista 2 Distri', 1], ['estado', 'Estado']];
  return `<p class="fuente">Mostrando ${nf.format(vis.length)} de ${nf.format(filas.length)} artículos con stock.</p>
  <div class="tabla-sc"><table><thead><tr>${cab.map(([k, t, n]) => `<th data-sort="${k}" class="${n ? 'n' : ''}">${t}${clave === k ? (dir === 1 ? ' ↑' : ' ↓') : ''}</th>`).join('')}</tr></thead>
  <tbody>${vis.map(r => `<tr><td>${esc(r.codigo)}</td><td>${esc(r.producto)}</td><td class="n">${nf.format(r.bultos)}</td><td class="n">${nf.format(r.unidades)}</td>${precio(r.compra)}${precio(r.venta_l1)}${precio(r.venta_l2)}<td>${pill(r.estado)}</td></tr>`).join('')}</tbody></table></div>`;
}
function render(){
  if (!RAIZ) return;
  const foco = document.activeElement && document.activeElement.id === 'prBuscar';
  if (!D) {
    RAIZ.innerHTML = error
      ? `<div class="tarjeta"><p class="error">No pude traer los datos: ${esc(error)}</p><button data-act="reint">Reintentar</button></div>`
      : '<p class="fuente">Consultando Chess… puede tardar unos segundos.</p>';
    return;
  }
  const filas = D.filas || [], grupos = D.repetidos || [];
  const faltas = filas.filter(r => r.estado !== 'Completo').length;
  const sinCompra = filas.filter(r => r.compra == null).length;
  const sinVenta = filas.filter(r => r.venta_l1 == null || r.venta_l2 == null).length;
  const baja = [];
  filas.forEach(r => [['Lista 1 General', r.venta_l1], ['Lista 2 Distri', r.venta_l2]].forEach(([l, v]) => { if (r.compra != null && v != null && v <= r.compra) baja.push({ r, lista: l, venta: v }); }));
  const nbaja = new Set(baja.map(b => b.r.codigo)).size;
  const gen = D.generado ? new Date(D.generado).toLocaleString('es-AR', { dateStyle: 'short', timeStyle: 'short' }).replace(/\.$/, '') : '—';
  const cuentas = ESTADOS.map(e => filas.filter(r => r.estado === e).length);
  const kp = (t, n, c) => `<div>${t}<b class="${n > 0 && c ? c : ''}">${nf.format(n)}</b></div>`;
  RAIZ.innerHTML = `
  <div class="pr-top"><div><b>${nf.format(faltas)}</b> de los <b>${nf.format(filas.length)}</b> artículos con stock tienen algún precio sin cargar.
    <div class="fuente">Stock y precios de venta consultados a Chess el ${esc(gen)}. Precios de compra de las plantillas del ${fAR(D.compra_fecha)}. Solo productos activos, sin exhibidores ni material POP.</div></div>
    <button data-act="act" ${cargando ? 'disabled' : ''}>${cargando ? 'Actualizando…' : 'Actualizar'}</button></div>
  ${error ? `<div class="aviso">No pude actualizar: ${esc(error)}. Se muestran los últimos datos.</div>` : ''}
  <div class="kp">${kp('Con stock', filas.length)}${kp('Sin precio de compra', sinCompra, 'v')}${kp('Sin precio de venta', sinVenta, 'v')}${kp('Venta menor o igual a compra', nbaja, 'v')}${kp('Productos repetidos', grupos.length, 'v')}</div>
  <div class="tarjeta"><h3>Estado de los artículos con stock</h3>
    <div class="bar">${cuentas.map((n, i) => n ? `<i style="flex:${n} 1 0;background:${COLORES[i]}" title="${ESTADOS[i]}: ${n}"></i>` : '').join('')}</div>
    <div class="leg">${ESTADOS.map((e, i) => `<span><i style="background:${COLORES[i]}"></i>${e} <b>${nf.format(cuentas[i])}</b></span>`).join('')}</div></div>
  <div class="tarjeta"><h3>Qué hay que cargar</h3>
    <p class="fuente">Un artículo con stock y sin precio de compra o de venta en alguna lista aparece como faltante. Tocá una columna para ordenar.</p>
    <div class="pr-bar">${[['faltas', 'Con faltantes'], ['compra', 'Sin compra'], ['venta', 'Sin venta'], ['todos', 'Todos']].map(([k, t]) => `<button class="chipb ${filtro === k ? 'on' : ''}" data-filtro="${k}">${t}</button>`).join('')}
      <input type="search" id="prBuscar" placeholder="Buscar por código o producto" value="${esc(q)}"></div>
    ${filasHTML()}</div>
  <div class="tarjeta"><h3>Venta menor o igual a la compra</h3>
    <p class="fuente">Precio base de venta contra precio de compra neto, por lista. Conviene revisar estos casos.</p>
    ${baja.length ? `<div class="tabla-sc"><table><thead><tr><th>Código</th><th>Producto</th><th>Lista</th><th class="n">Compra</th><th class="n">Venta</th></tr></thead><tbody>${baja.map(b => `<tr><td>${esc(b.r.codigo)}</td><td>${esc(b.r.producto)}</td><td>${b.lista}</td><td class="n">${pesos.format(b.r.compra)}</td><td class="n falta">${pesos.format(b.venta)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="fuente">Ningún artículo se vende por debajo de su compra.</p>'}</div>
  <div class="tarjeta"><h3>Mismo producto con distinto código</h3>
    <p class="fuente">El mismo producto cargado con dos códigos, donde al menos dos tienen stock o precio. Debería quedar con stock y precios un solo código.</p>
    ${grupos.length ? `<div class="tabla-sc"><table><thead><tr><th>Descripción</th><th>Código</th><th class="n">Bultos</th><th class="n">Unidades</th><th class="n">Compra</th><th class="n">Lista 1 General</th><th class="n">Lista 2 Distri</th></tr></thead><tbody>${grupos.map(g => g.codigos.map((x, i) => `<tr${i === 0 ? ' class="sep"' : ''}><td>${esc(x.descripcion)}</td><td>${esc(x.codigo)}</td><td class="n">${nf.format(x.bultos)}</td><td class="n">${nf.format(x.unidades)}</td>${[x.compra, x.venta_l1, x.venta_l2].map(v => v == null ? '<td class="n fuente">Sin precio</td>' : `<td class="n">${pesos.format(v)}</td>`).join('')}</tr>`).join('')).join('')}</tbody></table></div>` : '<p class="fuente">No hay ningún producto repetido con stock o precios.</p>'}</div>`;
  if (foco) { const i = document.getElementById('prBuscar'); if (i) { i.focus(); i.setSelectionRange(q.length, q.length); } }
}
function clic(e){
  const b = e.target.closest('[data-act],[data-filtro],[data-sort]'); if (!b) return;
  if (b.dataset.act === 'act') cargar(true);
  else if (b.dataset.act === 'reint') cargar(false);
  else if (b.dataset.filtro) { filtro = b.dataset.filtro; render(); }
  else if (b.dataset.sort) { dir = clave === b.dataset.sort ? -dir : 1; clave = b.dataset.sort; render(); }
}
const CSS = `
#pr .pr-top{display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin:4px 0 12px}
#pr .pr-bar{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin:8px 0}
#pr .chipb{background:#fff;color:var(--texto);border:1px solid var(--borde);border-radius:999px;padding:4px 10px;font-size:13px;font-weight:500}
#pr .chipb.on{background:var(--hl);border-color:var(--marca);color:var(--marca);font-weight:700}
#pr input[type=search]{flex:1 1 200px;max-width:320px}
#pr h3{margin:0 0 4px;font-size:15px}
#pr .kp{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin-bottom:12px}
#pr .kp div{background:#fff;border:1px solid var(--borde);border-radius:10px;padding:10px 12px;font-size:12px;color:var(--suave)}
#pr .kp b{display:block;font-size:20px;color:var(--texto)}#pr .kp b.v{color:var(--rojo)}
#pr .aviso{background:#fff4e0;border:1px solid #f3d9a8;border-radius:10px;padding:8px 12px;font-size:13px;margin-bottom:10px}
#pr .bar{display:flex;gap:2px;height:18px;border-radius:4px;overflow:hidden;margin-top:8px}#pr .bar i{min-width:6px}
#pr .leg{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:8px;font-size:12px;color:var(--suave)}#pr .leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:5px}#pr .leg b{color:var(--texto)}
#pr .tabla-sc{overflow:auto;max-height:30rem;border:1px solid var(--borde);border-radius:8px}
#pr table{width:100%;border-collapse:collapse;font-size:13px}#pr th,#pr td{padding:6px 8px;border-bottom:1px solid #eef0f5;text-align:left;vertical-align:top}
#pr th{position:sticky;top:0;background:#fff;font-size:11px;text-transform:uppercase;color:var(--suave);cursor:pointer;white-space:nowrap}
#pr .n{text-align:right;white-space:nowrap}#pr .falta{color:var(--rojo);font-weight:600}#pr tr.sep td{border-top:2px solid var(--borde)}
#pr .pill{border-radius:999px;padding:2px 8px;font-size:12px;font-weight:600;white-space:nowrap;background:var(--hl);color:var(--marca)}
#pr .pill.mal{background:#fdecea;color:var(--rojo)}#pr .pill.med{background:#fff4e0;color:var(--naranja)}#pr .pill.ok{background:#e7f4ec;color:var(--acento)}
`;
window.verPreciosApp = function(c, h){
  HERR = h || HERR;
  if (!HERR || !HERR.url) return c.append(el('p', { class: 'error' }, 'Esta herramienta no tiene link cargado.'));
  if (!document.getElementById('prCss')) { const st = document.createElement('style'); st.id = 'prCss'; st.textContent = CSS; document.head.appendChild(st); }
  RAIZ = el('div', { id: 'pr' });
  RAIZ.addEventListener('click', clic);
  RAIZ.addEventListener('input', e => { if (e.target.id === 'prBuscar') { q = quitar(e.target.value.trim()); render(); } });
  c.append(RAIZ, el('p', { class: 'fuente' }, 'Los datos los arma el script con Chess y las plantillas de compra. ',
    el('a', { href: HERR.url, target: '_blank', rel: 'noopener' }, 'Ver la herramienta original')));
  render();
  cargar(false);
};
})();
