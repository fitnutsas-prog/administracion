-- Pagos pendientes del Inicio: que la tarea de tu PC deje el flujo DIRECTO en la app (sin Drive ni permisos de Google).
-- Correr una vez en el editor SQL de Supabase. Usa la misma clave que Control de pedidos (ped_secreto).
create table if not exists public.ped_secreto (token text primary key);
alter table public.ped_secreto enable row level security;   -- sin políticas: la app no puede leerla
-- Si todavía no hay clave, crea una y la muestra UNA vez (guardala en tu PC; no la pegues en el chat ni en el repo).
insert into public.ped_secreto (token)
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  where not exists (select 1 from public.ped_secreto)
  returning token;

create or replace function public.flujo_subir(p_token text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from ped_secreto where token = p_token) then raise exception 'clave invalida'; end if;
  if p_data->'pendientes' is null then raise exception 'faltan los pendientes'; end if;
  insert into cob_config (clave, valor) values ('FLUJO_PENDIENTES', p_data::text)
    on conflict (clave) do update set valor = excluded.valor;
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.flujo_subir(text, jsonb) from public;
grant execute on function public.flujo_subir(text, jsonb) to anon, authenticated;
