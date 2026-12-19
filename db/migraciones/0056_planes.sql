-- Planes de cartera: el reparto por índices (huecos) que se decide antes de elegir fondos. Los edita la web.
create table fondos.plan (
  id         bigint generated always as identity primary key,
  nombre     text not null unique,
  horizonte  int not null default 10 check (horizonte between 1 and 50),  -- años
  inicial    numeric not null default 10000 check (inicial >= 0),         -- €
  aporte     numeric not null default 0 check (aporte >= 0),              -- € al mes
  notas      text,
  creado     date not null default current_date
);

create table fondos.plan_hueco (
  plan_id   bigint not null references fondos.plan(id) on delete cascade,
  indice_id text not null references fondos.indice(id),
  peso      numeric not null check (peso > 0 and peso <= 100),           -- %
  primary key (plan_id, indice_id)
);

alter table fondos.cartera add column plan_id bigint references fondos.plan(id) on delete set null;

alter table fondos.plan enable row level security;
alter table fondos.plan_hueco enable row level security;
revoke all on fondos.plan, fondos.plan_hueco from anon;
grant select, insert, update, delete on fondos.plan, fondos.plan_hueco to authenticated;
create policy propietario_lee on fondos.plan for select to authenticated using ((select fondos.es_propietario()));
create policy propietario_lee on fondos.plan_hueco for select to authenticated using ((select fondos.es_propietario()));
create policy propietario_escribe on fondos.plan for all to authenticated
  using ((select fondos.es_propietario())) with check ((select fondos.es_propietario()));
create policy propietario_escribe on fondos.plan_hueco for all to authenticated
  using ((select fondos.es_propietario())) with check ((select fondos.es_propietario()));

-- Guardar un plan en una transacción: sus datos y sus huecos (los que no vienen se borran). Security invoker: manda RLS.
create function fondos.guardar_plan(p_id bigint, p_plan jsonb, p_huecos jsonb) returns void
language plpgsql security invoker set search_path = '' as $$
begin
  update fondos.plan set
    nombre = p_plan->>'nombre', horizonte = (p_plan->>'horizonte')::int, inicial = (p_plan->>'inicial')::numeric,
    aporte = (p_plan->>'aporte')::numeric, notas = p_plan->>'notas'
  where id = p_id;
  insert into fondos.plan_hueco (plan_id, indice_id, peso)
    select p_id, h->>'indice_id', (h->>'peso')::numeric from jsonb_array_elements(p_huecos) h
  on conflict (plan_id, indice_id) do update set peso = excluded.peso;
  delete from fondos.plan_hueco
  where plan_id = p_id and indice_id not in (select h->>'indice_id' from jsonb_array_elements(p_huecos) h);
end $$;
revoke execute on function fondos.guardar_plan(bigint, jsonb, jsonb) from public, anon;
grant execute on function fondos.guardar_plan(bigint, jsonb, jsonb) to authenticated;
