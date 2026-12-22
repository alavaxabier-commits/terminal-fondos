-- Prueba de fondos.guardar_composicion y de la vista fondos.composicion_completa (migración 0060). No deja nada: acaba en rollback.
begin;
insert into fondos.fondo (isin, nombre, divisa) values ('ZZ000PRUEBA0', 'Fondo de prueba', 'EUR');
do $$
declare
  completa jsonb := '{"activos": {"neto": {"1": 99.5}}, "posiciones_todas": true, "posiciones": [
    {"nombre": "Futuro raro", "peso": 6889.21865, "tipo": "ZZ"}, {"nombre": "Acción", "isin": "ZZ0000000001", "peso": 5, "tipo": "E", "sector": "ZZ", "pais": "ZZ"},
    {"nombre": "Corta", "peso": -0.0001}]}';
  parcial jsonb := '{"activos": {"neto": {"1": 98}}, "posiciones": [{"nombre": "Otra", "peso": 1.5, "tipo": "E"}]}';
  c fondos.composicion_completa;
begin
  perform fondos.guardar_composicion('ZZ000PRUEBA0', '2026-09-30', completa);
  select * into c from fondos.composicion_completa where isin = 'ZZ000PRUEBA0';
  assert c.datos = completa and c.fecha_cartera = '2026-09-30', format('completa: %s', c.datos);

  perform fondos.guardar_composicion('ZZ000PRUEBA0', null, '{}');   -- sin desglose: se queda la anterior
  select * into c from fondos.composicion_completa where isin = 'ZZ000PRUEBA0';
  assert c.datos = completa and c.fecha_cartera = '2026-09-30', format('sin desglose: %s', c.datos);

  for i in 1..2 loop   -- faltan posiciones: desgloses nuevos, posiciones de antes con su fecha (la primera, también la segunda vez)
    perform fondos.guardar_composicion('ZZ000PRUEBA0', date '2026-09-30' + i, parcial);
    select * into c from fondos.composicion_completa where isin = 'ZZ000PRUEBA0';
    assert c.datos = completa || (parcial - 'posiciones') || '{"fecha_posiciones": "2026-09-30"}'
      and c.fecha_cartera = date '2026-09-30' + i, format('parcial: %s', c.datos);
  end loop;

  perform fondos.guardar_composicion('ZZ000PRUEBA0', '2026-11-30', completa);   -- vuelven todas: sin fecha_posiciones
  assert (select datos = completa from fondos.composicion_completa where isin = 'ZZ000PRUEBA0'), 'completa otra vez';

  delete from fondos.composicion where isin = 'ZZ000PRUEBA0';
  perform fondos.guardar_composicion('ZZ000PRUEBA0', null, '{}');   -- nunca ha tenido desglose
  assert (select datos = '{}' and fecha_cartera is null from fondos.composicion_completa where isin = 'ZZ000PRUEBA0'), 'vacía';
  perform fondos.guardar_composicion('ZZ000PRUEBA0', '2026-11-30', '{"posiciones": []}');
  assert (select datos = '{"posiciones": []}' from fondos.composicion_completa where isin = 'ZZ000PRUEBA0'), 'lista vacía';
  raise notice 'guardar_composicion: todo bien';
end $$;
rollback;
