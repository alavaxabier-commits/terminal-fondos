-- Pantalla Mercado: todo lo que enseña, en una sola llamada. Solo lee: security invoker, con la RLS de cada tabla.
-- indices: rentabilidad del sustituto de cada índice (la de `metrica`, con sus gastos).
-- liga: mediana de los fondos del universo por categoría (15 fondos o más) y si hay alguno de una cartera.
-- tir: TIR y duración medianas de la última cartera de cada fondo de renta fija del universo (10 fondos o más).
-- divisas: unidades por euro, la última y la de hace un año (el último día con dato antes).
-- estr: valor de la serie `indice:estr` en la última semana y 52 semanas antes.
create or replace function fondos.mercado()
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with r as (
    select m.isin, m.ventana, m.valor from fondos.metrica m
    where m.nombre = 'rentabilidad' and m.ventana in ('ytd', '1a', '3a')
  ),
  u as (
    select f.isin, f.categoria from fondos.fondo f where f.en_universo and f.categoria is not null
  ),
  liga as (
    select u.categoria, count(distinct u.isin) n,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = 'ytd') ytd,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = '1a') r1a,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = '3a') r3a
    from u join r using (isin) group by u.categoria having count(distinct u.isin) >= 15
  ),
  rf as (
    select distinct on (h.fondo_id) h.fondo_id, h.tir, h.duracion, f.categoria
    from fondos.historial_rf h join fondos.fondo f on f.id = h.fondo_id
    where f.en_universo and h.tir is not null
    order by h.fondo_id, h.fecha_cartera desc
  ),
  ultima as (select max(fecha) fecha from fondos.tipo_cambio),
  antes as (select max(t.fecha) fecha from fondos.tipo_cambio t where t.fecha <= (select fecha from ultima) - 365),
  estr as (
    select valores_semana[array_length(valores_semana, 1)] hoy, valores_semana[array_length(valores_semana, 1) - 52] hace,
      semanas[array_length(semanas, 1)] fecha
    from fondos.referencia_serie where clave = 'indice:estr'
  )
  select jsonb_build_object(
    'indices', (select coalesce(jsonb_agg(jsonb_build_object('id', i.id, 'nombre', i.nombre,
        'ytd', (select valor from r where r.isin = i.proxy_isin and ventana = 'ytd'),
        'r1a', (select valor from r where r.isin = i.proxy_isin and ventana = '1a'),
        'r3a', (select valor from r where r.isin = i.proxy_isin and ventana = '3a')) order by i.nombre), '[]')
      from fondos.indice i where i.proxy_isin is not null),
    'liga', (select coalesce(jsonb_agg(jsonb_build_object('categoria', l.categoria, 'n', l.n, 'ytd', l.ytd, 'r1a', l.r1a, 'r3a', l.r3a,
        'tuya', exists (select 1 from fondos.cartera_fondo cf join fondos.cartera c on c.id = cf.cartera_id join fondos.fondo f on f.isin = cf.isin
                        where not c.archivada and f.categoria = l.categoria)) order by l.r1a desc nulls last), '[]') from liga l),
    'tir', (select coalesce(jsonb_agg(t order by t.tir), '[]') from (
        select categoria, count(*) n, percentile_cont(0.5) within group (order by tir) tir,
          percentile_cont(0.5) within group (order by duracion) duracion
        from rf group by categoria having count(*) >= 10) t),
    'divisas', (select coalesce(jsonb_agg(jsonb_build_object('divisa', a.divisa, 'fecha', a.fecha, 'hoy', a.por_eur, 'antes', b.por_eur) order by a.divisa), '[]')
      from fondos.tipo_cambio a cross join antes join fondos.tipo_cambio b on b.divisa = a.divisa and b.fecha = antes.fecha
      where a.fecha = (select fecha from ultima)),
    'estr', (select jsonb_build_object('fecha', fecha, 'hoy', hoy, 'hace', hace) from estr)
  )
$$;
revoke all on function fondos.mercado() from public, anon;
grant execute on function fondos.mercado() to authenticated;
