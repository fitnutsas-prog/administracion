-- Control de pedidos: que la tarea programada deje los datos DIRECTO en la app (sin pasar por el Apps Script).
-- Correr una vez en el editor SQL de Supabase, DESPUÉS de sql/pedidos.sql.
create table if not exists public.ped_secreto (token text primary key);
alter table public.ped_secreto enable row level security;   -- sin políticas: la app no puede leerla

-- Crea una clave nueva y la muestra UNA vez en el resultado. Copiala al archivo ...\ARCA\webapp\clave_app.txt de tu PC.
-- (No la pegues en el chat ni en el repo.)
insert into public.ped_secreto (token)
  select replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
  where not exists (select 1 from public.ped_secreto)
  returning token;

create or replace function public.ped_subir(p_token text, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare r jsonb;
begin
  if not exists (select 1 from ped_secreto where token = p_token) then raise exception 'clave invalida'; end if;
  if p_data->>'fecha' is null then raise exception 'falta la fecha'; end if;
  r := jsonb_build_object(
    'ped', coalesce((p_data->>'pedidos')::int, 0), 'cli', coalesce((p_data->>'clientes')::int, 0),
    'arca', jsonb_array_length(coalesce(p_data->'arca', '[]'::jsonb)),
    'tipo', jsonb_array_length(coalesce(p_data->'cambiarTipo', '[]'::jsonb)),
    'cc', jsonb_array_length(coalesce(p_data->'ctacte', '[]'::jsonb)),
    'deud', jsonb_array_length(coalesce(p_data->'deudores', '[]'::jsonb)),
    'demo', (select count(*) from jsonb_array_elements(coalesce(p_data->'demo'->'clientes', '[]'::jsonb)) c
             where jsonb_array_length(coalesce(c->'en01', '[]'::jsonb)) > 0),
    'fuente', 'tarea');
  insert into ped_control (fecha, d, r, ts) values (p_data->>'fecha', p_data, r, now())
    on conflict (fecha) do update set d = excluded.d, r = excluded.r, ts = now();
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.ped_subir(text, jsonb) from public;
grant execute on function public.ped_subir(text, jsonb) to anon, authenticated;
