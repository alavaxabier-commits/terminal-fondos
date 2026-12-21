-- Prueba de fondos.guardar_valores y de la vista fondos.valor_liquidativo (migración 0014). No deja nada: acaba en rollback.
-- Se pasa a mano contra la base (SQL editor de Supabase o psql); si algo falla, el assert para con su mensaje.
begin;

insert into fondos.fondo (isin, nombre, divisa) values ('ZZ000PRUEBA0', 'Fondo de prueba', 'EUR');

-- Primera carga: dos días de 2025 y dos de 2026
select fondos.guardar_valores('ZZ000PRUEBA0', array['2025-12-30', '2025-12-31', '2026-01-02', '2026-01-05']::date[],
                              array[10, 11, 12, 13]::double precision[], 'morningstar');
-- Segunda: se solapa en 2025-12-31 y 2026-01-02 (en los dos años) y añade 2026-01-06
do $$
begin
  assert fondos.guardar_valores('ZZ000PRUEBA0', array['2025-12-31', '2026-01-02', '2026-01-06']::date[],
                                array[21, 22, 23]::double precision[], 'yahoo') = 2, 'debía tocar los paquetes de 2025 y 2026';
end $$;

do $$
declare
  esperado text := '2025-12-30 10 morningstar|2025-12-31 21 yahoo|2026-01-02 22 yahoo|2026-01-05 13 morningstar|2026-01-06 23 yahoo';
  visto text;
begin
  assert (select count(*) from fondos.valor_anual a join fondos.fondo f on f.id = a.fondo_id
          where f.isin = 'ZZ000PRUEBA0') = 2, 'debía haber un paquete por año';
  select string_agg(fecha || ' ' || valor || ' ' || fuente, '|' order by fecha) into visto
  from fondos.valor_liquidativo where isin = 'ZZ000PRUEBA0';
  assert visto = esperado, format('la vista devuelve %s', visto);   -- en la misma fecha manda lo nuevo; lo demás se conserva
  assert (select bool_and(divisa = 'EUR') from fondos.valor_liquidativo where isin = 'ZZ000PRUEBA0'), 'divisa de la ficha';

  -- Paquetes compactos (0058): salto enorme, muchos decimales, valor alto y 31 de diciembre de un bisiesto, sin perder nada
  perform fondos.guardar_valores('ZZ000PRUEBA0', array['2024-01-01', '2024-06-03', '2024-12-31']::date[], v, 'morningstar')
  from (values (array[1.1, 900000.25, 0.333333333333]::double precision[])) x(v);
  assert (select array_agg(valor order by fecha) = array[1.1, 900000.25, 0.333333333333]::double precision[]
                 and max(fecha) = '2024-12-31' from fondos.valor_liquidativo
          where isin = 'ZZ000PRUEBA0' and fecha < '2025-01-01'), 'valores raros';
  perform fondos.guardar_valores('ZZ000PRUEBA0', array['2023-01-02', '2023-01-03']::date[], array[12.3456, 12.3512], 'morningstar');
  assert (select a.decimales = 4 and a.pasos = array[0, 56]::smallint[] and a.fuentes is null
          from fondos.valor_anual a join fondos.fondo f on f.id = a.fondo_id
          where f.isin = 'ZZ000PRUEBA0' and a.ano = 2023), 'cuatro decimales compactos';
  raise notice 'guardar_valores: todo bien';
end $$;

rollback;
