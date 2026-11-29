-- El patrimonio del resumen de cotización (quote/v7) viene en la divisa de la clase y se guardaba tal cual como si fueran
-- euros (desde el 13-11-2026, cuando dejó de pasar el buscador, que lo daba en euros). Desde ahora guardar_fondo lo
-- convierte; aquí se pasan a euros los ya guardados (fichas refrescadas después del último buscador, en otra divisa) y se
-- borran las líneas de historial_patrimonio que copiaron esos valores (el domingo se vuelven a anotar, ya en euros).
with cambio as (
  select distinct on (divisa) divisa, por_eur from fondos.tipo_cambio order by divisa, fecha desc),
afectados as (
  select f.id, f.patrimonio_meur / c.por_eur as en_euros
  from fondos.fondo f join cambio c on c.divisa = f.divisa
  where f.actualizado_en > '2026-11-13 12:00+00' and f.divisa <> 'EUR' and f.patrimonio_meur is not null),
borrados as (
  delete from fondos.historial_patrimonio h using afectados a where h.fondo_id = a.id and h.fecha > '2026-11-16')
update fondos.fondo f set patrimonio_meur = round(a.en_euros::numeric, 2) from afectados a where f.id = a.id;
