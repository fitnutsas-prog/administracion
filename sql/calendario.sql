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
