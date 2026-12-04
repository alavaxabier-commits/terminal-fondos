-- Cuándo cambió de verdad cada paquete anual: metricas guarda los precios en la caché de Actions y solo baja de la
-- base los paquetes con actualizado posterior a su copia (egress). guardar_valores reescribe los años que toca aunque
-- no cambien, así que el trigger solo mueve la fecha si cambian los días o los valores (las fuentes no cuentan).
alter table fondos.valor_anual add column actualizado timestamptz not null default now();

create function fondos.marcar_actualizado() returns trigger
language plpgsql set search_path to '' as $$
begin
  if tg_op = 'UPDATE' and new.dias is not distinct from old.dias and new.valores is not distinct from old.valores then
    new.actualizado := old.actualizado;
  else
    new.actualizado := now();
  end if;
  return new;
end $$;

revoke execute on function fondos.marcar_actualizado() from public, anon, authenticated;

create trigger valor_anual_actualizado before insert or update on fondos.valor_anual
for each row execute function fondos.marcar_actualizado();
