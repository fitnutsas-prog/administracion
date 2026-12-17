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
