-- guardar_plan: actualiza el plan y deja solo los huecos que vienen. Se pasa a mano: no deja nada.
begin;
insert into fondos.plan (nombre) values ('prueba plan');
select fondos.guardar_plan((select id from fondos.plan where nombre = 'prueba plan'),
  '{"nombre": "prueba plan", "horizonte": 15, "inicial": 5000, "aporte": 300, "notas": null}',
  '[{"indice_id": "msci-world", "peso": 70}, {"indice_id": "bbg-euro-agg", "peso": 30}]');
select fondos.guardar_plan((select id from fondos.plan where nombre = 'prueba plan'),
  '{"nombre": "prueba plan", "horizonte": 15, "inicial": 5000, "aporte": 300, "notas": null}',
  '[{"indice_id": "msci-world", "peso": 100}]');
do $$ begin
  assert (select horizonte from fondos.plan where nombre = 'prueba plan') = 15, 'horizonte';
  assert (select count(*) from fondos.plan_hueco h join fondos.plan p on p.id = h.plan_id where p.nombre = 'prueba plan') = 1, 'huecos';
  assert (select peso from fondos.plan_hueco h join fondos.plan p on p.id = h.plan_id where p.nombre = 'prueba plan') = 100, 'peso';
end $$;
rollback;
