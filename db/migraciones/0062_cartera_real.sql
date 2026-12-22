-- La cartera real: una fila más de cartera, con los fondos y pesos que envía Finanzas cada día laborable (recibida = cuándo).
-- La escribe solo recibir_cartera_real, que ejecuta un usuario que no puede leer ni tocar nada más.
alter table fondos.cartera add column recibida timestamptz;
create unique index cartera_una_real on fondos.cartera ((true)) where recibida is not null;

create function fondos.recibir_cartera_real(p_fondos jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_id bigint; v_faltan text;
begin
  if p_fondos is null or jsonb_typeof(p_fondos) <> 'array' or jsonb_array_length(p_fondos) = 0 then
    raise exception 'La cartera real llega vacía';
  end if;
  if exists (select from jsonb_array_elements(p_fondos) f where (f->>'isin' is not null and (f->>'peso')::numeric > 0) is not true) then
    raise exception 'Hay un fondo sin ISIN o con un peso que no es positivo';
  end if;
  if (select count(*) <> count(distinct f->>'isin') from jsonb_array_elements(p_fondos) f) then
    raise exception 'Hay un ISIN repetido';
  end if;
  if (select abs(sum((f->>'peso')::numeric) - 100) > 0.1 from jsonb_array_elements(p_fondos) f) then
    raise exception 'Los pesos no suman 100';
  end if;
  select string_agg(f->>'isin', ', ') into v_faltan from jsonb_array_elements(p_fondos) f
  where not exists (select from fondos.fondo x where x.isin = f->>'isin');
  if v_faltan is not null then
    raise exception 'Sin ficha en la terminal: % (se arregla con la orden alta)', v_faltan;
  end if;

  update fondos.cartera set recibida = now(), archivada = false where recibida is not null returning id into v_id;
  if v_id is null then
    insert into fondos.cartera (nombre, rebalanceo, recibida) values ('Mi cartera real', 'mensual', now()) returning id into v_id;
  end if;
  insert into fondos.cartera_fondo (cartera_id, isin, peso)
    select v_id, f->>'isin', (f->>'peso')::numeric from jsonb_array_elements(p_fondos) f
  on conflict (cartera_id, isin) do update set peso = excluded.peso;
  delete from fondos.cartera_fondo
  where cartera_id = v_id and isin not in (select f->>'isin' from jsonb_array_elements(p_fondos) f);
end $$;
revoke execute on function fondos.recibir_cartera_real(jsonb) from public, anon, authenticated;

create role finanzas_envio login noinherit connection limit 2;  -- sin contraseña: la pone el propietario
grant usage on schema fondos to finanzas_envio;
grant execute on function fondos.recibir_cartera_real(jsonb) to finanzas_envio;
