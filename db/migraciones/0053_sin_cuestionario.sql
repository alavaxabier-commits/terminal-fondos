-- Fuera el cuestionario: nos quedamos con la nota (analisis, 25-11-2026: el 20 % mejor de cada una bate a su índice casi
-- igual, porque las dos son sobre todo coste). La vista del screener deja de pasar `cuestionario` y se borran sus filas de
-- metrica (las escribía `metricas`, ventana 'cuestionario'). Se aplica cuando el código sin cuestionario esté en main.
drop view fondos.screener;
create view fondos.screener with (security_invoker = true) as
select f.isin, f.nombre, f.categoria, f.divisa, f.ter, f.srri, f.gestion, f.patrimonio_meur, f.fecha_lanzamiento,
       mi.isin is not null as myinvestor,
       (select jsonb_object_agg(m.ventana || '|' || m.nombre, m.percentil)
        from fondos.metrica m
        where m.isin = f.isin and m.percentil is not null
          and ((m.ventana = any (array['1a', '3a', '5a', '10a'])
                and m.nombre = any (array['sharpe', 'sortino', 'max_caida', 'captura_bajista', 'rentabilidad', 'tracking_error',
                                          'ratio_informacion', 'diferencia_seguimiento']))
               or (m.ventana = 'hist' and m.nombre = 'consistencia')
               or (m.ventana = 'hoy' and m.nombre = 'ter')
               or (m.ventana = '13s' and m.nombre = 'rentabilidad')
               or (m.ventana = 'hoy' and m.nombre = 'tir_neta')
               or m.ventana = any (array['nota', 'nota_1a', 'nota_3a', 'nota_5a', 'nota_10a']))) as pct,
       (select m.valor from fondos.metrica m where m.isin = f.isin and m.ventana = '5a' and m.nombre = 'rentabilidad') as r5,
       (select m.valor from fondos.metrica m where m.isin = f.isin and m.ventana = '3a' and m.nombre = 'rentabilidad') as r3,
       (select jsonb_object_agg(m.ventana || '|' || m.nombre, jsonb_build_array(m.valor, m.percentil))
        from fondos.metrica m
        where m.isin = f.isin
          and ((m.ventana = any (array['1a', '3a', '5a', '10a']) and m.nombre = any (array['rentabilidad', 'volatilidad', 'sharpe', 'max_caida']))
               or (m.ventana = any (array['1m', '2m', '3m']) and m.nombre = any (array['rentabilidad', 'diferencial_estr']))
               or (m.ventana = '12m' and m.nombre = 'meses_negativos'))) as cifras
from fondos.fondo f
left join fondos.myinvestor mi on mi.isin = f.isin and mi.abierto
where f.en_universo;

revoke all on fondos.screener from anon, authenticated;
grant select on fondos.screener to authenticated;

delete from fondos.metrica where ventana = 'cuestionario';
