-- Mercado: los sectores que faltaban y una sola lectura con las series, para la tabla y el gráfico.

-- El resto de sectores de la bolsa mundial, para verlos en Mercado: ninguna categoría los usa de referencia (`regla_indice` no cambia).
-- Tras aplicarla: `alta` de los sustitutos sin ficha, sacarlos de `seguimiento` (alta los mete), `precios` y `metricas`.
insert into fondos.indice (id, nombre, proxy_isin) values
  ('msci-world-tec',        'MSCI World Information Technology', 'IE00BM67HT60'),  -- Xtrackers, clases 1C (2016)
  ('msci-world-fin',        'MSCI World Financials',             'IE00BM67HL84'),
  ('msci-world-ind',        'MSCI World Industrials',            'IE00BM67HV82'),
  ('msci-world-ciclico',    'MSCI World Consumer Discretionary', 'IE00BM67HP23'),
  ('msci-world-basico',     'MSCI World Consumer Staples',       'IE00BM67HN09'),
  ('msci-world-com',        'MSCI World Communication Services', 'IE00BM67HR47'),
  ('msci-world-electricas', 'MSCI World Utilities',              'IE00BM67HQ30'),
  ('inmobiliario',          'FTSE EPRA Nareit Developed',        'LU1437018838');  -- Amundi FTSE EPRA NAREIT Global, Acc

-- Todo lo que enseña la pantalla, en una sola llamada. Solo lee: security invoker, con la RLS de cada tabla.
-- indices: las 157 últimas semanas (3 años) de `referencia_serie`, reescaladas para que ocupen menos, y su año en curso, de cierre a cierre de mes; también el euro frente
--   a cada divisa, como lo que vale en euros una unidad (por divisa: el BCE no publica todas a la vez).
-- liga: mediana de los fondos del universo por categoría (15 fondos o más, o con alguno en una cartera) y lo que pesa en cada cartera.
-- tir: TIR y duración medianas de la última cartera de cada fondo de renta fija del universo (10 fondos o más).
-- sectores: lo que pesa cada uno en la última cartera del sustituto del MSCI World (códigos de Morningstar).
create or replace function fondos.mercado()
returns jsonb
language sql stable security invoker set search_path = '' as $$
  with r as (
    select m.isin, m.ventana, m.valor from fondos.metrica m
    where m.nombre = 'rentabilidad' and m.ventana in ('ytd', '1a', '3a')
  ),
  cat as (
    select f.categoria, c.id, c.nombre, sum(cf.peso) peso
    from fondos.cartera_fondo cf join fondos.cartera c on c.id = cf.cartera_id join fondos.fondo f on f.isin = cf.isin
    where not c.archivada and f.categoria is not null group by f.categoria, c.id, c.nombre
  ),
  liga as (
    select f.categoria, count(distinct f.isin) n,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = 'ytd') ytd,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = '1a') r1a,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = '3a') r3a
    from fondos.fondo f join r using (isin) where f.en_universo and f.categoria is not null
    group by f.categoria having count(distinct f.isin) >= 15 or f.categoria in (select categoria from cat)
  ),
  rf as (
    select distinct on (h.fondo_id) h.fondo_id, h.tir, h.duracion, f.categoria
    from fondos.historial_rf h join fondos.fondo f on f.id = h.fondo_id
    where f.en_universo and h.tir is not null
    order by h.fondo_id, h.fecha_cartera desc
  ),
  dia as (  -- la última de cada semana, por divisa
    select distinct on (divisa, date_trunc('week', fecha)) divisa, date_trunc('week', fecha)::date semana, fecha, 1 / por_eur v
    from fondos.tipo_cambio where divisa in ('USD', 'GBP', 'JPY', 'CHF') and fecha > current_date - 1130
    order by divisa, date_trunc('week', fecha), fecha desc
  ),
  series as (
    select i.id, s.semanas[cardinality(s.semanas) - 156:] semanas, s.valores_semana[cardinality(s.semanas) - 156:] valores,
      s.valores_mes[cardinality(s.meses)] / s.valores_mes[array_position(s.meses, make_date(extract(year from s.meses[cardinality(s.meses)])::int - 1, 12, 1))] - 1 ytd
    from fondos.indice i join fondos.referencia_serie s on s.clave = 'indice:' || i.id
    where i.proxy_isin is not null or i.id = 'estr'
    union all
    select d.divisa, (array_agg(d.semana order by d.semana desc))[1:157], (array_agg(d.v order by d.semana desc))[1:157],
      (array_agg(d.v order by d.semana desc))[1] / (select 1 / t.por_eur from fondos.tipo_cambio t
        where t.divisa = d.divisa and t.fecha < date_trunc('year', max(d.fecha)) order by t.fecha desc limit 1) - 1
    from dia d group by d.divisa
  )
  select jsonb_build_object(
    'fecha', (select max(fecha) from fondos.tipo_cambio),
    'indices', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'ytd', ytd, 'serie', (
        select jsonb_agg(jsonb_build_array(f, round((v / valores[1] * 100)::numeric, 4)) order by f) from unnest(semanas, valores) u(f, v)))), '[]') from series),
    'liga', (select coalesce(jsonb_agg(jsonb_build_object('categoria', l.categoria, 'n', l.n, 'ytd', l.ytd, 'r1a', l.r1a, 'r3a', l.r3a,
        'carteras', (select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'peso', c.peso) order by c.id), '[]')
                     from cat c where c.categoria = l.categoria)) order by l.r1a desc nulls last), '[]') from liga l),
    'tir', (select coalesce(jsonb_agg(t order by t.tir), '[]') from (
        select categoria, count(*) n, percentile_cont(0.5) within group (order by tir) tir,
          percentile_cont(0.5) within group (order by duracion) duracion
        from rf group by categoria having count(*) >= 10) t),
    'sectores', (select c.datos -> 'sectores_rv' from fondos.composicion c join fondos.indice i on i.proxy_isin = c.isin
                 where i.id = 'msci-world' order by c.fecha_cartera desc limit 1)
  )
$$;
revoke all on function fondos.mercado() from public, anon;
grant execute on function fondos.mercado() to authenticated;
