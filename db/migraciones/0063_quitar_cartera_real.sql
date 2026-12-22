-- Deshace la 0062: la cartera real se queda en Finanzas y aquí solo hay carteras modelo.
delete from fondos.cartera where recibida is not null;  -- sus fondos y su diversificación caen en cascada
drop function fondos.recibir_cartera_real(jsonb);
alter table fondos.cartera drop column recibida;  -- y con ella el índice cartera_una_real
revoke usage on schema fondos from finanzas_envio;
drop role finanzas_envio;
