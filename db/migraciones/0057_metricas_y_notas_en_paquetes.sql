-- Métricas y notas en paquetes (como los precios, 0014): misma información en ~15 MB en lugar de ~120, y sin bloquear la
-- web mientras se cargan. Las vistas fondos.metrica y fondos.nota_semanal conservan los nombres y columnas de siempre.
--   metrica_paquete: una fila por fondo, con la clave (metrica_clave), el valor y el percentil de cada métrica.
--   nota_paquete: una fila por semana (lunes), con el fondo, la nota, el percentil y la marca de 3A.

create table fondos.metrica_clave (
  id      smallint primary key,
  ventana text not null,
  nombre  text not null,
  unique (ventana, nombre)
);
create table fondos.metrica_paquete (
  fondo_id    integer primary key references fondos.fondo(id) on delete cascade,
  claves      smallint[] not null,
  valores     double precision[] not null,
  percentiles real[] not null,
  check (cardinality(claves) = cardinality(valores) and cardinality(claves) = cardinality(percentiles))
);
create table fondos.nota_paquete (
  fecha       date primary key,
  fondos      integer[] not null,
  notas       real[] not null check (0 <= all (notas) and 100 >= all (notas)),
  percentiles real[] not null,
  solo_3a     boolean[] not null,
  check (cardinality(fondos) = cardinality(notas) and cardinality(fondos) = cardinality(percentiles)
         and cardinality(fondos) = cardinality(solo_3a))
);

insert into fondos.metrica_clave (id, ventana, nombre)
select row_number() over (order by ventana, nombre), ventana, nombre
from (select distinct ventana, nombre from fondos.metrica) x;

insert into fondos.metrica_paquete (fondo_id, claves, valores, percentiles)
select f.id, array_agg(k.id order by k.id), array_agg(m.valor order by k.id), array_agg(m.percentil::real order by k.id)
from fondos.metrica m join fondos.fondo f using (isin) join fondos.metrica_clave k on (k.ventana, k.nombre) = (m.ventana, m.nombre)
group by f.id;

insert into fondos.nota_paquete (fecha, fondos, notas, percentiles, solo_3a)
select n.fecha, array_agg(f.id order by f.id), array_agg(n.nota::real order by f.id),
       array_agg(n.percentil::real order by f.id), array_agg(n.solo_3a order by f.id)
from fondos.nota_semanal n join fondos.fondo f using (isin) group by n.fecha;

drop view fondos.screener;
alter table fondos.metrica rename to metrica_antigua;
alter table fondos.nota_semanal rename to nota_semanal_antigua;

create view fondos.metrica with (security_invoker = true) as
  select f.isin, k.ventana, k.nombre, u.valor, u.percentil::numeric(5,1) as percentil
  from fondos.metrica_paquete p
  join fondos.fondo f on f.id = p.fondo_id
  cross join lateral unnest(p.claves, p.valores, p.percentiles) as u(clave, valor, percentil)
  join fondos.metrica_clave k on k.id = u.clave;

create view fondos.nota_semanal with (security_invoker = true) as
  select f.isin, p.fecha, u.nota::numeric(5,2) as nota, u.percentil::numeric(4,1) as percentil, u.solo_3a
  from fondos.nota_paquete p
  cross join lateral unnest(p.fondos, p.notas, p.percentiles, p.solo_3a) as u(fondo_id, nota, percentil, solo_3a)
  join fondos.fondo f on f.id = u.fondo_id;

-- Antes de borrar las tablas antiguas: las vistas tienen que devolver exactamente lo mismo; si no, no se cambia nada
do $$
begin
  if exists ((select isin, ventana, nombre, valor, percentil from fondos.metrica_antigua
              except select isin, ventana, nombre, valor, percentil from fondos.metrica))
     or (select count(*) from fondos.metrica_antigua) <> (select count(*) from fondos.metrica) then
    raise exception 'metrica: la vista no coincide con la tabla';
  end if;
  if exists ((select isin, fecha, nota, percentil, solo_3a from fondos.nota_semanal_antigua
              except select isin, fecha, nota, percentil, solo_3a from fondos.nota_semanal))
     or (select count(*) from fondos.nota_semanal_antigua) <> (select count(*) from fondos.nota_semanal) then
    raise exception 'nota_semanal: la vista no coincide con la tabla';
  end if;
end $$;
drop table fondos.metrica_antigua, fondos.nota_semanal_antigua;

-- El screener, como en 0046, pero abre el paquete de cada fondo una sola vez
create view fondos.screener with (security_invoker = true) as
select f.isin, f.nombre, f.categoria, f.divisa, f.ter, f.srri, f.gestion, f.patrimonio_meur, f.fecha_lanzamiento,
       mi.isin is not null as myinvestor, m.pct, m.r5, m.r3, m.cifras
from fondos.fondo f
left join fondos.myinvestor mi on mi.isin = f.isin and mi.abierto
left join lateral (
  select jsonb_object_agg(k.ventana || '|' || k.nombre, u.percentil::numeric(5,1)) filter (
           where u.percentil is not null
             and ((k.ventana = any (array['1a', '3a', '5a', '10a'])
                   and k.nombre = any (array['sharpe', 'sortino', 'max_caida', 'captura_bajista', 'rentabilidad', 'tracking_error',
                                             'ratio_informacion', 'diferencia_seguimiento']))
                  or (k.ventana = 'hist' and k.nombre = 'consistencia')
                  or (k.ventana = 'hoy' and k.nombre = any (array['ter', 'tir_neta']))
                  or (k.ventana = '13s' and k.nombre = 'rentabilidad')
                  or k.ventana = any (array['nota', 'nota_1a', 'nota_3a', 'nota_5a', 'nota_10a']))) as pct,
         max(u.valor) filter (where k.ventana = '5a' and k.nombre = 'rentabilidad') as r5,
         max(u.valor) filter (where k.ventana = '3a' and k.nombre = 'rentabilidad') as r3,
         jsonb_object_agg(k.ventana || '|' || k.nombre, jsonb_build_array(u.valor, u.percentil::numeric(5,1))) filter (
           where (k.ventana = any (array['1a', '3a', '5a', '10a']) and k.nombre = any (array['rentabilidad', 'volatilidad', 'sharpe', 'max_caida']))
              or (k.ventana = any (array['1m', '2m', '3m']) and k.nombre = any (array['rentabilidad', 'diferencial_estr']))
              or (k.ventana = '12m' and k.nombre = 'meses_negativos')) as cifras
  from fondos.metrica_paquete p
  cross join lateral unnest(p.claves, p.valores, p.percentiles) as u(clave, valor, percentil)
  join fondos.metrica_clave k on k.id = u.clave
  where p.fondo_id = f.id) m on true
where f.en_universo;

-- Permisos: la web lee, solo el propietario
do $$
declare t text;
begin
  foreach t in array array['metrica_clave', 'metrica_paquete', 'nota_paquete'] loop
    execute format('alter table fondos.%I enable row level security', t);
    execute format('revoke all on fondos.%I from anon, authenticated', t);
    execute format('grant select on fondos.%I to authenticated', t);
    execute format('create policy propietario_lee on fondos.%I for select to authenticated using ((select fondos.es_propietario()))', t);
  end loop;
end $$;
revoke all on fondos.metrica, fondos.nota_semanal, fondos.screener from anon, authenticated;
grant select on fondos.metrica, fondos.nota_semanal, fondos.screener to authenticated;

-- Fondos de unas categorías con su nota de la última semana (alternativas y señales): sustituye a la consulta de la web
-- que cruzaba nota_semanal con fondo, que la API no sabe hacer sobre una vista. Solo lee: security invoker, con RLS.
create function fondos.pares(p_categorias text[]) returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('isin', f.isin, 'nombre', f.nombre, 'categoria', f.categoria, 'divisa', f.divisa,
           'ter', f.ter, 'fund_id', f.fund_id, 'gestion', f.gestion, 'nota', u.nota::numeric(5,2),
           'percentil', u.percentil::numeric(4,1)) order by f.isin), '[]'::jsonb)
  from (select * from fondos.nota_paquete order by fecha desc limit 1) p
  cross join lateral unnest(p.fondos, p.notas, p.percentiles) as u(fondo_id, nota, percentil)
  join fondos.fondo f on f.id = u.fondo_id
  where f.categoria = any (p_categorias)
$$;
revoke execute on function fondos.pares(text[]) from public, anon;
grant execute on function fondos.pares(text[]) to authenticated;
