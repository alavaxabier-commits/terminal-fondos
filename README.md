# Terminal de fondos

Seguimiento de fondos de inversión y selección de candidatos para mis carteras. Especificación completa en el documento «Terminal de fondos — Especificación».

```
fondos/              paquete Python
  proveedores/       morningstar (buscador y series), yahoo (respaldo verificado), ft (referencia), bce (cambios y €STR)
  validacion.py      huecos, saltos y paso a semanal (sin red)
  ingesta.py         qué fondos tocan hoy, de dónde y cómo se guardan
  db.py              Postgres (Supabase), esquema «fondos»
db/migraciones/      SQL del esquema
tests/               pytest, sin red ni base de datos
.github/workflows/   ingesta diaria y tests
```

## Puesta en marcha (tu propia copia)

La web de este repositorio apunta a una base en la que solo entra su propietario. Una copia necesita su propia base, sus tareas de datos y su web: cuentas de GitHub, Supabase y Cloudflare.

1. **Repositorio**: haz un fork y activa los workflows en la pestaña Actions (en los forks vienen desactivados). Si es privado, los minutos de Actions son limitados.
2. **Base de datos**: crea un proyecto en Supabase, copia la cadena de Connect › **Session pooler** y aplica todas las migraciones en orden:

   ```bash
   export DATABASE_URL='postgresql://…'
   for f in db/migraciones/*.sql; do psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f "$f" || break; done
   ```

3. **Acceso**: en Supabase, añade `fondos` a los esquemas expuestos de la Data API, crea tu usuario con contraseña (Authentication › Users) y desactiva los registros nuevos. Autoriza ese mismo correo, en minúsculas, en el SQL Editor:

   ```sql
   insert into fondos.propietario values ('tu@correo.com');
   ```

4. **Web**: cambia `URL` y `CLAVE_PUBLICA` en `web/src/datos/supabase.ts` por las de tu proyecto (la clave *publishable*, nunca la secreta).
5. **Secretos en GitHub** (Settings › Secrets and variables › Actions): `DATABASE_URL` y, para publicar la web, `CLOUDFLARE_API_TOKEN` y `CLOUDFLARE_ACCOUNT_ID` (o conecta el repositorio desde Cloudflare y omite estos dos).
6. **Publicación**: sube el cambio a `main` o lanza el workflow Web. Pon la dirección `….workers.dev` en Supabase › Authentication › URL Configuration, para que funcione el enlace mágico.
7. **Carga de datos**, en Actions y por este orden:
   1. *Ingesta diaria*, orden `prueba-red` con un ISIN: comprueba las fuentes sin tocar la base.
   2. *Ingesta diaria*, orden `alta` con los ISIN de los índices de referencia, separados por espacios. Quedan también en Seguimiento, de donde se pueden quitar. Salen de:

      ```sql
      select string_agg(distinct proxy_isin, ' ') from fondos.indice;
      ```

   3. *Universo semanal*, varias veces: cada ejecución da de alta como mucho 150 fondos de MyInvestor (`tope` en `altas_myinvestor`, `fondos/__main__.py`). Después se repite cada domingo.
   4. *Ingesta diaria*, orden `diario`: 10 años de precios diarios (hasta 2.000 fondos por ejecución; `precios --tanda 5000` lo hace de una vez) y las métricas. Después se repite de martes a sábado.
   5. Opcional: órdenes `notas` y `fiabilidad`, para reconstruir el historial de notas.

A tener en cuenta:

- El buscador de Morningstar está cerrado desde noviembre de 2026: en una base nueva no entran solos los fondos de comparación que MyInvestor no vende, así que los percentiles no coinciden con los de la base original.
- Los datos salen de fuentes no oficiales de Morningstar y MyInvestor, que pueden cambiar o tener condiciones de uso propias.

La orden `estado` (en local) muestra cuántos valores tiene cada fondo, desde y hasta cuándo, el mayor hueco y los errores recientes.

## En local

```bash
python -m venv .venv && . .venv/bin/activate
pip install -e '.[dev]'
cp .env.example .env    # y pon tu DATABASE_URL
python -m pytest -q
set -a; . ./.env; set +a; python -m fondos estado
```

## Fase 0: cuándo está cerrada

- Mis fondos tienen 10 años de valores (o desde su lanzamiento) sin huecos de más de 5 días hábiles.
- La ingesta diaria lleva una semana seguida sin fallos.
