-- guardar_cartera: cada guardado anota los pesos de antes y de después; sin cambios de pesos, nada. Se pasa a mano: no deja nada.
begin;
insert into fondos.cartera (nombre) values ('prueba cartera');
create temp table f as select isin, row_number() over () n from (select isin from fondos.fondo limit 2) x;
create temp table c as select id, jsonb_build_object('nombre', nombre, 'rebalanceo', rebalanceo, 'banda', banda, 'banda_tipo', banda_tipo, 'revision', revision) j
  from fondos.cartera where nombre = 'prueba cartera';
select fondos.guardar_cartera(id, j, (select jsonb_agg(jsonb_build_object('isin', isin, 'peso', 100)) from f where n = 1), '[{"motivo": null}]') from c;
select fondos.guardar_cartera(id, j, (select jsonb_agg(jsonb_build_object('isin', isin, 'peso', 50)) from f), '[{"motivo": "reparto"}]') from c;
select fondos.guardar_cartera(id, j, (select jsonb_agg(jsonb_build_object('isin', isin, 'peso', 50)) from f), '[{"motivo": "igual"}]') from c;
do $$ declare r record; begin
  assert (select count(*) from fondos.cartera_cambio where cartera_id = (select id from c)) = 2, 'una fila por guardado con cambios';
  select * into r from fondos.cartera_cambio where cartera_id = (select id from c) order by id desc limit 1;
  assert r.motivo = 'reparto' and r.antes = (select jsonb_object_agg(isin, 100) from f where n = 1), 'antes';
  assert r.despues = (select jsonb_object_agg(isin, 50) from f), 'despues';
end $$;
rollback;
