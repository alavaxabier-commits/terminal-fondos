-- Sector de unas acciones según los demás fondos que las tienen: en unos 500 fondos Morningstar da las posiciones sin
-- sector. Si no coinciden, el más repetido. Recorre todas las carteras (medio segundo), así que la web solo la llama
-- para las posiciones que enseña y no lo traen. Solo lee, con los permisos de quien llama.
create function fondos.sectores_acciones(p_isins text[]) returns table (isin text, sector text)
language sql stable security invoker set search_path = '' as $$
  select distinct on (x.i) x.i, x.s from (
    select u.i, k.datos->>'sector' as s, count(*) as n
    from fondos.composicion c
    cross join lateral unnest(c.isins, c.clases) u(i, clase)
    join fondos.posicion_clase k on k.id = u.clase
    where c.isins && p_isins and u.i = any(p_isins) and k.datos->>'tipo' = 'E' and k.datos->>'sector' is not null
    group by 1, 2
  ) x order by x.i, x.n desc, x.s
$$;
revoke execute on function fondos.sectores_acciones(text[]) from public, anon;
grant execute on function fondos.sectores_acciones(text[]) to authenticated;
