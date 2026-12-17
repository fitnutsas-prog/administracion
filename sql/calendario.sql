-- Cartel del calendario de Juan: novedades y objetivo del mes.
-- k = 'novedades' o 'objetivo-AAAA-MM'. Todos los usuarios autorizados lo ven; solo la jefa lo cambia.
create table if not exists public.cal_aviso (
  k text primary key,
  texto text,
  por text,
  ts timestamptz default now()
);
alter table public.cal_aviso enable row level security;
drop policy if exists cal_aviso_ver on public.cal_aviso;
create policy cal_aviso_ver on public.cal_aviso for select to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));
drop policy if exists cal_aviso_jefa on public.cal_aviso;
create policy cal_aviso_jefa on public.cal_aviso for all to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'jefa'))
  with check (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'jefa'));

-- Objetivos del mes con avance (numéricos o por pasos) y su historial.
create table if not exists public.cal_objetivos (
  id bigint generated always as identity primary key,
  mes text not null,               -- 'AAAA-MM'
  titulo text not null,
  tipo text not null default 'numero',   -- 'numero' | 'pasos'
  meta numeric,
  actual numeric default 0,
  unidad text,
  pasos jsonb default '[]'::jsonb,
  hist jsonb default '[]'::jsonb,
  activo boolean default true,
  ts timestamptz default now()
);
alter table public.cal_objetivos enable row level security;
drop policy if exists cal_objetivos_rw on public.cal_objetivos;
create policy cal_objetivos_rw on public.cal_objetivos for all to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')))
  with check (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));
