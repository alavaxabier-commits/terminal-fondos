-- Las posiciones de cada cartera, en listas en lugar de en `datos`: la misma información en ~43 MB en lugar de ~74.
--   nombres, isins, pesos (% × 100.000) y clases, en el orden de siempre (de mayor a menor peso); null = sin posiciones publicadas.
--   posicion_clase: cada combinación de tipo, sector y país (unas 3.300 para 1,3 millones de posiciones).
-- `composicion.datos` se queda con lo demás (lo que lee el filtro de exposición); con las posiciones se lee en la vista
-- fondos.composicion_completa y se escribe solo con fondos.guardar_composicion.

create table fondos.posicion_clase (
  id    integer generated always as identity primary key,
  datos jsonb not null unique                -- {tipo, sector, pais}, los que tenga
);

create table fondos.composicion_nueva (
  isin          text primary key references fondos.fondo(isin) on delete cascade,
  fecha_cartera date,                        -- fecha de la cartera publicada (null: Morningstar no da desglose)
  descargada_en timestamptz not null default now(),
  datos         jsonb not null check (not datos ? 'posiciones'),
  nombres       text[],
  isins         text[],
  pesos         bigint[],
  clases        integer[],
  check ((nombres is null) = (isins is null) and (nombres is null) = (pesos is null) and (nombres is null) = (clases is null)),
  check (cardinality(nombres) = cardinality(isins) and cardinality(nombres) = cardinality(pesos)
         and cardinality(nombres) = cardinality(clases))
);

do $$
declare t text;
begin
  foreach t in array array['posicion_clase', 'composicion_nueva'] loop
    execute format('alter table fondos.%I enable row level security', t);
    execute format('revoke all on fondos.%I from anon, authenticated', t);
    execute format('grant select on fondos.%I to authenticated', t);
    execute format('create policy propietario_lee on fondos.%I for select to authenticated using ((select fondos.es_propietario()))', t);
  end loop;
end $$;

-- [{nombre, isin, peso, tipo, sector, pais}] → listas (null si no hay lista); las clases ya tienen que estar en posicion_clase
create function fondos.listas_posiciones(p jsonb, out nombres text[], out isins text[], out pesos bigint[], out clases integer[])
language sql stable set search_path = '' as $$
  select case when p is not null then coalesce(array_agg(x.v->>'nombre' order by x.o), '{}') end,
         case when p is not null then coalesce(array_agg(x.v->>'isin' order by x.o), '{}') end,
         case when p is not null then coalesce(array_agg(round((x.v->>'peso')::numeric * 100000)::bigint order by x.o), '{}') end,
         case when p is not null then coalesce(array_agg(k.id order by x.o), '{}') end
  from jsonb_array_elements(p) with ordinality x(v, o)
  left join fondos.posicion_clase k on k.datos = x.v - array['nombre', 'isin', 'peso'];
$$;
revoke execute on function fondos.listas_posiciones(jsonb) from public, anon, authenticated;

insert into fondos.posicion_clase (datos)
select distinct v - array['nombre', 'isin', 'peso'] from fondos.composicion c, jsonb_array_elements(c.datos->'posiciones') v;
analyze fondos.posicion_clase;

insert into fondos.composicion_nueva (isin, fecha_cartera, descargada_en, datos, nombres, isins, pesos, clases)
select c.isin, c.fecha_cartera, c.descargada_en, c.datos - 'posiciones', l.*
from fondos.composicion c cross join lateral fondos.listas_posiciones(c.datos->'posiciones') l;

create view fondos.composicion_completa with (security_invoker = true) as
  select c.isin, c.fecha_cartera, c.descargada_en,
         case when c.nombres is null then c.datos else c.datos || jsonb_build_object('posiciones', array_to_json(array(
           select jsonb_strip_nulls(jsonb_build_object('nombre', u.nombre, 'isin', u.isin,
                                                       'peso', trim_scale(u.peso::numeric / 100000))) || k.datos
           from unnest(c.nombres, c.isins, c.pesos, c.clases) with ordinality u(nombre, isin, peso, clase, o)
           join fondos.posicion_clase k on k.id = u.clase
           order by u.o))::jsonb) end as datos
  from fondos.composicion_nueva c;

-- Antes de borrar la tabla antigua: la vista tiene que devolver exactamente lo mismo; si no, no se cambia nada
lock table fondos.composicion in share mode;
do $$
begin
  if exists (select 1 from fondos.composicion v full join fondos.composicion_completa n using (isin)
             where v.datos is distinct from n.datos or v.fecha_cartera is distinct from n.fecha_cartera
                or v.descargada_en is distinct from n.descargada_en) then
    raise exception 'composicion: la vista no coincide con la tabla';
  end if;
end $$;
drop table fondos.composicion;
alter table fondos.composicion_nueva rename to composicion;
alter table fondos.composicion rename constraint composicion_nueva_pkey to composicion_pkey;
alter table fondos.composicion rename constraint composicion_nueva_isin_fkey to composicion_isin_fkey;
revoke all on fondos.composicion_completa from anon, authenticated;
grant select on fondos.composicion_completa to authenticated;

-- Una descarga floja no pisa lo bueno: sin desglose ({}) se queda lo anterior, y si esta vez no llegan todas las posiciones,
-- se quedan las completas de antes con su fecha (`fecha_posiciones`).
create function fondos.guardar_composicion(p_isin text, p_fecha date, p_datos jsonb) returns void
language plpgsql set search_path = '' as $$
begin
  insert into fondos.posicion_clase (datos)  -- con not exists, los que ya están no gastan números de la secuencia
  select distinct x.d from (select v - array['nombre', 'isin', 'peso'] as d from jsonb_array_elements(p_datos->'posiciones') v) x
  where not exists (select 1 from fondos.posicion_clase k where k.datos = x.d);

  insert into fondos.composicion as c (isin, fecha_cartera, datos, nombres, isins, pesos, clases)
  select p_isin, p_fecha, p_datos - 'posiciones', l.* from fondos.listas_posiciones(p_datos->'posiciones') l
  on conflict (isin) do update set descargada_en = now();

  if p_datos = '{}' then return; end if;
  if (select c.datos ? 'posiciones_todas' from fondos.composicion c where c.isin = p_isin) and not p_datos ? 'posiciones_todas' then
    update fondos.composicion c set fecha_cartera = p_fecha,
      datos = (p_datos - 'posiciones') || jsonb_build_object('posiciones_todas', true,
        'fecha_posiciones', coalesce(c.datos->'fecha_posiciones', to_jsonb(c.fecha_cartera)))
    where c.isin = p_isin;
  else
    update fondos.composicion c set fecha_cartera = p_fecha, datos = p_datos - 'posiciones',
      nombres = l.nombres, isins = l.isins, pesos = l.pesos, clases = l.clases
    from fondos.listas_posiciones(p_datos->'posiciones') l
    where c.isin = p_isin;
  end if;
end $$;
revoke execute on function fondos.guardar_composicion(text, date, jsonb) from public, anon, authenticated;
