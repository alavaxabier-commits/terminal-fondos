-- El Screener enseña una clase de cada fondo: la vista dice de qué fondo es cada clase (fund_id, al final; lo demás, igual que en 0057).
create or replace view fondos.screener with (security_invoker = true) as
select f.isin, f.nombre, f.categoria, f.divisa, f.ter, f.srri, f.gestion, f.patrimonio_meur, f.fecha_lanzamiento,
  mi.isin is not null as myinvestor, m.pct, m.r5, m.r3, m.cifras, f.fund_id
from fondos.fondo f
left join fondos.myinvestor mi on mi.isin = f.isin and mi.abierto
left join lateral (
  select
    jsonb_object_agg(k.ventana || '|' || k.nombre, u.percentil::numeric(5,1)) filter (where u.percentil is not null and (
      (k.ventana in ('1a', '3a', '5a', '10a') and k.nombre in ('sharpe', 'sortino', 'max_caida', 'captura_bajista', 'rentabilidad', 'tracking_error', 'ratio_informacion', 'diferencia_seguimiento'))
      or (k.ventana = 'hist' and k.nombre = 'consistencia')
      or (k.ventana = 'hoy' and k.nombre in ('ter', 'tir_neta'))
      or (k.ventana = '13s' and k.nombre = 'rentabilidad')
      or k.ventana in ('nota', 'nota_1a', 'nota_3a', 'nota_5a', 'nota_10a'))) as pct,
    max(u.valor) filter (where k.ventana = '5a' and k.nombre = 'rentabilidad') as r5,
    max(u.valor) filter (where k.ventana = '3a' and k.nombre = 'rentabilidad') as r3,
    jsonb_object_agg(k.ventana || '|' || k.nombre, jsonb_build_array(u.valor, u.percentil::numeric(5,1))) filter (where
      (k.ventana in ('1a', '3a', '5a', '10a') and k.nombre in ('rentabilidad', 'volatilidad', 'sharpe', 'max_caida'))
      or (k.ventana in ('1m', '2m', '3m') and k.nombre in ('rentabilidad', 'diferencial_estr'))
      or (k.ventana = '12m' and k.nombre = 'meses_negativos')) as cifras
  from fondos.metrica_paquete p
  cross join lateral unnest(p.claves, p.valores, p.percentiles) as u(clave, valor, percentil)
  join fondos.metrica_clave k on k.id = u.clave
  where p.fondo_id = f.id
) m on true
where f.en_universo;
