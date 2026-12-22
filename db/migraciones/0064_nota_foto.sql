-- Foto mensual de las notas, tal como se publicaron: nota_paquete se borra a los 13 meses y `notas` la rehace, así que no
-- sirve para comprobar después si acertaban. Una por mes natural (la primera ejecución de `metricas` del mes); nunca se
-- reescribe ni se borra. Los fondos van por su id, sin clave foránea: uno que desaparezca tiene que seguir contando.
create table fondos.nota_foto (
  fecha       date primary key,  -- lunes de la semana de las notas
  fondos      integer[] not null,
  notas       real[] not null check (0 <= all (notas) and 100 >= all (notas)),
  percentiles real[] not null,
  check (cardinality(fondos) = cardinality(notas) and cardinality(fondos) = cardinality(percentiles))
);
create unique index nota_foto_mes on fondos.nota_foto ((extract(year from fecha)), (extract(month from fecha)));

alter table fondos.nota_foto enable row level security;
revoke all on fondos.nota_foto from anon, authenticated;
grant select on fondos.nota_foto to authenticated;
create policy propietario_lee on fondos.nota_foto for select to authenticated using ((select fondos.es_propietario()));

insert into fondos.nota_foto (fecha, fondos, notas, percentiles)
select fecha, fondos, notas, percentiles from fondos.nota_paquete order by fecha desc limit 1;
