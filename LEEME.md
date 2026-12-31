# App de Administración FitNut

App propia del área administrativa, separada de la App Vendedores. GitHub Pages para la página y Supabase para el login y los datos.

- Jefa (usuario administracion): ve todo, edita Mensajes de Cobranza y Reunión con Matías, y autoriza cuentas nuevas en Usuarios.
- Pasante (usuario pasanteadm): Calendario, Mensajes (copiar y marcar enviado) y Control de pedidos.
- Cualquiera puede pedir acceso desde la pantalla de ingreso; no ve nada hasta que la jefa le asigna un rol.

## Control de pedidos
- `pedidos-app.js`: módulo de la app. Los datos los sigue armando la tarea programada y los deja en el Apps Script "Control de Pedidos FitNut" (que no se toca). La app los trae con `?formato=json`, guarda cada control en `ped_control` y lo que se hace con cada pedido en `ped_gest`.
- Tablas: `sql/pedidos.sql` (se corre una vez en el editor SQL de Supabase).
- `sql/pedidos_subida.sql`: función `ped_subir` para que la tarea programada deje el control directo en la base (con una clave propia que genera la base y se guarda solo en la PC). La app usa lo más nuevo entre la base y el script viejo.

## Control de precios y stock
`precios-app.js` muestra la salida `?formato=json` del script "Control de precios y stock" (que sigue consultando Chess) dentro de la app, sin iframe: faltantes de precio, venta menor o igual a compra y productos repetidos. No guarda nada en la base. "Actualizar" pide `forzar=1`.

Precios y stock, modo directo: si en la pantalla se cargan usuario y clave de la API de Chess (quedan solo en el navegador, localStorage `pr_chess`), la app consulta Chess (articulos, stock, listaPrecios) sin pasar por el script. Los precios de compra salen de las plantillas, que lee el script. Si Chess falla, vuelve al script.

## Calendario de Juan
Se cargan solas (la primera vez que la jefa lo abre) las tareas que traía el script viejo: rutina 1 a 7, tareas fijas de cada día de la semana y cierre de mes (último día hábil), más la lista "si sobra tiempo". Abajo hay un mes completo lunes a viernes. El cartel de novedades y objetivo del mes usa la tabla `cal_aviso` (sql/calendario.sql, la crea Victoria en Supabase); lo edita solo la jefa.

## Indicadores del Inicio (no cambiar salvo que Victoria lo pida)
- **Cuentas corrientes**: % que subió o bajó en 24 horas, de un mediodía al siguiente.
- **Días en la calle** = deuda ÷ venta diaria promedio.
  - Deuda: es el "Requiere gestión hoy" de Chess, o sea la suma del Saldo de los clientes con Prioridad 1 del Excel por_prioridad (no la columna Vencido). La app guarda la prioridad en cada fila de `cob_deuda` (`pr`).
  - Venta diaria: ventas netas sin IVA de la empresa 1 más ventas de la empresa 2 (DEMO) con IVA, sin anuladas, dividido los días hábiles del mes (lunes a viernes, contando hoy, sin descontar feriados). Las ventas se cargan tocando la tarjeta con los archivos ventas_AAAA-MM-DD.xlsx.
- El tercer indicador está por definirse.
- **Costo logístico** = (Nico Aliaga prorrateado por días hábiles + Nati y Leo + Extras + Marcos) ÷ las mismas ventas de Días en la calle. Se calcula igual que la hoja Totales del Excel "presupuesto transporte"; la jefa lo carga tocando la tarjeta y elige ese Excel (se guarda en `cob_config` clave `COSTO_LOG`).
- Costo logístico, lectura automática: la jefa conecta su cuenta de Google una vez (tarjeta del Inicio). El ID de cliente de Google (público, no es un secreto) se guarda en `cob_config` clave `GOOGLE_CLIENT_ID`; la app lee el Excel "presupuesto transporte" de la carpeta de Drive con permiso de solo lectura y guarda el resultado en `COSTO_LOG`.

## Plan Verano
`verano-app.js` (solo la jefa): controla los bultos sin cargo (Dolca original doypack 160 g, artículo 850, bonificado al 100%; el Suave no cuenta) contra el tope, 180 salvo que se cambie en la pantalla (`cob_config` clave `PLAN_VERANO_TOPE`).
- Tablas y función: `sql/plan-verano.sql`. La lista de clientes se carga aparte en Supabase; no va en el repo.
- Lo entregado se lee solo de Chess (`plan_verano_chess_actualizar`, 4 veces por día y al abrir la pantalla). Si un cliente fuera de la lista recibe el 100%, avisa y cuenta para el tope hasta que se marque "No es del plan".
- Cuenta del 1/1 al 31/3/2027. El día a día se ve en el módulo, en la solapa Plan Verano de Reunión con Matías y como indicador en el Inicio (hoy contra el día hábil anterior).
- Sin el OK de Administración no se asignan bultos. Al que tiene deuda vencida (`cob_deuda`) se le exige el pago antes de mandarle bultos: hay un texto para copiar, el OK es una excepción que pide confirmación, y si la deuda aparece después del OK hay que volver a aprobar.
