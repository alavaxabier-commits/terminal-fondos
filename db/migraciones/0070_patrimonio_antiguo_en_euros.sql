-- El buscador de Morningstar daba el patrimonio en libras y se guardaba como euros. Se ve al llegar los primeros valores del
-- resumen de cotización: saltan ×1,17–1,2 (1 € = 0,83559 £ el 13-11-2026, su último día) en fondos de todas las divisas, y
-- los siguientes ya no. Aquí se pasan a euros los que quedan de entonces, en el historial y en las fichas: los anteriores a
-- la primera composición de cada fondo, que es la que refresca la ficha. Los fondos con id mayor de 137244 se dieron de
-- alta después, ya en euros. No se puede pasar dos veces.
with refresco as (
  select isin, min(ts)::date as dia from fondos.registro_descarga
  where ts > '2026-11-13 12:00+00' and mensaje like 'composición:%' and estado in ('ok', 'aviso') group by isin),
antiguas as (
  select h.fondo_id, h.fecha, h.patrimonio_meur
  from fondos.historial_patrimonio h join fondos.fondo f on f.id = h.fondo_id left join refresco r on r.isin = f.isin
  where f.id <= 137244 and (r.dia is null or h.fecha <= r.dia)),
historial as (
  update fondos.historial_patrimonio h set patrimonio_meur = round(h.patrimonio_meur / 0.83559, 2)
  from antiguas a where a.fondo_id = h.fondo_id and a.fecha = h.fecha)
update fondos.fondo f set patrimonio_meur = round(f.patrimonio_meur / 0.83559, 2)
where f.id <= 137244 and f.patrimonio_meur is not null
  and (not exists (select 1 from refresco r where r.isin = f.isin)
       -- refrescada sin patrimonio: se quedó el de antes
       or exists (select 1 from antiguas a where a.fondo_id = f.id and a.patrimonio_meur = f.patrimonio_meur));
