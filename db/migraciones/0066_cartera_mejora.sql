-- Qué fondo mejoraría cada cartera si sustituyera a uno de los suyos con el mismo peso: diferencias (cartera con el cambio
-- menos cartera de hoy, tanto por uno; el Sharpe, a secas). La escribe `metricas` cada día (fondos/calculo.py, `mejoras`).
create table fondos.cartera_mejora (
  cartera_id       bigint not null references fondos.cartera(id) on delete cascade,
  sale             text not null references fondos.fondo(isin) on delete cascade,
  entra            text not null references fondos.fondo(isin) on delete cascade,
  sharpe_3a        real not null,
  sharpe_5a        real,              -- null: sin cinco años de historia común
  rentabilidad_3a  real not null,
  volatilidad_3a   real not null,
  caida_3a         real not null,     -- positivo: cae menos
  misma_categoria  boolean not null,
  myinvestor       boolean not null,
  orden            smallint not null, -- 1 = la mejor de su hueco
  primary key (cartera_id, sale, entra)
);
alter table fondos.cartera_mejora enable row level security;
revoke all on fondos.cartera_mejora from anon, authenticated;
grant select on fondos.cartera_mejora to authenticated;
create policy propietario_lee on fondos.cartera_mejora for select to authenticated using ((select fondos.es_propietario()));

-- Con qué pesos se calculó (en el orden de isins), para avisar también si solo han cambiado los pesos.
alter table fondos.diversificacion_base add column pesos numeric[];
