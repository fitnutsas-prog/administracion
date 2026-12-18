-- Días en la calle: ventas facturadas del mes que deja el script "Ventas Chess → app" (sale de la API de Chess).
-- Correr una vez en el editor SQL de Supabase.
create table if not exists public.ventas_mes (
  mes text primary key,            -- 2026-12
  e1_neto numeric not null default 0,   -- empresa 1 (blanco): neto sin IVA
  e2_total numeric not null default 0,  -- empresa 2 (DEMO): total con IVA
  docs int default 0,
  detalle jsonb,
  ts timestamptz default now()
);
alter table public.ventas_mes enable row level security;
drop policy if exists ventas_mes_r on public.ventas_mes;
create policy ventas_mes_r on public.ventas_mes for select to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));

create table if not exists public.ventas_secreto (token text primary key);
alter table public.ventas_secreto enable row level security;   -- sin políticas: la app no puede leerla

-- Crea una clave y la muestra UNA vez en el resultado. Pegala en las propiedades del script de Drive (no en el chat ni en el repo).
insert into public.ventas_secreto (token)
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  where not exists (select 1 from public.ventas_secreto)
  returning token;

create or replace function public.ventas_subir(p_token text, p_mes text, p_e1 numeric, p_e2 numeric, p_docs int, p_detalle jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from ventas_secreto where token = p_token) then raise exception 'clave invalida'; end if;
  insert into ventas_mes (mes, e1_neto, e2_total, docs, detalle, ts) values (p_mes, p_e1, p_e2, p_docs, p_detalle, now())
    on conflict (mes) do update set e1_neto = excluded.e1_neto, e2_total = excluded.e2_total, docs = excluded.docs, detalle = excluded.detalle, ts = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.ventas_subir(text, text, numeric, numeric, int, jsonb) from public;
grant execute on function public.ventas_subir(text, text, numeric, numeric, int, jsonb) to anon, authenticated;

-- Costo logístico del mes: lo deja el mismo script de Drive, leyendo el Excel "presupuesto transporte".
create table if not exists public.costo_log (
  mes text primary key,            -- 2026-12
  costo numeric not null default 0,
  nico numeric default 0, nati numeric default 0, extras numeric default 0, marcos numeric default 0,
  ts timestamptz default now()
);
alter table public.costo_log enable row level security;
drop policy if exists costo_log_r on public.costo_log;
create policy costo_log_r on public.costo_log for select to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));

create or replace function public.costo_subir(p_token text, p_mes text, p_costo numeric, p_nico numeric, p_nati numeric, p_extras numeric, p_marcos numeric) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from ventas_secreto where token = p_token) then raise exception 'clave invalida'; end if;
  insert into costo_log (mes, costo, nico, nati, extras, marcos, ts) values (p_mes, p_costo, p_nico, p_nati, p_extras, p_marcos, now())
    on conflict (mes) do update set costo = excluded.costo, nico = excluded.nico, nati = excluded.nati, extras = excluded.extras, marcos = excluded.marcos, ts = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.costo_subir(text, text, numeric, numeric, numeric, numeric, numeric) from public;
grant execute on function public.costo_subir(text, text, numeric, numeric, numeric, numeric, numeric) to anon, authenticated;
