-- Control de pedidos: tablas de la app (correr una vez en el editor SQL de Supabase)
create table if not exists public.ped_control (
  fecha text primary key,          -- fecha del control (la que trae el script)
  d jsonb not null,                -- el control completo
  r jsonb,                         -- resumen para el historial
  ts timestamptz default now()
);
create table if not exists public.ped_gest (
  k text primary key,              -- arca-<pedido>, cc-<pedido>, tipo-<cuit>, demo-<cliente>
  e text,                          -- qué se hizo (avisado, corregido, pago, nofact, cambiado, ok, pasado)
  nota text,
  info jsonb,                      -- cliente, vendedor, pedido
  ts timestamptz default now(),
  por text
);
alter table public.ped_control enable row level security;
alter table public.ped_gest enable row level security;
-- Solo la jefa y la pasante (usuarios autorizados de la app)
drop policy if exists ped_control_rw on public.ped_control;
create policy ped_control_rw on public.ped_control for all to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')))
  with check (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));
drop policy if exists ped_gest_rw on public.ped_gest;
create policy ped_gest_rw on public.ped_gest for all to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')))
  with check (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol in ('jefa','pasante')));
