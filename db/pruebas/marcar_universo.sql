-- marcar_universo: una ficha de hace 30 días sigue valiendo; sin valores, solo entran los de MyInvestor.
-- Se pasa a mano (begin … rollback): no deja nada.
begin;
insert into fondos.fondo (isin, nombre, categoria, divisa, patrimonio_meur, fecha_lanzamiento, actualizado_en, ultimo_valor)
values ('ZZ0000000001', 'Prueba vieja', 'Global Large-Cap Blend Equity', 'EUR', 99999, '2010-01-01', now() - interval '30 days', current_date - 5),
       ('ZZ0000000002', 'Prueba sin valores', 'Global Large-Cap Blend Equity', 'EUR', 99999, '2010-01-01', now(), null);
select fondos.marcar_universo();
select isin, en_universo,
       case isin when 'ZZ0000000001' then en_universo else not en_universo end as correcto
from fondos.fondo where isin like 'ZZ00000000%';  -- las dos filas, correcto = true
rollback;
