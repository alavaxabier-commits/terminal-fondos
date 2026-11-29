-- Una clase por fondo: primero las de acumulación (las de reparto pierden el dividendo en la serie de precios) y, entre
-- ellas, la de menor TER. Misma regla que `orden_clase` en fondos/calculo.py.
create or replace function fondos.distribucion_categoria(p_categoria text)
returns table (ventana text, nombre text, n integer, cuantiles numeric[])
language sql stable security invoker set search_path = '' as $$
  with clases as (
    select distinct on (coalesce(f.fund_id, f.isin)) f.isin
    from fondos.fondo f
    where f.en_universo and f.categoria = p_categoria
    order by coalesce(f.fund_id, f.isin), f.distribucion is true, f.ter is null, f.ter, f.isin
  )
  select m.ventana, m.nombre, count(*)::integer,
         (select array_agg(round(x::numeric, 6)) from unnest(
           percentile_cont(array[0.1, 0.25, 0.5, 0.75, 0.9]) within group (order by m.valor)) x)
  from fondos.metrica m join clases c using (isin)
  group by m.ventana, m.nombre
$$;
revoke all on function fondos.distribucion_categoria(text) from public, anon;
grant execute on function fondos.distribucion_categoria(text) to authenticated;
