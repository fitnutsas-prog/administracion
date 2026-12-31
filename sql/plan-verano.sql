-- Plan Verano: control de los bultos sin cargo (Dolca doypack 160 g, bonificación del 100%) por cliente.
-- Estructura sola, sin clientes: el repo es público, la lista se carga aparte en Supabase.
-- Requiere haber corrido antes sql/chess.sql (usa chess_secreto y chess_get). Se puede volver a correr: no borra nada.
create table if not exists public.plan_verano (
  cod int primary key,             -- N° de cliente en Chess
  orden int default 0,
  nombre text not null,
  lugar text,
  accion text,
  claves text[] default '{}',      -- cuentas a mirar en cob_deuda: 'CL-123' (cliente) o 'CJ-9' (conjunto)
  ok boolean default false,        -- OK de Administración
  ok_por text,
  ok_fecha date,
  ok_deuda boolean default false,  -- se aprobó sabiendo que tenía deuda vencida
  desde date, hasta date, surtido text, espacio text, autoejec text,
  bultos numeric not null default 0 check (bultos >= 0),   -- bultos sin cargo asignados
  nota text,
  ts timestamptz default now()
);
create table if not exists public.plan_verano_ent (   -- entregas cargadas a mano (lo que no salió facturado por Chess)
  id bigint generated always as identity primary key,
  cod int not null references public.plan_verano(cod),
  fecha date not null,
  bultos numeric not null check (bultos > 0),
  nota text, por text, ts timestamptz default now()
);
create table if not exists public.plan_verano_chess (   -- lo facturado al 100% de bonificación en Chess, a cualquier cliente
  fecha date not null, empresa int not null, doc text not null, id_articulo int not null,
  articulo text, cod int not null, cliente text,
  bultos numeric not null,         -- las notas de crédito restan
  ignorar boolean default false,   -- marcado en la app como "no es del plan"
  primary key (fecha, empresa, doc, id_articulo)
);
create table if not exists public.plan_verano_dias (fecha date primary key, ts timestamptz default now());   -- días ya consultados en Chess

do $$ declare t text; begin
  foreach t in array array['plan_verano','plan_verano_ent','plan_verano_chess','plan_verano_dias'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_jefa', t);
    execute format('create policy %I on public.%I for all to authenticated
      using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = ''jefa''))
      with check (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = ''jefa''))', t || '_jefa', t);
  end loop;
end $$;

-- Busca en Chess los Dolca doypack 160 g que salieron sin cargo, del 1/1 al 31/3/2027 (los tres meses del plan).
create or replace function public.plan_verano_chess_actualizar() returns jsonb
language plpgsql security definer set search_path = public, extensions set statement_timeout = '150s' as $$
declare
  base text := 'https://fitnut.chesserp.com/AR1175/web/api/chess/v1';
  u text; p text; r extensions.http_response; ck text; j jsonb; arr jsonb;
  hoy date := (now() at time zone 'America/Argentina/Cordoba')::date;
  d date; n int := 0;
begin
  if auth.uid() is not null and not exists (select 1 from perfiles where id = auth.uid() and rol = 'jefa') then raise exception 'sin permiso'; end if;
  if hoy < date '2027-01-01' or hoy > date '2027-04-07' then return jsonb_build_object('ok', true, 'dias_consultados', 0); end if;   -- después del 31/3 sigue una semana más por si anulan algo
  select usuario, clave into u, p from chess_secreto limit 1;
  if u is null then raise exception 'Falta cargar el usuario de Chess (tabla chess_secreto)'; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '60');
  r := extensions.http_post(base || '/auth/login', jsonb_build_object('usuario', u, 'password', p)::text, 'application/json');
  if r.status <> 200 then raise exception 'Chess no aceptó el usuario (%)', r.status; end if;
  ck := r.content::jsonb ->> 'sessionId';
  if ck is null then raise exception 'Chess no devolvió la sesión'; end if;
  for d in select g::date from generate_series(least(hoy, date '2027-03-31'), date '2027-01-01', interval '-1 day') g loop
    -- los últimos 5 días se vuelven a pedir porque pueden cambiar (anulaciones); el resto, una sola vez
    if d < hoy - 4 and exists (select 1 from plan_verano_dias where fecha = d) then continue; end if;
    exit when n >= 12;
    j := chess_get(base || '/ventas/?fechaDesde=' || d || '&fechaHasta=' || d || '&empresas=1,2&detallado=true', ck);
    arr := coalesce(j -> 'dsReporteComprobantesApi' -> 'VentasResumen', '[]'::jsonb);
    drop table if exists pv_tmp;
    create temp table pv_tmp on commit drop as
    select empresa, doc, id_articulo, max(articulo) as articulo, max(cod) as cod, max(cliente) as cliente, sum(signo * cant) as bultos
    from (
      select (x ->> 'idEmpresa')::int as empresa,
        concat_ws('-', x ->> 'idDocumento', x ->> 'letra', x ->> 'serie', x ->> 'nrodoc') as doc,
        coalesce((x ->> 'idArticulo')::int, 0) as id_articulo, x ->> 'dsArticulo' as articulo,
        coalesce((x ->> 'idCliente')::numeric, 0)::int as cod, x ->> 'nombreCliente' as cliente,
        case when x ->> 'idDocumento' ~ '^(DV|NC)' then -1 else 1 end as signo,
        -- toda la línea bonificada al 100% (o a precio cero): cuenta entera; si no, solo la parte sin cargo que informa Chess
        case when abs(coalesce((x ->> 'subtotalBonificado')::numeric, 0)) >= abs(coalesce((x ->> 'subtotalBruto')::numeric, 0)) * 0.99
             then abs(coalesce((x ->> 'cantidadesTotal')::numeric, 0))
             else abs(coalesce((x ->> 'cantidadesSinCargo')::numeric, 0)) end as cant
      from jsonb_array_elements(arr) x
      where coalesce(x ->> 'anulado', 'NO') <> 'SI'
        -- en Chess figuran como "DOLCA DP 12x160G" y "DOLCA SUAVE DP 12X160G"
        and x ->> 'dsArticulo' ~* 'dolca' and x ->> 'dsArticulo' ~* '(\mdp\M|doy)' and x ->> 'dsArticulo' ~* '160 ?g'
    ) l where cant > 0 group by 1, 2, 3;
    delete from plan_verano_chess c where c.fecha = d
      and not exists (select 1 from pv_tmp t where t.empresa = c.empresa and t.doc = c.doc and t.id_articulo = c.id_articulo);
    insert into plan_verano_chess (fecha, empresa, doc, id_articulo, articulo, cod, cliente, bultos)
      select d, empresa, doc, id_articulo, articulo, cod, cliente, bultos from pv_tmp
      on conflict (fecha, empresa, doc, id_articulo) do update set articulo = excluded.articulo, cod = excluded.cod, cliente = excluded.cliente, bultos = excluded.bultos;
    insert into plan_verano_dias (fecha, ts) values (d, now()) on conflict (fecha) do update set ts = now();
    n := n + 1;
  end loop;
  return jsonb_build_object('ok', true, 'dias_consultados', n, 'hasta', hoy);
end $$;
revoke all on function public.plan_verano_chess_actualizar() from public, anon;
grant execute on function public.plan_verano_chess_actualizar() to authenticated;

-- Automático: lunes a sábado a las 9:25, 12:25, 15:25 y 18:25 (hora Argentina).
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'plan_verano_chess';
select cron.schedule('plan_verano_chess', '25 12,15,18,21 * * 1-6', 'select public.plan_verano_chess_actualizar();');
