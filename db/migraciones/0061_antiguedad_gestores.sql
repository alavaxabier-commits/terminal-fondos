-- Desde cuándo estaba en el fondo cada gestor que sale: en el mismo orden que `salen`, null si Morningstar no daba la fecha.
-- Los cambios anteriores a esta migración se quedan con la lista vacía (la fecha ya no se conserva).
alter table fondos.cambio_gestor add column salen_desde date[] not null default '{}';
