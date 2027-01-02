-- Lo precalculado da lo mismo que calculado al momento, y solo lo lee el propietario. Se pasa a mano.
begin;
select fondos.precalcular();
do $$ begin
  assert (select json_array_length(datos) from fondos.precalculado where clave = 'screener') = (select count(*) from fondos.fondo where en_universo), 'filas del screener';
  assert (select json_array_length(datos) from fondos.precalculado where clave = 'categorias') = (select count(*) from fondos.categoria_referencia), 'categorías';
  assert fondos.mercado() ? 'liga' and fondos.puestos_semanales() <> '{}', 'mercado y puestos';
  -- el año de cada índice es el de la fecha: sin ningún dato de ese año, nada
  assert not exists (
    select 1 from jsonb_array_elements(fondos.mercado() -> 'indices') x join fondos.referencia_serie s on s.clave = 'indice:' || (x ->> 'id')
    where (x ->> 'ytd' is not null) <> exists (select 1 from unnest(s.meses) m where extract(year from m) = left(fondos.mercado() ->> 'fecha', 4)::int)), 'el año de los índices';
end $$;
set local role authenticated;
do $$ begin
  assert (select count(*) from fondos.precalculado) = 0, 'sin ser el propietario no se ve nada';
end $$;
rollback;
