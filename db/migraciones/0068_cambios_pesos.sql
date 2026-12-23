-- Historial de una cartera: cada cambio guarda los pesos de antes y de después ({isin: %}), que anota la propia función.
-- Así la web enseña qué cambió y si compensó, y borrar un cambio no altera los demás. Una fila por guardado (`sale` y
-- `entra` quedan para las antiguas); si los pesos no cambian, no se anota nada.
alter table fondos.cartera_cambio add column antes jsonb, add column despues jsonb;

create or replace function fondos.guardar_cartera(p_id bigint, p_cartera jsonb, p_fondos jsonb, p_cambios jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_antes jsonb := (select coalesce(jsonb_object_agg(isin, peso), '{}') from fondos.cartera_fondo where cartera_id = p_id);
  v_despues jsonb;
begin
  update fondos.cartera set
    nombre = p_cartera->>'nombre', objetivo = p_cartera->>'objetivo', rebalanceo = p_cartera->>'rebalanceo',
    banda = (p_cartera->>'banda')::numeric, banda_tipo = p_cartera->>'banda_tipo', revision = p_cartera->>'revision'
  where id = p_id;
  insert into fondos.cartera_fondo (cartera_id, isin, peso)
    select p_id, f->>'isin', (f->>'peso')::numeric from jsonb_array_elements(p_fondos) f
  on conflict (cartera_id, isin) do update set peso = excluded.peso;
  delete from fondos.cartera_fondo
  where cartera_id = p_id and isin not in (select f->>'isin' from jsonb_array_elements(p_fondos) f);
  select coalesce(jsonb_object_agg(isin, peso), '{}') into v_despues from fondos.cartera_fondo where cartera_id = p_id;
  insert into fondos.cartera_cambio (cartera_id, sale, entra, motivo, antes, despues)
    select p_id, x->>'sale', x->>'entra', x->>'motivo', v_antes, v_despues from jsonb_array_elements(p_cambios) x
    where v_antes <> v_despues;
end $$;
