-- Precios y stock: Supabase consulta la API de Chess y deja los datos guardados; la app los lee al instante.
-- Correr una sola vez en el editor SQL de Supabase. ANTES de correrlo, reemplazá TU_USUARIO y TU_CLAVE (abajo) por el usuario y la clave de la API de Chess.
create extension if not exists http with schema extensions;

create table if not exists public.chess_cache (
  clave text primary key,          -- articulos, stock, lista1, lista2
  datos jsonb,
  ts timestamptz default now()
);
alter table public.chess_cache enable row level security;
drop policy if exists chess_cache_r on public.chess_cache;
create policy chess_cache_r on public.chess_cache for select to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));

create table if not exists public.chess_secreto (usuario text, clave text);
alter table public.chess_secreto enable row level security;   -- sin políticas: la app no puede leerla
delete from public.chess_secreto;
insert into public.chess_secreto values ('TU_USUARIO', 'TU_CLAVE');

create or replace function public.chess_get(p_url text, p_cookie text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare r extensions.http_response;
begin
  r := extensions.http(('GET', p_url, array[extensions.http_header('Cookie', p_cookie)], null, null)::extensions.http_request);
  if r.status <> 200 then raise exception 'Chess respondió % en %', r.status, p_url; end if;
  return r.content::jsonb;
end $$;
revoke all on function public.chess_get(text, text) from public, anon, authenticated;

create or replace function public.chess_actualizar() returns jsonb
language plpgsql security definer set search_path = public, extensions set statement_timeout = '120s' as $$
declare
  base text := 'https://fitnut.chesserp.com/AR1175/web/api/chess/v1';
  u text; p text; r extensions.http_response; ck text; d1 jsonb; lotes jsonb; total int := 1; n int; m text[];
  hoy text := to_char(now() at time zone 'America/Argentina/Cordoba', 'DD/MM/YYYY');
begin
  if auth.uid() is not null and not exists (select 1 from perfiles where id = auth.uid() and rol in ('jefa','pasante')) then raise exception 'sin permiso'; end if;
  select usuario, clave into u, p from chess_secreto limit 1;
  if u is null then raise exception 'Falta cargar el usuario de Chess (tabla chess_secreto)'; end if;
  perform extensions.http_set_curlopt('CURLOPT_TIMEOUT', '60');
  r := extensions.http_post(base || '/auth/login', jsonb_build_object('usuario', u, 'password', p)::text, 'application/json');
  if r.status <> 200 then raise exception 'Chess no aceptó el usuario (%)', r.status; end if;
  ck := r.content::jsonb ->> 'sessionId';
  if ck is null then raise exception 'Chess no devolvió la sesión'; end if;
  d1 := chess_get(base || '/articulos/?anulado=false&nroLote=1', ck);
  lotes := jsonb_build_array(d1);
  m := regexp_match(coalesce(d1 ->> 'cantArticulos', ''), '(\d+)\s*/\s*(\d+)');
  if m is not null then total := m[2]::int; end if;
  for n in 2..total loop
    lotes := lotes || jsonb_build_array(chess_get(base || '/articulos/?anulado=false&nroLote=' || n, ck));
  end loop;
  insert into chess_cache (clave, datos, ts) values ('articulos', lotes, now()) on conflict (clave) do update set datos = excluded.datos, ts = now();
  insert into chess_cache (clave, datos, ts) values ('stock', chess_get(base || '/stock/?idDeposito=1&frescura=false&fechaStock=' || hoy, ck), now()) on conflict (clave) do update set datos = excluded.datos, ts = now();
  insert into chess_cache (clave, datos, ts) values ('lista1', chess_get(base || '/listaPrecios/?Lista=1', ck), now()) on conflict (clave) do update set datos = excluded.datos, ts = now();
  insert into chess_cache (clave, datos, ts) values ('lista2', chess_get(base || '/listaPrecios/?Lista=2', ck), now()) on conflict (clave) do update set datos = excluded.datos, ts = now();
  return jsonb_build_object('ok', true, 'lotes', total, 'fecha', hoy);
end $$;
revoke all on function public.chess_actualizar() from public, anon;
grant execute on function public.chess_actualizar() to authenticated;

-- Probar ahora (tarda unos segundos; tiene que responder {"ok": true, ...}):
select public.chess_actualizar();

-- Dejarlo automático: lunes a viernes de 8 a 20 hs (hora Argentina), cada hora y media. Si da error, avisame.
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'chess_actualizar';
select cron.schedule('chess_actualizar', '5 11-23 * * 1-5', 'select public.chess_actualizar();');
