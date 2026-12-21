-- Precios más compactos con la misma información: ~40 MB en lugar de ~112. Cada paquete anual guarda
--   calendario: 366 bits, uno por día del año (el 0 es el 1 de enero), a 1 si hay valor;
--   base, decimales, pasos: el primer valor en entero (valor × 10^decimales) y lo que cambia cada valor sobre el anterior
--     (el primer paso es 0); si no cabe o no se recupera el valor exacto, van tal cual en `valores`;
--   fuentes: solo si alguna no es Morningstar.
-- Aquí se crea la tabla nueva y se copia; 0059 comprueba que es idéntica y la pone en lugar de la antigua. En producción la
-- copia se hizo por tramos de fondo_id (de una vez pasa del tiempo máximo de la conexión).

create table fondos.valor_anual_nueva (
  fondo_id    integer not null references fondos.fondo(id) on delete cascade,
  actualizado timestamptz not null default now(),
  base        integer,
  ano         smallint not null,
  decimales   smallint,
  calendario  bit varying(366) not null check (length(calendario) = 366),
  pasos       smallint[],
  valores     double precision[],
  fuentes     smallint[],                 -- 1 morningstar · 2 yahoo · 3 ft; null = todas 1
  primary key (fondo_id, ano),
  check ((pasos is null) = (valores is not null) and (pasos is null) = (base is null) and (pasos is null) = (decimales is null)),
  check (bit_count(calendario) = cardinality(coalesce(pasos::double precision[], valores))),
  check (fuentes is null or bit_count(calendario) = cardinality(fuentes))
);
alter table fondos.valor_anual_nueva enable row level security;
revoke all on fondos.valor_anual_nueva from anon, authenticated;
grant select on fondos.valor_anual_nueva to authenticated;
create policy propietario_lee on fondos.valor_anual_nueva for select to authenticated using ((select fondos.es_propietario()));

-- Valores de un año en orden → base, decimales y pasos si se recuperan exactos; si no, los propios valores
create function fondos.compactar_valores(v double precision[], out base integer, out decimales smallint, out pasos smallint[],
                                         out valores double precision[])
language plpgsql immutable set search_path = '' as $$
declare
  escala double precision;
begin
  foreach decimales in array array[2, 3, 4, 6]::smallint[] loop
    escala := power(10::double precision, decimales);
    continue when (select max(x) from unnest(v) x) * escala > 2147483647
               or (select bool_or(round(x * escala) / escala <> x) from unnest(v) x);
    select array_agg(case when abs(p) <= 32767 then p::smallint end order by o) into pasos
    from (select o, n - lag(n, 1, n) over (order by o) as p
          from (select o, round(x * escala)::bigint as n from unnest(v) with ordinality u(x, o)) e) d
    having max(abs(p)) <= 32767;
    if pasos is not null then
      base := round(v[1] * escala);
      return;
    end if;
  end loop;
  decimales := null;
  valores := v;
end $$;
revoke execute on function fondos.compactar_valores(double precision[]) from public, anon, authenticated;

create function fondos.calendario(dias smallint[]) returns bit varying
language sql immutable set search_path = '' as $$
  select string_agg(case when i = any (dias) then '1' else '0' end, '' order by i)::bit varying from generate_series(0, 365) i;
$$;
revoke execute on function fondos.calendario(smallint[]) from public, anon, authenticated;

insert into fondos.valor_anual_nueva (fondo_id, ano, actualizado, calendario, base, decimales, pasos, valores, fuentes)
select a.fondo_id, a.ano, a.actualizado, fondos.calendario(a.dias), c.base, c.decimales, c.pasos, c.valores,
       case when 1 = all (a.fuentes) then null else a.fuentes end
from fondos.valor_anual a cross join lateral fondos.compactar_valores(a.valores) c
order by a.fondo_id, a.ano;
