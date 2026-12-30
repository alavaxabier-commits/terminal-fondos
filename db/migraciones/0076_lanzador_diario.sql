-- GitHub arranca sus tareas programadas entre 6 y 15 horas tarde: la diaria la lanza la base a su hora (pg_cron + pg_net) con un
-- token de GitHub que solo puede lanzar acciones de este repositorio, guardado en Vault con el nombre «github_diario». Sin él no
-- hace nada y queda el horario de GitHub (diario.yml), que con --si-falta no repite el trabajo si coinciden.
create extension if not exists pg_cron;
create extension if not exists pg_net;

create or replace function fondos.lanzar_diario() returns bigint
language sql set search_path = '' as $$
  select net.http_post(
    url := 'https://api.github.com/repos/alavaxabier-commits/terminal-fondos/actions/workflows/diario.yml/dispatches',
    headers := jsonb_build_object('Authorization', 'Bearer ' || s.decrypted_secret, 'Accept', 'application/vnd.github+json',
                                  'Content-Type', 'application/json', 'User-Agent', 'terminal-fondos'),
    body := '{"ref": "main", "inputs": {"orden": "diario", "argumentos": "--si-falta"}}'::jsonb)
  from vault.decrypted_secrets s where s.name = 'github_diario'
$$;
revoke execute on function fondos.lanzar_diario() from public, anon, authenticated;

-- De martes a sábado, 05:17 UTC: 6:17 en Madrid (7:17 en verano)
select cron.schedule('diario', '17 5 * * 2-6', 'select fondos.lanzar_diario()');
