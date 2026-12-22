-- recibir_cartera_real: alta, cambio, salida de un fondo, rechazos y permisos del usuario de envío. Se pasa a mano: no deja nada.
begin;
delete from fondos.cartera where recibida is not null;  -- la real, si ya existe: vuelve con el rollback
do $$
declare
  i text[] := array(select isin from fondos.fondo order by isin limit 3);
  c fondos.cartera; primera bigint; antes text; malo jsonb; msg text;
begin
  perform fondos.recibir_cartera_real(jsonb_build_array(jsonb_build_object('isin', i[1], 'peso', 60), jsonb_build_object('isin', i[2], 'peso', 40)));
  select * into strict c from fondos.cartera where recibida is not null;
  primera := c.id;
  assert c.nombre = 'Mi cartera real' and c.rebalanceo = 'mensual', 'alta';
  assert (select count(*) from fondos.cartera_fondo where cartera_id = c.id) = 2, 'dos fondos';

  update fondos.cartera set archivada = true, referencia = 'msci-world', recibida = '2000-01-01' where id = c.id;
  perform fondos.recibir_cartera_real(jsonb_build_array(jsonb_build_object('isin', i[1], 'peso', 70), jsonb_build_object('isin', i[3], 'peso', 30)));
  select * into strict c from fondos.cartera where recibida is not null;
  assert c.id = primera, 'misma cartera';
  assert not c.archivada and c.referencia = 'msci-world' and c.recibida = now(), 'desarchiva, conserva la referencia y pone la fecha';
  assert (select jsonb_object_agg(isin, peso) from fondos.cartera_fondo where cartera_id = c.id) = jsonb_build_object(i[1], 70, i[3], 30), 'pesos nuevos';
  assert not exists (select from fondos.cartera_cambio where cartera_id = c.id), 'sin historial';

  select string_agg(isin || peso, ',' order by isin) into antes from fondos.cartera_fondo where cartera_id = c.id;
  for malo in select x from unnest(array[
    null, '[]', '{}',
    jsonb_build_array(jsonb_build_object('isin', i[1], 'peso', 50), jsonb_build_object('isin', i[1], 'peso', 50)),
    jsonb_build_array(jsonb_build_object('isin', i[1], 'peso', 100), jsonb_build_object('isin', i[2], 'peso', 0)),
    jsonb_build_array(jsonb_build_object('isin', i[1], 'peso', 100), jsonb_build_object('isin', i[2])),
    jsonb_build_array(jsonb_build_object('isin', i[1], 'peso', 60), jsonb_build_object('isin', i[2], 'peso', 39)),
    jsonb_build_array(jsonb_build_object('isin', i[1], 'peso', 60), jsonb_build_object('isin', 'XX0000000009', 'peso', 40)),
    jsonb_build_array(jsonb_build_object('isin', i[1], 'peso', 60), jsonb_build_object('peso', 40))]::jsonb[]) x
  loop
    msg := null;
    begin perform fondos.recibir_cartera_real(malo); exception when raise_exception then msg := sqlerrm; end;
    assert msg is not null, 'debía rechazar ' || coalesce(malo::text, 'null');
    if malo::text like '%XX0000000009%' then assert msg like '%XX0000000009%', 'dice qué ISIN falta'; end if;
    assert antes = (select string_agg(isin || peso, ',' order by isin) from fondos.cartera_fondo where cartera_id = c.id), 'queda igual';
  end loop;

  assert not exists (select from pg_class t where relnamespace = 'fondos'::regnamespace and relkind in ('r', 'v', 'm', 'p')
    and has_table_privilege('finanzas_envio', t.oid, 'select, insert, update, delete')), 'no toca tablas';
  assert has_function_privilege('finanzas_envio', 'fondos.recibir_cartera_real(jsonb)', 'execute'), 'puede enviar';
  assert not has_function_privilege('anon', 'fondos.recibir_cartera_real(jsonb)', 'execute')
    and not has_function_privilege('authenticated', 'fondos.recibir_cartera_real(jsonb)', 'execute'), 'nadie más';
  assert not exists (select from pg_proc p where pronamespace = 'fondos'::regnamespace and prosecdef
    and proname <> 'recibir_cartera_real' and has_function_privilege('finanzas_envio', p.oid, 'execute')), 'ninguna otra función con permisos del dueño';
end $$;
rollback;
