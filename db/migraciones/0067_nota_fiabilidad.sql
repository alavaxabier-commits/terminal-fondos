-- ¿Acierta la nota? Para cada foto de las notas y cada plazo ya vencido, cómo les fue después a los fondos de cada quintil de
-- nota (1 = el 20 % mejor de su categoría). La escribe `metricas` (origen 'publicada', de nota_foto) y la orden
-- `fiabilidad` ('reconstruida': notas recalculadas con lo que se sabía en cada corte pasado). fondos/fiabilidad.py
create table fondos.nota_fiabilidad (
  origen   text not null check (origen in ('publicada', 'reconstruida')),
  foto     date not null,              -- lunes de la semana de las notas
  semanas  smallint not null,          -- plazo: 13, 26, 52 o 156
  grupo    text not null,              -- 'todos', tipo de activo o 'indexados'
  quintil  smallint not null check (quintil between 1 and 5),
  n        integer not null,
  sin_dato integer not null,           -- fondos con nota de los que no se sabe cómo acabaron
  bate     real,                       -- % que bate a su referencia (null si n = 0)
  exceso   real,                       -- mediana, tanto por uno; anual a 156 semanas
  caida    real,                       -- media de la caída máxima, tanto por uno
  primary key (origen, foto, semanas, grupo, quintil)
);
alter table fondos.nota_fiabilidad enable row level security;
revoke all on fondos.nota_fiabilidad from anon, authenticated;
grant select on fondos.nota_fiabilidad to authenticated;
create policy propietario_lee on fondos.nota_fiabilidad for select to authenticated using ((select fondos.es_propietario()));

-- Lo que enseña la web: la media de las fotos (cada una pesa igual).
create view fondos.nota_fiabilidad_media with (security_invoker = true) as
select origen, semanas, grupo, quintil, count(bate)::int as fotos, sum(n)::int as n, sum(sin_dato)::int as sin_dato,
       avg(bate)::real as bate, avg(exceso)::real as exceso, avg(caida)::real as caida
from fondos.nota_fiabilidad group by 1, 2, 3, 4;
revoke all on fondos.nota_fiabilidad_media from anon, authenticated;
grant select on fondos.nota_fiabilidad_media to authenticated;
