-- Mercado: la columna del año es de un solo año para todos, el de la fecha que se enseña. Antes cada índice usaba el de su último
-- dato y, al cambiar de año, unos salían con enero y otros con el año anterior entero. Lo demás, como en 0075.
create or replace function fondos.precalcular() returns void
language sql set search_path = '' as $$
  insert into fondos.precalculado (clave, datos)
  select 'screener', coalesce(json_agg(s order by s.isin), '[]') from fondos.screener s
  union all
  select 'categorias', coalesce(json_agg(json_build_object('categoria', c.categoria, 'metodo', c.metodo, 'indice_id', c.indice_id)), '[]')
  from fondos.categoria_referencia c
  union all
  (with semanas as (
    select distinct fecha from fondos.nota_semanal order by fecha desc limit 8
  ), r as (
    select n.isin, n.fecha,
           rank() over (partition by f.categoria, n.fecha order by n.nota desc)::int as puesto,
           count(*) over (partition by f.categoria, n.fecha)::int as de
    from fondos.nota_semanal n
    join semanas s using (fecha)
    join fondos.fondo f on f.isin = n.isin
    where f.categoria is not null
  ), u as (
    select isin, array_agg(puesto order by fecha) as puestos,
           array_agg(fecha order by fecha) as fechas,
           (array_agg(de order by fecha desc))[1] as de
    from r group by isin
  )
  select 'puestos', coalesce(json_object_agg(isin, json_build_object('puestos', puestos, 'fechas', fechas, 'de', de)), '{}') from u)
  union all
  (with dato as (
    select max(fecha) fecha, extract(year from max(fecha))::int ano from fondos.tipo_cambio
  ), del_ano as (  -- sus métricas: las del año natural si ya ha acabado para ellas; si no, las del año en curso
    select case when exists (select 1 from fondos.metrica, dato where ventana = ano::text and nombre = 'rentabilidad') then ano::text else 'ytd' end ventana from dato
  ), liga as (
    select f.categoria, count(distinct f.isin) n,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = a.ventana) ytd,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = '1a') r1a,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = '3a') r3a
    from fondos.fondo f join fondos.metrica r using (isin) cross join del_ano a
    where f.en_universo and f.categoria is not null and r.nombre = 'rentabilidad' and r.ventana in (a.ventana, '1a', '3a')
    group by f.categoria
  ), rf as (
    select distinct on (h.fondo_id) h.fondo_id, h.tir, h.duracion, f.categoria
    from fondos.historial_rf h join fondos.fondo f on f.id = h.fondo_id
    where f.en_universo and h.tir is not null
    order by h.fondo_id, h.fecha_cartera desc
  ), dia as (  -- la última de cada semana, por divisa
    select distinct on (divisa, date_trunc('week', fecha)) divisa, date_trunc('week', fecha)::date semana, fecha, 1 / por_eur v
    from fondos.tipo_cambio where divisa in ('USD', 'GBP', 'JPY', 'CHF') and fecha > current_date - 1130
    order by divisa, date_trunc('week', fecha), fecha desc
  ), series as (
    select i.id, s.semanas[cardinality(s.semanas) - 156:] semanas, s.valores_semana[cardinality(s.semanas) - 156:] valores,
      (select (array_agg(v order by mes desc))[1] from unnest(s.meses, s.valores_mes) u(mes, v) where extract(year from mes) = d.ano)
        / s.valores_mes[array_position(s.meses, make_date(d.ano - 1, 12, 1))] - 1 ytd
    from fondos.indice i join fondos.referencia_serie s on s.clave = 'indice:' || i.id cross join dato d
    where i.proxy_isin is not null or i.id = 'estr'
    union all
    select d.divisa, (array_agg(d.semana order by d.semana desc))[1:157], (array_agg(d.v order by d.semana desc))[1:157],
      (array_agg(d.v order by d.semana desc))[1] / (select 1 / t.por_eur from fondos.tipo_cambio t
        where t.divisa = d.divisa and t.fecha < date_trunc('year', max(d.fecha)) order by t.fecha desc limit 1) - 1
    from dia d group by d.divisa
  )
  select 'mercado', json_build_object(
    'fecha', (select fecha from dato),
    'indices', (select coalesce(json_agg(json_build_object('id', id, 'ytd', ytd, 'serie', (
        select json_agg(json_build_array(f, round((v / valores[1] * 100)::numeric, 4)) order by f) from unnest(semanas, valores) u(f, v)))), '[]') from series),
    'liga', (select coalesce(json_agg(l order by l.r1a desc nulls last), '[]') from liga l),
    'tir', (select coalesce(json_agg(t order by t.tir), '[]') from (
        select categoria, count(*) n, percentile_cont(0.5) within group (order by tir) tir,
          percentile_cont(0.5) within group (order by duracion) duracion
        from rf group by categoria having count(*) >= 10) t),
    'sectores', (select c.datos -> 'sectores_rv' from fondos.composicion c join fondos.indice i on i.proxy_isin = c.isin
                 where i.id = 'msci-world' order by c.fecha_cartera desc limit 1)))
  on conflict (clave) do update set datos = excluded.datos, calculado = now();
$$;

select fondos.precalcular();
