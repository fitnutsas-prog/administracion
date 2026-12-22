-- Calendario de Victoria: tildes, notas y tareas agregadas. Solo la jefa puede verlo.
create table if not exists public.vic_datos (
  coleccion text not null,
  id text not null,
  data jsonb not null default '{}'::jsonb,
  actualizado timestamptz default now(),
  primary key (coleccion, id)
);
alter table public.vic_datos enable row level security;
drop policy if exists vic_datos_jefa on public.vic_datos;
create policy vic_datos_jefa on public.vic_datos for all to authenticated
  using (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'jefa'))
  with check (exists (select 1 from public.perfiles p where p.id = auth.uid() and p.rol = 'jefa'));
