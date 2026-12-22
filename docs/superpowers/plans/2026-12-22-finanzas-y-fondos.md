# Finanzas y Fondos: un solo mando · plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** menú común entre Finanzas y la terminal, y la cartera real (ISIN y pesos) enviada cada día laborable de una a otra.

**Architecture:** la cartera real es una fila más de `fondos.cartera`, marcada con `recibida`, así que Revisión, X-Ray y simulador la leen sin cambios. Finanzas calcula los pesos con su motor y llama a una función de Postgres con un usuario que no puede hacer otra cosa. El menú son enlaces: dos webs, dos sesiones.

**Tech Stack:** Postgres 17 (Supabase), Node 20 y `psql` en Actions, React 19 + TypeScript + Vitest (terminal), JavaScript sin compilar + `node:test` (Finanzas).

**Spec:** `docs/superpowers/specs/2026-12-22-finanzas-y-fondos-design.md`

## Global Constraints

- Este repositorio es público: ni importes, ni fondos reales, ni la dirección de Finanzas, ni claves, tampoco en tests o commits. ISIN de prueba: los de fichas cualesquiera de la base o inventados.
- A la terminal solo llegan ISIN y pesos en %. Nunca importes.
- Las claves las crea y guarda el propietario; no pasan por el chat.
- Textos en español; en Finanzas, en plural («tenéis»). Estilo de cada `DESIGN.md`. Sin dependencias nuevas.
- Finanzas: todo `web/` en un solo pull request, y `VERSION` de `web/sw.js` sube una vez.
- Rutas: `T/` = terminal-fondos, `F/` = Finanzas.

## Review Focus

1. Fondo con valor y sin ISIN en Finanzas: el envío falla entero y lo nombra; no manda una cartera incompleta que sume 100 (Task 2).
2. El mismo ISIN en dos carteras de Finanzas: llega una vez, con los pesos sumados (Task 2).
3. Redondeo que deja 99,99 o un fondo en 0,00: la suma es 100 exacta y no va ningún peso 0 (Task 2).
4. Duplicar la cartera real: sale una modelo editable, no una segunda real que choque con el índice único (Task 3).
5. Dirección de Finanzas mal escrita o `javascript:…`: no se guarda y el menú enseña el nombre de siempre (Task 4).

---

### Task 1: Base que recibe la cartera

**Files:**
- Create: `T/db/migraciones/0061_cartera_real.sql`, `T/db/pruebas/recibir_cartera_real.sql`

**Interfaces:**
- Produces: `fondos.cartera.recibida timestamptz` (null = modelo); `fondos.recibir_cartera_real(p_fondos jsonb) returns void`, con `[{"isin": text, "peso": number}]`; usuario `finanzas_envio`.

- [ ] **Step 1: Prueba** (`begin … rollback`, como `guardar_plan.sql`; toma tres ISIN de `fondos.fondo` con `limit 3`). Comprueba con `assert`:
  - Primer envío 60/40: una cartera con `recibida` no nula, nombre `Mi cartera real`, `rebalanceo = 'mensual'` y dos fondos.
  - Segundo envío 70/30 cambiando un fondo: misma `id`, dos fondos, el que salió ya no está, cero líneas en `cartera_cambio`.
  - `archivada = true`, `referencia` puesta y otro envío: vuelve a `archivada = false` y conserva la `referencia`.
  - Cada rechazo lanza excepción y deja la cartera igual: `null`, `[]`, ISIN repetido, peso 0, suma 99, ISIN sin ficha (el mensaje contiene el ISIN).
  - `has_table_privilege('finanzas_envio', c.oid, 'select, insert, update, delete')` es falso en todas las tablas y vistas de `fondos`.
  - `has_function_privilege` de `recibir_cartera_real`: verdadero para `finanzas_envio`; falso para `anon` y `authenticated`.
- [ ] **Step 2:** Pasarla con `execute_sql`. Esperado: falla, `finanzas_envio` o la función no existen.
- [ ] **Step 3: Migración**
  - `alter table fondos.cartera add column recibida timestamptz;` y `create unique index cartera_una_real on fondos.cartera ((true)) where recibida is not null;`
  - Función `plpgsql security definer set search_path = ''`. Valida primero (suma con tolerancia 0,1) y después inserta o actualiza la fila con `recibida is not null`; hace upsert de `cartera_fondo` y borra los que no vienen, como `guardar_cartera`. No toca `referencia` ni `plan_id`.
  - Permisos:

```sql
revoke execute on function fondos.recibir_cartera_real(jsonb) from public, anon, authenticated;
create role finanzas_envio login noinherit connection limit 2;  -- sin contraseña: la pone el propietario
grant usage on schema fondos to finanzas_envio;
grant execute on function fondos.recibir_cartera_real(jsonb) to finanzas_envio;
```

- [ ] **Step 4:** Aplicarla con `apply_migration`, repetir la prueba (sin errores) y revisar `get_advisors` de seguridad: ningún aviso nuevo.
- [ ] **Step 5: Commit** «Base: cartera real recibida de Finanzas».
- [ ] **Step 6 (propietario):** en su terminal, `openssl rand -hex 32`. En el editor SQL de Supabase (proyecto fondos), `alter role finanzas_envio password '…'`. En los secretos de Actions de Finanzas, `TERMINAL_DATABASE_URL` con la dirección del *session pooler*, usuario `finanzas_envio.<ref del proyecto>` y `?sslmode=require` al final.

### Task 2: Envío desde Finanzas

**Files:**
- Modify: `F/web/calc.js` (junto a `esInversion`, y en el `return`), `F/.github/workflows/precios.yml`
- Create: `F/scripts/terminal.mjs`
- Test: `F/tests/calc.test.js`

**Interfaces:**
- Consumes: `recibir_cartera_real` (Task 1); `allDocs`, `hoyMadrid` de `lib.mjs`; `Calc.derive(cfg, months, ops, precios, today).funds`.
- Produces: `Calc.pesosInversion(funds, cfg) → [{ isin, peso }]`, de mayor a menor.

- [ ] **Step 1: Test que falla**

```js
test('pesos de la cartera de inversión para la terminal', () => {
  const f = (nombre, isin, valor, finalidad = 'Largo plazo') => ({ nombre, isin, valor, finalidad });
  const cfg = { carteras: ['Jubilación'] };
  const p = C.pesosInversion([f('A', 'XX0000000001', 100), f('B', 'XX0000000002', 100), f('C', 'xx0000000003 ', 100),
    f('Hucha', 'XX0000000004', 900, 'Colchón'), f('Vacío', '', 0)], cfg);
  assert.deepEqual(p.map(x => x.peso), [33.34, 33.33, 33.33]);   // el resto, al mayor
  assert.equal(p[2].isin, 'XX0000000003');
  assert.deepEqual(C.pesosInversion([f('A', 'XX0000000001', 50), f('A2', 'XX0000000001', 25, 'Jubilación'), f('B', 'XX0000000002', 25)], cfg),
    [{ isin: 'XX0000000001', peso: 75 }, { isin: 'XX0000000002', peso: 25 }]);
  assert.deepEqual(C.pesosInversion([f('A', 'XX0000000001', 1e6), f('Resto', 'XX0000000002', 1)], cfg), [{ isin: 'XX0000000001', peso: 100 }]);
  assert.throws(() => C.pesosInversion([f('Sin código', '', 10)], cfg), /Sin código/);
  assert.deepEqual(C.pesosInversion([], cfg), []);
});
```

- [ ] **Step 2:** `node --test tests/calc.test.js` → falla: `pesosInversion is not a function`.
- [ ] **Step 3:** Implementar `pesosInversion`. Trabajar en centésimas enteras para que la suma sea exacta.
- [ ] **Step 4:** `node --test tests/*.test.js` → todo pasa.
- [ ] **Step 5: `terminal.mjs`.** Monta `months`, `ops` y `precios` como `backup.mjs` y carga `calc.js` con `createRequire`. Sin `TERMINAL_DATABASE_URL`: «Terminal sin configurar: no se envía» y salida 0. Llama a `execFileSync('psql', [url, '-qX', '-v', 'ON_ERROR_STOP=1', '-v', 'f=' + json], { input: "select fondos.recibir_cartera_real(:'f'::jsonb);", stdio: ['pipe', 'ignore', 'inherit'] })`. Si falla, salida 1 **sin imprimir el error de Node**, que lleva la dirección con la clave. Al acabar: `Enviados N fondos.` Con `--ensayo fichero.json` (formato de `backups/ultima.json`) escribe solo cuántos fondos y la suma, sin red; por eso `lib.mjs`, que sale si faltan sus secretos, se importa después de mirar ese argumento.
- [ ] **Step 6:** `node scripts/terminal.mjs --ensayo backups/ultima.json` → el número de fondos de inversión y `suma 100`.
- [ ] **Step 7: `precios.yml`:** último paso, `if: ${{ !cancelled() }}`, `node scripts/terminal.mjs` con los dos secretos de Supabase y `TERMINAL_DATABASE_URL`.
- [ ] **Step 8: Commit y push** en la rama de Finanzas. Con el secreto puesto, lanzar `precios.yml` sobre esa rama. Esperado: «Enviados N fondos.» y, en la terminal, `recibida` de hoy y suma 100.
- [ ] **Step 9:** Si la conexión falla con `Tenant or user not found` o por contraseña, parar y avisar al propietario: es la suposición del diseño que aún no está probada.

### Task 3: Mi cartera real en la terminal

**Files:**
- Modify: `T/web/src/datos/consultas.ts`, `T/web/src/calculo/cartera.ts`, `T/web/src/pantallas/{Cartera,Simular,Inicio}.tsx`, `T/web/src/componentes/{FondosCartera,Informe}.tsx`
- Test: `T/web/src/calculo/cartera.test.ts`

**Interfaces:**
- Consumes: `cartera.recibida` (Task 1).
- Produces: `Cartera.recibida: string | null`; `CarteraEditable = Omit<Cartera, 'id' | 'recibida'>`; `estadoRecibida(recibida: string, ahora: Date): { texto: string; vieja: boolean }` en `calculo/cartera.ts`.

- [ ] **Step 1: Test que falla**

```ts
it('cuándo llegó la cartera real', () => {
  const r = '2026-12-18T08:25:00Z'
  expect(estadoRecibida(r, new Date('2026-12-21T08:00:00Z'))).toEqual({ texto: 'recibida el 18/12/2026', vieja: false })
  expect(estadoRecibida(r, new Date('2026-12-23T09:00:00Z')).vieja).toBe(true) // más de 5 días
})
```

- [ ] **Step 2:** `npm test -- cartera` en `web/` → falla: `estadoRecibida` no existe. Implementarla y repetir → pasa.
- [ ] **Step 3: Consultas.** `recibida` en los `select` de `carteras()` y `cartera()`; `carteras()` ordena primero por `recibida` (`nullsFirst: false`) y luego por nombre: la real queda la primera en el menú, Inicio y el atajo `2`. `crearCartera` inserta siempre `recibida: null`, porque «Duplicar» le pasa la cartera entera.
- [ ] **Step 4: `Cartera.tsx`** cuando `recibida` no es nula:
  - Subtítulo: `Llega de Finanzas · pesos de hoy · {texto} · N fondos`; el texto en `text-aviso` si es vieja.
  - Sin «Editar», «Archivar» ni línea de rebalanceo. «Duplicar» pasa a botón visible, «Duplicar como modelo». Se conservan Plan, Referencia, «Simular cambios» e «Informe».
  - `pesoHoy` vacío y sin la leyenda «objetivo / hoy» del Resumen. El gráfico se titula «Con los pesos de hoy, hacia atrás».
- [ ] **Step 5:** `TablaFondos` recibe `real?: boolean`: quita la columna «Hoy» y enseña el peso con un decimal. `Informe` dice «Cartera real» en lugar de «Cartera modelo», también en el pie. Inicio enseña «real» donde va el rebalanceo.
- [ ] **Step 6: `Simular.tsx`:** en la real no salen el motivo ni «Aplicar a la cartera», y el texto de arriba acaba en «Es tu cartera real: aquí solo se simula.»
- [ ] **Step 7:** Subagente `verificador` → pytest, tests, typecheck y build en verde.
- [ ] **Step 8: Commit** «Mi cartera real: se ve y se revisa como las demás, sin editarla».

### Task 4: Menú en la terminal

**Files:**
- Create: `T/web/src/datos/finanzas.ts`, `T/web/src/datos/finanzas.test.ts`, `T/web/src/componentes/CambiarApp.tsx`
- Modify: `T/web/src/App.tsx`, `T/web/src/pantallas/{Ajustes,Cartera}.tsx`

**Interfaces:**
- Produces: `urlFinanzas(v: unknown): string | null`; `guardarFinanzas(texto: string): Promise<void>`; `<CambiarApp finanzas={string} />`; prop `finanzas: string | null` en `Ajustes` y `Cartera`.

- [ ] **Step 1: Test que falla**

```ts
it('solo direcciones https', () => {
  expect(urlFinanzas(' https://ejemplo.app ')).toBe('https://ejemplo.app/')
  for (const v of ['http://ejemplo.app', 'javascript:alert(1)', 'ejemplo.app', '', undefined, 3]) expect(urlFinanzas(v)).toBeNull()
})
```

- [ ] **Step 2:** `npm test -- finanzas` → falla. Implementar con `new URL` y repetir → pasa.
- [ ] **Step 3:** `guardarFinanzas` usa `supabase.auth.updateUser({ data: { finanzas_url } })`: vacío guarda `null`; si no vale, lanza `Error('Escribe la dirección completa, con https://')` y no guarda. `App` la lee con `urlFinanzas(sesion.user.user_metadata.finanzas_url)`; al guardarla, `onAuthStateChange` ya refresca la sesión.
- [ ] **Step 4: `CambiarApp`:** `<nav aria-label="Aplicaciones">` con el enlace «Finanzas» y «Fondos» marcado con `aria-current="page"`. Sustituye al nombre de la cabecera si hay dirección; si no, queda el de hoy. Pastilla `bg-borde/50`, la activa en `bg-panel` con peso 600, 36 px de alto, como en la maqueta.
- [ ] **Step 5:** En Ajustes › Cuenta, campo «Dirección de Finanzas» con botón Guardar y el error debajo. En la cartera real, junto al gráfico, enlace «Rentabilidad real en Finanzas ›» si hay dirección.
- [ ] **Step 6:** Mirar la cabecera con Playwright a 1280 y 390 px, en los dos temas, con sesión y respuestas de Supabase simuladas: una sola fila en escritorio y, en el móvil, sin desbordar.
- [ ] **Step 7:** `verificador` en verde. **Commit** «Menú común con Finanzas».

### Task 5: Menú en Finanzas

**Files:**
- Modify: `F/web/index.html` (`id="brand"` en `.brand`), `F/web/app.js`, `F/web/app.css`, `F/web/movil.js`, `F/web/sw.js`
- Test: `F/tests/vistas.test.js`

**Interfaces:**
- Produces: `marcaHtml()` en `app.js`: la marca de siempre o, con `VER_TERMINAL`, el selector.

- [ ] **Step 1: Test que falla.** `cargar` acepta `opts.terminal`, que hace que `localStorage` devuelva `'1'` en `fin.terminal`; se exporta `marcaHtml` en `__x`. Comprueba:
  - Sin la casilla: contiene «Finanzas» y no `workers.dev`.
  - Con ella: `<nav` con «Finanzas» en `aria-current="page"` y «Fondos» hacia `https://terminal-fondos.alava-xabier.workers.dev/`, sin `target`.
  - En el móvil, `mOpciones` enseña «Ir a Fondos» solo con la casilla.
- [ ] **Step 2:** `node --test tests/vistas.test.js` → falla.
- [ ] **Step 3:** Implementar. `renderTabs` pinta `#brand`; la dirección sale de `TERMINAL` hasta el `#`. Estilo `.apps` con los tokens de Finanzas y las medidas de Task 4. En Ajustes, la casilla explica también el menú: «Arriba, el paso a la terminal; en la tabla de posiciones, cada fondo lleva a su ficha».
- [ ] **Step 4:** Subir `VERSION` en `sw.js`. `node --test tests/*.test.js` → todo pasa.
- [ ] **Step 5:** Playwright sobre `?demo` a 960, 1280 y 390 px, con y sin casilla: la navegación no se parte y, en el móvil, el enlace responde pese a la lista blanca `MACTS`.
- [ ] **Step 6: Commit** «Menú común con la terminal de fondos».

### Task 6: Notas y publicación

**Files:**
- Modify: `T/CLAUDE.md`, `F/CLAUDE.md`

- [ ] **Step 1:** `T/CLAUDE.md`: qué es `cartera.recibida`, que solo la escribe `recibir_cartera_real` con `finanzas_envio`, y que la dirección de Finanzas está en `user_metadata`. `F/CLAUDE.md`: `scripts/terminal.mjs`, su secreto y que solo envía ISIN y pesos.
- [ ] **Step 2:** Pull request en cada repositorio. El propietario mira las vistas previas.
- [ ] **Step 3:** Con su visto bueno se fusiona primero la terminal y después Finanzas. Él escribe la dirección en Ajustes de la terminal y activa la casilla en Finanzas.
- [ ] **Step 4:** Al día siguiente laborable: `recibida` es de hoy sin lanzar nada a mano, los pesos cuadran con Finanzas (±0,1 puntos) y los fondos reales salen en Revisión.
