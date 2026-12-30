-- Lo que la web pedía lento (screener, puestos, mercado y referencias por categoría) se deja hecho una vez, cuando cambian los
-- datos: lo rellena fondos.precalcular(), que llaman `metricas`, `composicion` y `universo` al acabar. Tabla y no vista
-- materializada: estas no llevan RLS. `json` y no `jsonb`: se devuelve tal cual.
create table fondos.precalculado (
  clave text primary key,
  datos json not null,
  calculado timestamptz not null default now()
);
alter table fondos.precalculado enable row level security;
create policy propietario_lee on fondos.precalculado for select to authenticated using ((select fondos.es_propietario()));
revoke all on fondos.precalculado from public, anon, authenticated;
grant select on fondos.precalculado to authenticated;

-- screener: las filas de la vista fondos.screener. categorias: las de categoria_referencia. puestos: puesto de cada fondo en su
-- categoría en las 8 últimas semanas (0041). mercado: lo de 0073 sin las carteras, que cambian en la web y pone fondos.mercado()
-- al leer (por eso lleva todas las categorías).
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
  (with liga as (
    select f.categoria, count(distinct f.isin) n,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = 'ytd') ytd,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = '1a') r1a,
      percentile_cont(0.5) within group (order by r.valor) filter (where r.ventana = '3a') r3a
    from fondos.fondo f join fondos.metrica r using (isin)
    where f.en_universo and f.categoria is not null and r.nombre = 'rentabilidad' and r.ventana in ('ytd', '1a', '3a')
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
      s.valores_mes[cardinality(s.meses)] / s.valores_mes[array_position(s.meses, make_date(extract(year from s.meses[cardinality(s.meses)])::int - 1, 12, 1))] - 1 ytd
    from fondos.indice i join fondos.referencia_serie s on s.clave = 'indice:' || i.id
    where i.proxy_isin is not null or i.id = 'estr'
    union all
    select d.divisa, (array_agg(d.semana order by d.semana desc))[1:157], (array_agg(d.v order by d.semana desc))[1:157],
      (array_agg(d.v order by d.semana desc))[1] / (select 1 / t.por_eur from fondos.tipo_cambio t
        where t.divisa = d.divisa and t.fecha < date_trunc('year', max(d.fecha)) order by t.fecha desc limit 1) - 1
    from dia d group by d.divisa
  )
  select 'mercado', json_build_object(
    'fecha', (select max(fecha) from fondos.tipo_cambio),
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
revoke execute on function fondos.precalcular() from public, anon, authenticated;

create or replace function fondos.puestos_semanales() returns jsonb
language sql stable security invoker set search_path = '' as $$
  select coalesce((select datos::jsonb from fondos.precalculado where clave = 'puestos'), '{}'::jsonb)
$$;

-- Lo guardado, con lo que pesa cada categoría en las carteras de ahora (0073: 15 fondos o más, o alguno en una cartera).
create or replace function fondos.mercado() returns jsonb
language sql stable security invoker set search_path = '' as $$
  with p as (select datos::jsonb d from fondos.precalculado where clave = 'mercado'),
  cat as (
    select f.categoria, c.id, c.nombre, sum(cf.peso) peso
    from fondos.cartera_fondo cf join fondos.cartera c on c.id = cf.cartera_id join fondos.fondo f on f.isin = cf.isin
    where not c.archivada and f.categoria is not null group by f.categoria, c.id, c.nombre
  )
  select p.d || jsonb_build_object('liga', (
    select coalesce(jsonb_agg(l.x || jsonb_build_object('carteras', (
        select coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'nombre', c.nombre, 'peso', c.peso) order by c.id), '[]')
        from cat c where c.categoria = l.x ->> 'categoria')) order by l.orden), '[]')
    from jsonb_array_elements(p.d -> 'liga') with ordinality l(x, orden)
    where (l.x ->> 'n')::int >= 15 or l.x ->> 'categoria' in (select categoria from cat)))
  from p
$$;

select fondos.precalcular();

-- Clases de reparto: Morningstar manda 'true' como texto y se guardaban todas como de acumulación. Aquí, las que lo dicen en el
-- nombre («Dis», «Dist» o «Inc» al final); el resto se corrige al refrescar las fichas (una vez al mes).
update fondos.fondo set distribucion = true
where distribucion is distinct from true and (nombre ~* '\m(dis|dist)(\M|€)' or nombre ~ '\mInc( H)?$')
  and nombre !~* '\m(acc|acum|accumulation|cap|thes|capitalisation)\M';
