-- Ventas, bonificaciones, costo y detalle por producto (versión 3, con kilos y el mes anterior: se puede volver a correr aunque ya hayas corrido la anterior, no borra nada): Supabase consulta la API de Chess (ventas detalladas) y guarda un resumen por día y empresa.
-- Requiere haber corrido antes sql/chess.sql (usa la misma tabla chess_secreto con el usuario de Chess). No lleva claves.
create table if not exists public.chess_ventas_dia (
  fecha date not null,
  empresa int not null,            -- 1 = FIT NUT SAS (en blanco), 2 = DEMO; 0 = día sin ventas
  bruto numeric default 0,         -- suma de subtotalBruto
  bonif numeric default 0,         -- suma de subtotalBonificado (todas las bonificaciones)
  bonif_acc numeric default 0,     -- parte de la bonificación que viene de una acción comercial
  neto numeric default 0,          -- subtotalNeto (sin IVA)
  final numeric default 0,         -- subtotalFinal (con IVA)
  costo numeric default 0,         -- costo de la mercadería vendida: precio de compra x cantidad
  sin_costo numeric default 0,     -- neto de las líneas que no traen costo (combos)
  lineas int default 0,
  ts timestamptz default now(),
  primary key (fecha, empresa)
);
alter table public.chess_ventas_dia add column if not exists kilos numeric;   -- kilos vendidos (devoluciones restan); vacío = día guardado antes de la versión 3, se vuelve a pedir solo
alter table public.chess_ventas_dia enable row level security;
drop policy if exists chess_ventas_dia_r on public.chess_ventas_dia;
create policy chess_ventas_dia_r on public.chess_ventas_dia for select to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));

-- Detalle por producto (para el análisis de margen y mix)
create table if not exists public.chess_ventas_art (
  fecha date not null,
  empresa int not null,
  id_articulo int not null,        -- 0 = marca de "día ya consultado"
  articulo text,
  proveedor text,
  cant numeric default 0,          -- bultos vendidos (cantidadesTotal)
  bruto numeric default 0,
  bonif numeric default 0,
  neto numeric default 0,
  final numeric default 0,
  costo numeric default 0,
  sin_costo numeric default 0,
  primary key (fecha, empresa, id_articulo)
);
alter table public.chess_ventas_art add column if not exists kilos numeric;
alter table public.chess_ventas_art enable row level security;
drop policy if exists chess_ventas_art_r on public.chess_ventas_art;
create policy chess_ventas_art_r on public.chess_ventas_art for select to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));

-- Resumen por producto de un período (lo usa la pantalla de Margen bruto)
create or replace function public.chess_margen(p_desde date, p_hasta date) returns jsonb
language sql security definer set search_path = public as $f$
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from (
    select empresa, id_articulo, max(articulo) as articulo, max(proveedor) as proveedor,
           sum(cant) as cant, sum(bruto) as bruto, sum(bonif) as bonif, sum(neto) as neto, sum(final) as final, sum(costo) as costo, sum(sin_costo) as sin_costo
    from chess_ventas_art
    where fecha between p_desde and p_hasta and id_articulo > 0
      and exists (select 1 from perfiles where id = auth.uid() and rol in ('jefa','pasante'))
    group by empresa, id_articulo
  ) t
$f$;
revoke all on function public.chess_margen(date, date) from public, anon;
grant execute on function public.chess_margen(date, date) to authenticated;

-- Kilos y venta por día (y kilos por proveedor) de un período: lo usa "Este mes contra el anterior" del Inicio
create or replace function public.chess_kilos(p_desde date, p_hasta date) returns jsonb
language sql security definer set search_path = public as $f$
  select case when exists (select 1 from perfiles where id = auth.uid() and rol in ('jefa','pasante')) then jsonb_build_object(
    'dias', (select coalesce(jsonb_agg(to_jsonb(t) order by t.fecha), '[]'::jsonb) from (
      select fecha, sum(kilos) as kilos, bool_and(kilos is not null) as listo, sum(case when empresa = 2 then final else neto end) as venta
      from chess_ventas_dia where fecha between p_desde and p_hasta group by fecha) t),
    'prov', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from (
      select fecha, coalesce(nullif(proveedor, ''), 'Otros') as proveedor, sum(kilos) as kilos
      from chess_ventas_art where fecha between p_desde and p_hasta and id_articulo > 0 and kilos <> 0 group by 1, 2) t)) end
$f$;
revoke all on function public.chess_kilos(date, date) from public, anon;
grant execute on function public.chess_kilos(date, date) to authenticated;

create or replace function public.chess_ventas_actualizar() returns jsonb
language plpgsql security definer set search_path = public, extensions set statement_timeout = '150s' as $$
declare
  base text := 'https://fitnut.chesserp.com/AR1175/web/api/chess/v1';
  u text; p text; r extensions.http_response; ck text; j jsonb; arr jsonb;
  hoy date := (now() at time zone 'America/Argentina/Cordoba')::date;
  d date; desde date; n int := 0;
begin
  if auth.uid() is not null and not exists (select 1 from perfiles where id = auth.uid() and rol in ('jefa','pasante')) then raise exception 'sin permiso'; end if;
  select usuario, clave into u, p from chess_secreto limit 1;
  if u is null then raise exception 'Falta cargar el usuario de Chess (tabla chess_secreto)'; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '60');
  r := extensions.http_post(base || '/auth/login', jsonb_build_object('usuario', u, 'password', p)::text, 'application/json');
  if r.status <> 200 then raise exception 'Chess no aceptó el usuario (%)', r.status; end if;
  ck := r.content::jsonb ->> 'sessionId';
  if ck is null then raise exception 'Chess no devolvió la sesión'; end if;
  desde := (date_trunc('month', hoy) - interval '1 month')::date;   -- este mes y el anterior, para poder comparar
  for d in select g::date from generate_series(hoy, desde, interval '-1 day') g loop   -- primero lo más nuevo
    -- los días ya guardados no se piden de nuevo, salvo los últimos 2 (pueden cambiar)
    if d < hoy - 1 and exists (select 1 from chess_ventas_dia where fecha = d and kilos is not null) then continue; end if;
    exit when n >= 20;  -- si faltan muchos días, el resto se completa en la próxima corrida
    j := chess_get(base || '/ventas/?fechaDesde=' || d || '&fechaHasta=' || d || '&empresas=1,2&detallado=true', ck);
    arr := coalesce(j -> 'dsReporteComprobantesApi' -> 'VentasResumen', '[]'::jsonb);
    delete from chess_ventas_dia where fecha = d;
    insert into chess_ventas_dia (fecha, empresa, bruto, bonif, bonif_acc, neto, final, costo, sin_costo, lineas, kilos)
    select d, (x ->> 'idEmpresa')::int,
      sum(coalesce((x ->> 'subtotalBruto')::numeric, 0)),
      sum(coalesce((x ->> 'subtotalBonificado')::numeric, 0)),
      sum(case when coalesce(x ->> 'acciones', '') <> '' then coalesce((x ->> 'subtotalBonificado')::numeric, 0) else 0 end),
      sum(coalesce((x ->> 'subtotalNeto')::numeric, 0)),
      sum(coalesce((x ->> 'subtotalFinal')::numeric, 0)),
      sum(coalesce((x ->> 'preciocomprant')::numeric, 0) * coalesce((x ->> 'cantidadesTotal')::numeric, 0)),
      sum(case when x ->> 'preciocomprant' is null then coalesce((x ->> 'subtotalNeto')::numeric, 0) else 0 end),
      count(*),
      sum(abs(coalesce((x ->> 'unimedtotal')::numeric, 0)) * case when x ->> 'idDocumento' ~ '^(DV|NC)' or coalesce((x ->> 'subtotalNeto')::numeric, 0) < 0 then -1 else 1 end)
    from jsonb_array_elements(arr) x
    where coalesce(x ->> 'anulado', 'NO') <> 'SI'
    group by 2;
    delete from chess_ventas_art where fecha = d;
    insert into chess_ventas_art (fecha, empresa, id_articulo, articulo, proveedor, cant, bruto, bonif, neto, final, costo, sin_costo, kilos)
    select d, (x ->> 'idEmpresa')::int, coalesce((x ->> 'idArticulo')::int, 0), max(x ->> 'dsArticulo'), max(x ->> 'proveedor'),
      sum(coalesce((x ->> 'cantidadesTotal')::numeric, 0)),
      sum(coalesce((x ->> 'subtotalBruto')::numeric, 0)),
      sum(coalesce((x ->> 'subtotalBonificado')::numeric, 0)),
      sum(coalesce((x ->> 'subtotalNeto')::numeric, 0)),
      sum(coalesce((x ->> 'subtotalFinal')::numeric, 0)),
      sum(coalesce((x ->> 'preciocomprant')::numeric, 0) * coalesce((x ->> 'cantidadesTotal')::numeric, 0)),
      sum(case when x ->> 'preciocomprant' is null then coalesce((x ->> 'subtotalNeto')::numeric, 0) else 0 end),
      sum(abs(coalesce((x ->> 'unimedtotal')::numeric, 0)) * case when x ->> 'idDocumento' ~ '^(DV|NC)' or coalesce((x ->> 'subtotalNeto')::numeric, 0) < 0 then -1 else 1 end)
    from jsonb_array_elements(arr) x
    where coalesce(x ->> 'anulado', 'NO') <> 'SI' and coalesce((x ->> 'idArticulo')::int, 0) > 0
    group by 2, 3;
    insert into chess_ventas_art (fecha, empresa, id_articulo) values (d, 0, 0);   -- marca: día ya consultado
    if not exists (select 1 from chess_ventas_dia where fecha = d) then
      insert into chess_ventas_dia (fecha, empresa, kilos) values (d, 0, 0);   -- día sin ventas: queda marcado como ya consultado
    end if;
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'dias_consultados', n, 'hasta', hoy);
end $$;
revoke all on function public.chess_ventas_actualizar() from public, anon;
grant execute on function public.chess_ventas_actualizar() to authenticated;

-- Probar ahora (tarda unos segundos; tiene que responder {"ok": true, ...}). Trae hasta 20 días por vez: los que falten del mes anterior los completa sola en las próximas horas.
select public.chess_ventas_actualizar();

-- Dejarlo automático: lunes a sábado, cada hora entre las 8 y las 20 hs (hora Argentina).
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'chess_ventas_actualizar';
select cron.schedule('chess_ventas_actualizar', '10 11-23 * * 1-6', 'select public.chess_ventas_actualizar();');
