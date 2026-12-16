// App de Administración FitNut — GitHub Pages + Supabase
const cfg = window.APP_CONFIG;
const sb = supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
let perfil = null, herramientas = [], vista = 'inicio';

// ───────── utilidades ─────────
const $ = id => document.getElementById(id);
function el(tag, attrs = {}, ...hijos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  hijos.flat().forEach(h => h != null && e.append(h.nodeType ? h : String(h)));
  return e;
}
const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const esJefa = () => perfil?.rol === 'jefa';
function fechaLarga(d) {
  return d.toLocaleDateString('es-AR', { weekday: 'long', day: 'numeric', month: 'long' });
}
function ultimoHabil(d) {
  const u = new Date(d.getFullYear(), d.getMonth() + 1, 0);
  while (u.getDay() === 0 || u.getDay() === 6) u.setDate(u.getDate() - 1);
  return u.getDate() === d.getDate();
}

// ───────── login ─────────
$('form-login').addEventListener('submit', async ev => {
  ev.preventDefault();
  $('login-error').textContent = '';
  const usuario = $('usuario').value.trim().toLowerCase();
  const mapa = cfg.USUARIOS || {};
  const email = usuario.includes('@') ? usuario : (mapa[usuario.toLowerCase()] || `${usuario}@${cfg.DOMINIO_USUARIOS}`);
  const { error } = await sb.auth.signInWithPassword({ email, password: $('clave').value });
  if (error) { $('login-error').textContent = 'Usuario o contraseña incorrectos.'; return; }
  iniciar();
});
$('ir-pedir').addEventListener('click', ev => { ev.preventDefault(); $('form-login').classList.add('oculto'); $('form-pedir').classList.remove('oculto'); });
$('ir-login').addEventListener('click', ev => { ev.preventDefault(); $('form-pedir').classList.add('oculto'); $('form-login').classList.remove('oculto'); });
$('form-pedir').addEventListener('submit', async ev => {
  ev.preventDefault();
  const msg = $('pedir-msg'); msg.textContent = '';
  const { error } = await sb.auth.signUp({
    email: $('p-email').value.trim().toLowerCase(), password: $('p-clave').value,
    options: { data: { nombre: $('p-nombre').value.trim() }, emailRedirectTo: location.origin + location.pathname }
  });
  if (error) { msg.textContent = 'No se pudo pedir el acceso: ' + error.message; return; }
  await sb.auth.signOut();
  msg.textContent = 'Listo. Si te llega un mail, confirmalo. Vas a poder entrar cuando la jefa de administración te autorice.';
});
$('salir').addEventListener('click', async () => { await sb.auth.signOut(); location.reload(); });

$('cambiar-clave').addEventListener('click', () => mostrar('clave'));

function verClave(c) {
  const n1 = el('input', { type: 'password', placeholder: 'Contraseña nueva', minlength: 8, required: true, autocomplete: 'new-password' });
  const n2 = el('input', { type: 'password', placeholder: 'Repetir contraseña nueva', minlength: 8, required: true, autocomplete: 'new-password' });
  const aviso = el('p', { class: 'msg' });
  const form = el('form', { class: 'tarjeta', onsubmit: async ev => {
    ev.preventDefault();
    if (n1.value !== n2.value) { aviso.textContent = 'Las dos contraseñas no coinciden.'; return; }
    if (n1.value.length < 8) { aviso.textContent = 'Usá al menos 8 caracteres.'; return; }
    const { error } = await sb.auth.updateUser({ password: n1.value });
    if (error) { aviso.textContent = 'No se pudo cambiar: ' + error.message; return; }
    n1.value = n2.value = '';
    aviso.textContent = 'Listo, la contraseña quedó cambiada. La próxima vez entrás con la nueva.';
  } },
    el('p', {}, 'Elegí una contraseña nueva de al menos 8 caracteres.'),
    n1, n2, el('button', { type: 'submit' }, 'Guardar contraseña'), aviso);
  c.append(form);
}

async function iniciar() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) { $('login').classList.remove('oculto'); $('app').classList.add('oculto'); return; }
  const { data } = await sb.from('perfiles').select('*').eq('id', session.user.id).single();
  if (!data) { $('login-error').textContent = 'Tu usuario no tiene perfil cargado. Avisale a la jefa de administración.'; await sb.auth.signOut(); return; }
  if (data.rol === 'pendiente') { $('login-error').textContent = 'Tu cuenta todavía espera la autorización de la jefa de administración.'; await sb.auth.signOut(); return; }
  perfil = data;
  const h = await sb.from('herramientas').select('*').order('orden');
  herramientas = h.data || [];
  $('login').classList.add('oculto'); $('app').classList.remove('oculto');
  $('quien').textContent = `${perfil.nombre} · ${perfil.rol === 'jefa' ? 'Jefa de administración' : 'Pasante'}`;
  armarMenu(); mostrar('inicio');
}

// ───────── menú ─────────
const MODULOS = { calendario: verCalendario, mensajes: verMensajes, mati: verMati, pedidos: verPedidos, cobranzas: verCobranzas };
function armarMenu() {
  const items = [{ id: 'inicio', nombre: 'Inicio' }, ...herramientas];
  if (esJefa()) items.push({ id: 'usuarios', nombre: 'Usuarios' });
  $('menu').replaceChildren(...items.map(i =>
    el('button', { 'data-id': i.id, onclick: () => mostrar(i.id) }, i.nombre)));
}
function mostrar(id) {
  vista = id;
  document.querySelectorAll('#menu button').forEach(b => b.classList.toggle('activo', b.dataset.id === id));
  const h = herramientas.find(x => x.id === id);
  $('titulo').textContent = h ? h.nombre : ({ clave: 'Cambiar contraseña', usuarios: 'Usuarios y autorizaciones' }[id] || 'Inicio');
  const c = $('contenido'); c.replaceChildren();
  if (id === 'inicio') return verInicio(c);
  if (id === 'clave') return verClave(c);
  if (id === 'usuarios' && esJefa()) return verUsuarios(c);
  if (MODULOS[id]) return MODULOS[id](c, h);
  verExterna(c, h);
}

function botonAbrir(h) {
  return h?.url ? el('a', { href: h.url, target: '_blank', rel: 'noopener' },
    el('button', { class: 'sec' }, 'Abrir herramienta')) : null;
}

function verInicio(c) {
  c.append(el('div', { class: 'grilla' }, herramientas.map(h =>
    el('div', { class: 'tarjeta' },
      el('strong', {}, h.nombre),
      el('span', {}, h.descripcion || ''),
      el('span', { class: 'fuente' }, 'Sale de: ' + (h.fuente || '—')),
      el('div', {}, el('button', { onclick: () => mostrar(h.id) }, 'Entrar'))))));
}

function verExterna(c, h) {
  c.append(el('div', { class: 'tarjeta' },
    el('p', {}, h.descripcion || ''),
    el('p', { class: 'fuente' }, 'Sale de: ' + (h.fuente || '—')),
    el('p', { class: 'fuente' }, 'Por ahora esta herramienta sigue funcionando en Google Apps Script y se abre en otra pestaña.'),
    botonAbrir(h)));
}

// ───────── Calendario de Juan ─────────
let diaCal = new Date();
async function verCalendario(c, h) {
  const fecha = iso(diaCal);
  const [t, ti] = await Promise.all([
    sb.from('cal_tareas').select('*').eq('activa', true).order('orden'),
    sb.from('cal_tildes').select('*').eq('fecha', fecha)
  ]);
  const dow = diaCal.getDay();
  const habil = dow >= 1 && dow <= 5;
  const tareas = (t.data || []).filter(x =>
    x.repeticion === 'unica' ? x.fecha === fecha :
    !habil ? false :
    x.repeticion === 'diaria' ? true :
    x.repeticion === 'semanal' ? x.dia_semana === dow :
    x.repeticion === 'mensual' ? x.dia_mes === diaCal.getDate() :
    x.repeticion === 'ultimo_habil' ? ultimoHabil(diaCal) : false);
  const hechas = new Set((ti.data || []).filter(x => x.hecha).map(x => x.tarea_id));
  const pct = tareas.length ? Math.round(100 * tareas.filter(x => hechas.has(x.id)).length / tareas.length) : 0;

  const mover = n => { diaCal.setDate(diaCal.getDate() + n); mostrar('calendario'); };
  c.append(el('div', { class: 'tarjeta' },
    el('div', { class: 'dias' },
      el('button', { class: 'sec mini', onclick: () => mover(-1) }, '←'),
      el('button', { class: 'sec mini', onclick: () => { diaCal = new Date(); mostrar('calendario'); } }, 'Hoy'),
      el('button', { class: 'sec mini', onclick: () => mover(1) }, '→'),
      el('h2', { style: 'margin:0 0 0 8px;text-transform:capitalize' }, fechaLarga(diaCal))),
    el('div', { class: 'barra' }, el('div', { style: `width:${pct}%` })),
    ['rutina', 'dia', 'cierre'].map(tipo => {
      const lista = tareas.filter(x => x.tipo === tipo);
      if (!lista.length) return null;
      return el('div', {},
        el('p', { class: 'marca' }, { rutina: 'RUTINA DIARIA · EN ESTE ORDEN', dia: 'TAREAS DEL DÍA', cierre: 'CIERRE DE MES' }[tipo]),
        lista.map((x, i) => el('div', { class: 'fila' + (hechas.has(x.id) ? ' hecha' : '') },
          el('input', { type: 'checkbox', checked: hechas.has(x.id), onchange: async e => {
            if (e.target.checked) await sb.from('cal_tildes').upsert({ tarea_id: x.id, fecha, hecha: true });
            else await sb.from('cal_tildes').delete().match({ tarea_id: x.id, fecha });
            mostrar('calendario');
          } }),
          el('span', { class: 'txt' }, (tipo === 'rutina' ? (i + 1) + '. ' : '') + x.titulo),
          x.repeticion !== 'unica' ? el('span', { class: 'etq ' + tipo }, x.repeticion.replace('_', ' ')) : null,
          el('button', { class: 'sec mini', title: 'Eliminar', onclick: async () => {
            if (!confirm(x.repeticion === 'unica' ? '¿Eliminar esta tarea?' : '¿Eliminar esta tarea de todos los días en que se repite?')) return;
            await sb.from('cal_tareas').update({ activa: false }).eq('id', x.id); mostrar('calendario');
          } }, '✕'))));
    }),
    tareas.length ? null : el('p', { class: 'fuente' }, habil ? 'No hay tareas para este día.' : 'Fin de semana.')));

  // Agregar tarea (jefa y pasante)
  const titulo = el('input', { placeholder: 'Nueva tarea' });
  const tipo = el('select', {}, el('option', { value: 'dia' }, 'Tarea del día'), el('option', { value: 'rutina' }, 'Rutina'), el('option', { value: 'cierre' }, 'Cierre de mes'));
  const rep = el('select', {},
    el('option', { value: 'unica' }, 'Solo este día'), el('option', { value: 'diaria' }, 'Todos los días hábiles'),
    el('option', { value: 'semanal' }, 'Cada semana, este día'), el('option', { value: 'mensual' }, 'Cada mes, este número de día'),
    el('option', { value: 'ultimo_habil' }, 'Último día hábil del mes'));
  c.append(el('div', { class: 'tarjeta' }, el('h2', { style: 'margin-top:0' }, 'Agregar tarea'),
    el('div', { class: 'form-linea' }, titulo, tipo, rep,
      el('button', { onclick: async () => {
        if (!titulo.value.trim()) return;
        await sb.from('cal_tareas').insert({
          titulo: titulo.value.trim(), tipo: tipo.value, repeticion: rep.value,
          fecha: rep.value === 'unica' ? fecha : null,
          dia_semana: rep.value === 'semanal' ? dow : null,
          dia_mes: rep.value === 'mensual' ? diaCal.getDate() : null,
          orden: 100 });
        mostrar('calendario');
      } }, 'Agregar'))));
  c.append(el('p', { class: 'fuente' }, 'Los botones de actualizar cuentas del calendario viejo siguen en la herramienta original. '), botonAbrir(h));
}

// ───────── Mensajes de Cobranza ─────────
async function verMensajes(c, h) {
  const hoy = iso(new Date());
  const [m, e] = await Promise.all([
    sb.from('msg_mensajes').select('*').order('orden'),
    sb.from('msg_envios').select('*').eq('fecha', hoy)
  ]);
  const enviados = new Set((e.data || []).map(x => x.mensaje_id));
  c.append(el('div', { class: 'tarjeta' },
    el('p', { class: 'fuente' }, 'Los mensajes con la deuda del día se siguen armando en la herramienta original. Acá van los textos fijos e indicaciones' + (esJefa() ? ', que solo vos podés cambiar.' : ', que solo la jefa de administración puede cambiar.')),
    botonAbrir(h)));

  (m.data || []).forEach(x => {
    const tarjeta = el('div', { class: 'tarjeta' },
      el('strong', {}, x.destinatario + (x.titulo ? ' · ' + x.titulo : '')),
      el('pre', { class: 'msg' }, x.texto),
      el('div', { class: 'form-linea' },
        el('button', { class: 'sec', onclick: () => navigator.clipboard.writeText(x.texto) }, 'Copiar'),
        enviados.has(x.id) ? el('span', { class: 'etq' }, 'Enviado hoy') :
          el('button', { onclick: async () => { await sb.from('msg_envios').insert({ mensaje_id: x.id, fecha: hoy }); mostrar('mensajes'); } }, 'Marcar enviado'),
        esJefa() ? el('button', { class: 'sec', onclick: () => editarMensaje(x) }, 'Editar') : null,
        esJefa() ? el('button', { class: 'sec', onclick: async () => { if (confirm('¿Eliminar este mensaje?')) { await sb.from('msg_mensajes').delete().eq('id', x.id); mostrar('mensajes'); } } }, 'Eliminar') : null));
    c.append(tarjeta);
  });
  if (esJefa()) c.append(el('button', { onclick: () => editarMensaje({}) }, 'Agregar mensaje'));
}
function editarMensaje(x) {
  const c = $('contenido');
  const dest = el('input', { value: x.destinatario || '', placeholder: 'Para quién (Vendedores, Gonzalo, Matías…)' });
  const tit = el('input', { value: x.titulo || '', placeholder: 'Título (opcional)' });
  const txt = el('textarea', {}, x.texto || '');
  c.replaceChildren(el('div', { class: 'tarjeta' }, dest, el('br'), tit, el('br'), txt, el('br'),
    el('div', { class: 'form-linea' },
      el('button', { onclick: async () => {
        const fila = { destinatario: dest.value.trim(), titulo: tit.value.trim() || null, texto: txt.value, actualizado: new Date().toISOString() };
        if (!fila.destinatario || !fila.texto.trim()) return;
        if (x.id) await sb.from('msg_mensajes').update(fila).eq('id', x.id);
        else await sb.from('msg_mensajes').insert(fila);
        mostrar('mensajes');
      } }, 'Guardar'),
      el('button', { class: 'sec', onclick: () => mostrar('mensajes') }, 'Cancelar'))));
}

// ───────── Reunión con Matías ─────────
async function verMati(c, h) {
  const { data } = await sb.from('mati_notas').select('*').order('estado').order('fecha', { ascending: false });
  c.append(el('div', { class: 'tarjeta' },
    el('p', {}, 'Clientes de Mati (a cobrar, sugeridos e incobrables) sigue en la herramienta original.'),
    botonAbrir(h)));
  const cli = el('input', { placeholder: 'Cliente (opcional)' });
  const tema = el('input', { placeholder: 'Tema para la reunión' });
  c.append(el('div', { class: 'tarjeta' }, el('h2', { style: 'margin-top:0' }, 'Temas para la reunión'),
    el('div', { class: 'form-linea' }, cli, tema,
      el('button', { onclick: async () => { if (!tema.value.trim()) return; await sb.from('mati_notas').insert({ cliente: cli.value.trim() || null, tema: tema.value.trim() }); mostrar('mati'); } }, 'Agregar')),
    (data || []).map(n => el('div', { class: 'fila' + (n.estado === 'cerrado' ? ' hecha' : '') },
      el('input', { type: 'checkbox', checked: n.estado === 'cerrado', onchange: async e => { await sb.from('mati_notas').update({ estado: e.target.checked ? 'cerrado' : 'abierto' }).eq('id', n.id); mostrar('mati'); } }),
      el('span', { class: 'txt' }, (n.cliente ? n.cliente + ': ' : '') + n.tema),
      el('span', { class: 'fuente' }, n.fecha.split('-').reverse().join('/'))))));
}

iniciar();

// ───────── Usuarios y autorizaciones (solo jefa) ─────────
async function verUsuarios(c) {
  const { data, error } = await sb.from('perfiles').select('*').order('rol').order('nombre');
  if (error) { c.append(el('p', { class: 'error' }, 'No se pudieron cargar los usuarios.')); return; }
  const pend = data.filter(p => p.rol === 'pendiente').length;
  c.append(el('p', {}, pend ? `Hay ${pend} cuenta(s) esperando autorización.` : 'No hay cuentas esperando autorización.'));
  const nombres = { jefa: 'Jefa de administración', pasante: 'Pasante', pendiente: 'Sin autorizar' };
  data.forEach(p => {
    const sel = el('select', {}, ['pendiente', 'pasante', 'jefa'].map(r => el('option', { value: r, selected: r === p.rol }, nombres[r])));
    const aviso = el('span', { class: 'fuente' });
    const yo = p.id === perfil.id;
    if (yo) sel.disabled = true;
    c.append(el('div', { class: 'tarjeta form-linea' },
      el('div', {}, el('strong', {}, p.nombre), el('br'), el('span', { class: 'fuente' }, p.email || p.usuario)),
      sel,
      el('button', { disabled: yo, onclick: async () => {
        const { error } = await sb.from('perfiles').update({ rol: sel.value }).eq('id', p.id);
        aviso.textContent = error ? 'No se pudo guardar.' : 'Guardado.';
      } }, yo ? 'Sos vos' : 'Guardar'),
      aviso));
  });
}
