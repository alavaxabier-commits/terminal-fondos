-- Los precios compactos (0058) sustituyen a la tabla antigua, tras comprobar que devuelven exactamente lo mismo.
-- Se lee con fondos.valor_liquidativo y se escribe con fondos.guardar_valores, como siempre.

-- 1. Los paquetes abiertos: días, valores y fuentes (null = todas de Morningstar) en listas, como en la tabla antigua
create view fondos.valor_anual_abierto with (security_invoker = true) as
  select a.fondo_id, a.ano, a.actualizado,
         array(select i::smallint from generate_series(0, 365) i where get_bit(a.calendario, i) = 1 order by i) as dias,
         coalesce(a.valores,
                  array(select (a.base + sum(p) over (order by o))::double precision / power(10::double precision, a.decimales)
                        from unnest(a.pasos) with ordinality u(p, o) order by o)) as valores,
         a.fuentes
  from fondos.valor_anual_nueva a;

-- 2. Si algún paquete no es idéntico (días, valores, fuentes y fecha de cambio), no se cambia nada
lock table fondos.valor_anual, fondos.valor_anual_nueva in share mode;
do $$
begin
  if exists (select 1 from fondos.valor_anual v full join fondos.valor_anual_abierto n using (fondo_id, ano)
             where v.dias is distinct from n.dias or v.valores is distinct from n.valores
                or v.actualizado is distinct from n.actualizado
                or v.fuentes is distinct from coalesce(n.fuentes, array_fill(1::smallint, array[cardinality(n.dias)]))) then
    raise exception 'valor_anual: los paquetes nuevos no coinciden con los antiguos';
  end if;
end $$;

-- 3. Cambio de tabla
create or replace view fondos.valor_liquidativo with (security_invoker = true) as
  select f.isin, (make_date(a.ano, 1, 1) + u.d)::date as fecha, u.v as valor, f.divisa,
         fondos.nombre_fuente(coalesce(u.fu, 1::smallint)) as fuente
  from fondos.valor_anual_abierto a
  join fondos.fondo f on f.id = a.fondo_id
  cross join lateral unnest(a.dias, a.valores, a.fuentes) as u(d, v, fu);

drop table fondos.valor_anual;
alter table fondos.valor_anual_nueva rename to valor_anual;
alter table fondos.valor_anual rename constraint valor_anual_nueva_pkey to valor_anual_pkey;
alter table fondos.valor_anual rename constraint valor_anual_nueva_fondo_id_fkey to valor_anual_fondo_id_fkey;
revoke all on fondos.valor_anual_abierto from anon, authenticated;
grant select on fondos.valor_anual_abierto to authenticated;

-- 4. actualizado (0051) solo se mueve si cambian los días o los valores: el mismo contenido da siempre el mismo paquete
create or replace function fondos.marcar_actualizado() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op = 'UPDATE' and (new.calendario, new.base, new.decimales, new.pasos, new.valores)
                          is not distinct from (old.calendario, old.base, old.decimales, old.pasos, old.valores) then
    new.actualizado := old.actualizado;
  else
    new.actualizado := now();
  end if;
  return new;
end $$;
create trigger valor_anual_actualizado before insert or update on fondos.valor_anual
for each row execute function fondos.marcar_actualizado();

-- 5. Escritura: como en 0014, y guarda el paquete compacto
create or replace function fondos.guardar_valores(p_isin text, p_fechas date[], p_valores double precision[], p_fuente text)
returns int language plpgsql set search_path = '' as $$
declare
  fid int;
  cod smallint := fondos.codigo_fuente(p_fuente);
  n int;
begin
  select id into fid from fondos.fondo where isin = p_isin;
  if fid is null then raise exception 'no hay ficha para %', p_isin; end if;
  if cod is null then raise exception 'fuente desconocida: %', p_fuente; end if;
  if cardinality(p_fechas) is distinct from cardinality(p_valores) then
    raise exception 'fechas y valores no casan (% y %)', cardinality(p_fechas), cardinality(p_valores);
  end if;

  with nuevos as (
    select extract(year from u.f)::smallint as ano,
           (u.f - make_date(extract(year from u.f)::int, 1, 1))::smallint as d, u.v, cod as fu
    from unnest(p_fechas, p_valores) as u(f, v)
    where u.v > 0),
  anos as (select distinct ano from nuevos),
  viejos as (
    select a.ano, u.d, u.v, coalesce(u.fu, 1::smallint) as fu
    from fondos.valor_anual_abierto a join anos using (ano)
    cross join lateral unnest(a.dias, a.valores, a.fuentes) as u(d, v, fu)
    where a.fondo_id = fid),
  juntos as (
    select distinct on (ano, d) ano, d, v, fu
    from (select ano, d, v, fu, 1 as prioridad from nuevos
          union all
          select ano, d, v, fu, 2 from viejos) x
    order by ano, d, prioridad),
  paquetes as (
    select ano, array_agg(d order by d) as dias, array_agg(v order by d) as valores, array_agg(fu order by d) as fuentes
    from juntos group by ano)
  insert into fondos.valor_anual (fondo_id, ano, calendario, base, decimales, pasos, valores, fuentes)
  select fid, p.ano, fondos.calendario(p.dias), c.base, c.decimales, c.pasos, c.valores,
         case when 1 = all (p.fuentes) then null else p.fuentes end
  from paquetes p cross join lateral fondos.compactar_valores(p.valores) c
  on conflict (fondo_id, ano) do update
    set calendario = excluded.calendario, base = excluded.base, decimales = excluded.decimales, pasos = excluded.pasos,
        valores = excluded.valores, fuentes = excluded.fuentes;
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function fondos.guardar_valores(text, date[], double precision[], text) from public, anon, authenticated;

-- 6. marcar_universo (0048): el último día sale del calendario
create or replace function fondos.marcar_universo(min_patrimonio_meur numeric default 50, min_anos integer default 3,
                                                  tope integer default 100, max_minima numeric default 10000)
returns integer
language sql
set search_path to ''
as $function$
  update fondos.fondo f set ultimo_valor = u.ultima
  from (select distinct on (fondo_id) fondo_id,
               make_date(ano, 1, 1) + (select max(d) from generate_series(0, 365) d where get_bit(calendario, d) = 1) as ultima
        from fondos.valor_anual order by fondo_id, ano desc) u
  where u.fondo_id = f.id and f.ultimo_valor is distinct from u.ultima;

  with apta as (
    select f.isin, coalesce(f.fund_id, f.isin) as fondo, f.categoria, f.patrimonio_meur, f.divisa, f.nombre,
           f.inversion_minima, f.ter, m.isin is not null as en_myinvestor
    from fondos.fondo f
    left join fondos.myinvestor m on m.isin = f.isin and m.abierto
    where f.categoria is not null
      and (m.isin is not null or f.patrimonio_meur >= min_patrimonio_meur)
      and f.fecha_lanzamiento <= current_date - make_interval(years => case when m.isin is not null then 1 else min_anos end)
      and f.actualizado_en > now() - interval '90 days'
      and (f.ultimo_valor >= current_date - 120 or (f.ultimo_valor is null and m.isin is not null))),
  clase as (
    select distinct on (fondo) isin, fondo, categoria, patrimonio_meur, en_myinvestor
    from apta
    order by fondo,
             en_myinvestor desc,
             (divisa = 'EUR') desc nulls last,
             fondos.es_particular(nombre, inversion_minima, max_minima) desc,
             (nombre ~* '(acc|acum|accumulation|capitalisation|thes)\M') desc,
             (nombre ~* '(dis|dist|distribution|inc|income)\M') asc,
             ter asc nulls last, isin),
  elegido as (
    select * from (
      select c.*, row_number() over (partition by categoria order by patrimonio_meur desc nulls last, isin) as puesto
      from clase c) x
    where puesto <= tope or en_myinvestor),
  dentro as (
    select a.isin from apta a join elegido e using (fondo)
    where a.isin = e.isin or (e.en_myinvestor and a.en_myinvestor))
  update fondos.fondo f set en_universo = (f.isin in (select isin from dentro))
  where f.en_universo is distinct from (f.isin in (select isin from dentro));

  select count(*) from (select fondos.asignar_indices()) x;

  select count(*)::int from fondos.fondo where en_universo;
$function$;

revoke execute on function fondos.marcar_universo(numeric, integer, integer, numeric) from public, anon, authenticated;
