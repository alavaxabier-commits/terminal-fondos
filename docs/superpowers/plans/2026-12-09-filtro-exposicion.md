# Filtro de exposición en el screener · plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** un quinto grupo de filtros del screener, «Exposición», que filtra los fondos por lo que llevan según su X-Ray (en % del fondo entero), para tapar huecos de una cartera junto con el grupo «Cartera».

**Architecture:** la web baja de `composicion` solo los desgloses que hacen falta (selección de JSON de la Data API, con `fondo(duracion_efectiva)` embebido), los convierte una vez en `{isin: {dimensión: % del fondo}}` reutilizando `exposicion()` (las mismas cifras que el X-Ray de las carteras) y lo guarda en caché como el screener. `pasa()` recibe ese mapa y aplica las reglas mín/máx. Sin migración ni Python.

**Tech Stack:** React 19 + TypeScript, supabase-js, vitest.

**Spec:** Claude Doc «Terminal de fondos — Especificación», sección 7 (Screener), apartado «Filtro de exposición» (https://claude.ai/artifact/9nLM8XCXhzFF86W6nL7SNF).

## Global Constraints

- Todo en español: textos, nombres, comentarios.
- Cada dimensión en % del fondo entero: regiones, sectores, capitalización y estilo × % neto en acciones; calidad × % en bonos; tipo de bono (Gubernamental, Corporativo) × % en bonos + liquidez, como `exposicion()` hace con `sectoresRf` (así coincide con el X-Ray de la cartera). Duración en años, sin multiplicar.
- Un fondo sin el desglose de esa dimensión no pasa una regla de esa dimensión.
- La carga normal del screener no crece: la exposición se baja solo al abrir el grupo o si hay alguna regla puesta.
- Lógica nueva en `web/src/calculo/` con test; la pantalla solo pinta.
- Trabajo en la rama `claude/magical-cray-vheiv7`. Antes de cada commit: `npm test`, `npm run typecheck` (en `web/`).

## Review Focus

- Perfil guardado o pestaña recuperada con reglas de exposición y la exposición aún sin bajar: la tabla debe decir que está cargando, no «0 fondos» (Task 3, paso de carga).
- Fondo de renta fija pura con una regla de región: no pasa (no tiene desglose de regiones), en lugar de pasar con 0 % (Task 1, test `sin desglose`).
- Fondo de acciones (0 % en bonos) con regla de duración: no pasa (Task 1, test de `acciones`).
- Regla añadida sin mínimo ni máximo: no filtra ni sale como etiqueta (Task 2, test `sin límites no filtra`).
- Fallo de red al bajar la exposición: se ve el error y se puede volver a intentar abriendo el grupo (la promesa se olvida al fallar, como `screener()`) (Task 3).

---

### Task 1: exposición de un fondo en % del fondo

**Files:**
- Modify: `web/src/calculo/exposicion.ts` (al final del fichero)
- Test: `web/src/calculo/exposicion.test.ts`

**Interfaces:**
- Produces:
  - `export type ExpoFondo = Record<string, number>` — dimensión → % del fondo (Duración: años).
  - `export const DIMENSIONES: { grupo: string; claves: string[] }[]` — en este orden y con estos nombres exactos:
    - `'Tipo de activo'`: `'Renta variable'`, `'Renta fija'`, `'Liquidez'`
    - `'Regiones'`: `'América'`, `'Europa, África y Oriente Medio'`, `'Asia y Oceanía'`, los 13 valores de `REGIONES`, `'Desarrollados'`, `'Emergentes'`
    - `'Sectores'`: `'Cíclico'`, `'Sensible'`, `'Defensivo'`, los 11 valores de `SECTORES`
    - `'Tamaño y estilo'`: los 5 valores de `CAPITALIZACION`, `'Pequeña y micro'`, `'Valor'`, `'Mixto'`, `'Crecimiento'`
    - `'Renta fija'`: `'Gubernamental'`, `'Corporativo'`, `'Grado de inversión'`, `'High yield'`, `'Duración'`
  - `export function exposicionFondo(c: Composicion, duracion: number | null): ExpoFondo`

- [ ] **Step 1: Write the failing tests** (en `exposicion.test.ts`, con los fixtures `acciones` y `mixto` que ya hay)

```ts
describe('exposición de un fondo (filtro del screener)', () => {
  it('en % del fondo: lo de acciones × % en acciones, la calidad × % en bonos', () => {
    const x = exposicionFondo(mixto, 6)
    expect(x['Renta variable']).toBeCloseTo(50)
    expect(x['Renta fija']).toBeCloseTo(50)
    expect(x['Liquidez']).toBe(0)
    expect(x['Japón']).toBeCloseTo(25)
    expect(x['Asia y Oceanía']).toBeCloseTo(25)
    expect(x['Estados Unidos']).toBe(0)
    expect(x['Desarrollados']).toBeCloseTo(25)
    expect(x['Emergentes']).toBe(0)
    expect(x['Servicios financieros']).toBeCloseTo(25)
    expect(x['Cíclico']).toBeCloseTo(25)
    expect(x['Mediana']).toBeCloseTo(25)
    expect(x['Pequeña y micro']).toBe(0)
    expect(x['Valor']).toBeCloseTo(25)
    expect(x['Crecimiento']).toBe(0)
    expect(x['Grado de inversión']).toBeCloseTo(50)
    expect(x['High yield']).toBe(0)
    expect(x['Duración']).toBe(6)
  })
  it('sin desglose, la dimensión no está (y la duración solo con bonos)', () => {
    const x = exposicionFondo(acciones, 5)
    expect(x['Estados Unidos']).toBeCloseTo(100)
    expect(x['Tecnología']).toBeCloseTo(100)
    expect(x['Crecimiento']).toBeCloseTo(100)
    expect(x['Gigante']).toBeCloseTo(50)
    expect(x['Renta fija']).toBe(0)
    expect(x['Grado de inversión']).toBeUndefined()
    expect(x['Gubernamental']).toBeUndefined()
    expect(x['Duración']).toBeUndefined()
    expect(exposicionFondo({}, null)).toEqual({})
  })
  it('todas las claves que calcula están en DIMENSIONES', () => {
    const todas = new Set(DIMENSIONES.flatMap((g) => g.claves))
    expect(Object.keys(exposicionFondo(mixto, 6)).filter((k) => !todas.has(k))).toEqual([])
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd web && npx vitest run src/calculo/exposicion.test.ts`
Expected: FAIL, `exposicionFondo` y `DIMENSIONES` no se exportan.

- [ ] **Step 3: Implement `exposicionFondo` and `DIMENSIONES` in `exposicion.ts`**

Sobre `exposicion([{ peso: 1, nombre: '', c, duracion }])`: sin `c.activos?.neto` devuelve `{}`. `acc`, `bon`, `liq` = `de(x.activos, 'Acciones' | 'Bonos' | 'Liquidez')`. Cada grupo de claves se pone solo si `c` trae su desglose (`c.regiones`, `c.sectores_rv`, `c.capitalizacion`, `c.estilo_rv`, `c.sectores_rf`, `c.calidad_rf`); dentro del grupo, la clave que `mezclar` no devuelve vale 0. Estilo: Valor = casillas 1, 4, 7; Mixto = 2, 5, 8; Crecimiento = 3, 6, 9 (de `x.estiloRv`). Grado de inversión = AAA + AA + A + BBB; High yield = BB + B + Inferior a B. Duración = `duracion` si no es null y `bon > 0`.

- [ ] **Step 4: Run to verify it passes**

Run: `cd web && npx vitest run src/calculo/exposicion.test.ts`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add web/src/calculo/exposicion.ts web/src/calculo/exposicion.test.ts
git commit -m "Exposición de cada fondo en % del fondo, para el filtro del screener"
```

### Task 2: reglas de exposición en los filtros

**Files:**
- Modify: `web/src/calculo/screener.ts` (`Filtros`, `pasa`, nueva `textoExpo`)
- Test: `web/src/calculo/screener.test.ts`

**Interfaces:**
- Consumes: `ExpoFondo` de Task 1 (`import type`; `exposicion.ts` ya importa de `screener.ts`, así que solo tipo).
- Produces:
  - `export type RangoExpo = { min?: number; max?: number }`
  - `Filtros.exposicion?: Record<string, RangoExpo | undefined>` (clave = nombre de la dimensión)
  - `pasa(f, x, hoy, excluir, expo?: Record<string, ExpoFondo>)` — quinto parámetro opcional; los dos llamadores actuales no cambian.
  - `export const conLimite = (r: RangoExpo | undefined): r is RangoExpo` — tiene `min` o `max`.
  - `export function textoExpo(dim: string, r: RangoExpo): string`

- [ ] **Step 1: Write the failing tests**

```ts
describe('filtros de exposición', () => {
  const f = fila({ isin: 'A' })
  const expo = { A: { 'Renta variable': 80, Emergentes: 12, 'Duración': 4 } }
  const pasaE = (exposicion: Filtros['exposicion'], e: Record<string, Record<string, number>> | undefined = expo) =>
    pasa(f, { exposicion }, '2026-11-13', new Set(), e)
  it('mínimo y máximo; sin el desglose o sin la exposición cargada no pasa; sin límites no filtra', () => {
    expect(pasaE({ 'Renta variable': { min: 60, max: 90 } })).toBe(true)
    expect(pasaE({ Emergentes: { min: 15 } })).toBe(false)
    expect(pasaE({ 'Duración': { max: 3 } })).toBe(false)
    expect(pasaE({ 'Japón': { max: 50 } })).toBe(false)
    expect(pasaE({ 'Renta variable': { min: 60 } }, undefined)).toBe(false)
    expect(pasaE({ 'Japón': {} })).toBe(true)
    expect(pasaE(undefined, undefined)).toBe(true)
  })
  it('etiqueta en % del fondo, la duración en años', () => {
    expect(textoExpo('Emergentes', { min: 10 })).toBe('Emergentes ≥ 10 % del fondo')
    expect(textoExpo('Renta variable', { min: 60, max: 80 })).toBe('Renta variable 60–80 % del fondo')
    expect(textoExpo('Duración', { max: 3.5 })).toBe('Duración ≤ 3,5 años')
  })
})
```

- [ ] **Step 2: Run to verify it fails**

Run: `cd web && npx vitest run src/calculo/screener.test.ts`
Expected: FAIL, `textoExpo` no existe.

- [ ] **Step 3: Implement in `screener.ts`**

En `pasa`, después del bucle de `rangos`: para cada regla con `conLimite`, `v = expo?.[f.isin]?.[dim]`; `v == null` → false; fuera de `[min, max]` → false. `textoExpo`: cifras con `cifra(v, Number.isInteger(v) ? 0 : 1)` de `./formato`; forma igual que `textoRango` (`a–b`, `≥ a`, `≤ b`); sufijo `% del fondo`, o `años` para `'Duración'`.

- [ ] **Step 4: Run to verify it passes**

Run: `cd web && npm test && npm run typecheck`
Expected: PASS, sin errores de tipos.

- [ ] **Step 5: Commit**

```bash
git add web/src/calculo/screener.ts web/src/calculo/screener.test.ts
git commit -m "Screener: reglas de exposición (mínimo y máximo en % del fondo)"
```

### Task 3: bajar la exposición y el grupo «Exposición» en el screener

**Files:**
- Modify: `web/src/datos/consultas.ts` (junto a `screener()`)
- Modify: `web/src/pantallas/Screener.tsx`

**Interfaces:**
- Consumes: `exposicionFondo`, `ExpoFondo`, `DIMENSIONES` (Task 1); `RangoExpo`, `conLimite`, `textoExpo`, `pasa` con quinto parámetro (Task 2).
- Produces: `export const exposiciones: () => Promise<Record<string, ExpoFondo>>` en `consultas.ts`.

- [ ] **Step 1: Check the query cost before writing it**

Con Supabase (`execute_sql`, proyecto `ugobxrjfxzyrcbuxgefz`), una página como la que pedirá la web:

```sql
explain analyze
select c.isin, c.datos->'activos', c.datos->'regiones', c.datos->'sectores_rv', c.datos->'capitalizacion',
       c.datos->'estilo_rv', c.datos->'sectores_rf', c.datos->'calidad_rf', f.duracion_efectiva
from fondos.composicion c join fondos.fondo f using (isin)
where c.isin > '' order by c.isin limit 1000;
```

Expected: muy por debajo de 8 s (el límite de la Data API). Si se acerca, páginas de 500.

- [ ] **Step 2: Implement `exposiciones()` in `consultas.ts`**

Como `screener()`: `let expo` memoizado, `enCache('exposicion', versionDatos, leerExposiciones)`, y si falla se olvida la promesa. `leerExposiciones` pagina por ISIN (`.gt('isin', ultimo).order('isin').limit(1000)`) con este `select`:

```
isin,activos:datos->activos,regiones:datos->regiones,sectores_rv:datos->sectores_rv,capitalizacion:datos->capitalizacion,estilo_rv:datos->estilo_rv,sectores_rf:datos->sectores_rf,calidad_rf:datos->calidad_rf,fondo(duracion_efectiva)
```

Cada fila → `out[isin] = exposicionFondo({ activos, regiones, … } (los null como undefined), fondo?.duracion_efectiva ?? null)`. Se guarda en caché el mapa ya calculado, no las filas.

- [ ] **Step 3: Wire it into `Screener.tsx`**

- `Panel` gana `'exposicion'`; estado `expo: Record<string, ExpoFondo> | null`.
- `reglasExpo` = entradas de `filtros.exposicion` que no son undefined (filas del panel); `reglasPuestas` = las que pasan `conLimite` (etiquetas y resumen).
- Carga: un efecto que, si no hay `expo` y (`panel === 'exposicion'` o hay `reglasPuestas`), llama a `q.exposiciones().then(setExpo).catch(falla)`.
- `puntuados`: pasa `expo ?? undefined` a `pasa` (y `expo` a las dependencias). Si hay `reglasPuestas` y aún no hay `expo`, la línea de la franja dice «Cargando la exposición de los fondos…» en lugar de las cifras (mismo `<p className="text-suave">` que «Cargando el universo…»).
- `ponExpo(dim: string, r: RangoExpo | undefined)` = `filtrar({ exposicion: { ...filtros.exposicion, [dim]: r } })`.
- Etiquetas (`activos`): una por regla puesta, `textoExpo`, ✕ = `ponExpo(dim, undefined)`.
- `desplegables`: tras `metricas`, `{ k: 'exposicion', t: 'Exposición', v: reglasPuestas.map(([d, r]) => textoExpo(d, r)).join(' · ') || 'sin límites', puesto: reglasPuestas.length > 0 }`. Con nueve grupos, la rejilla pasa a `lg:grid-cols-3` y el desplegable abre hacia la izquierda en la tercera columna: `${i % 2 ? 'right-0' : 'left-0'} ${i % 3 === 2 ? 'lg:left-auto lg:right-0' : 'lg:right-auto lg:left-0'}`.
- `contenido.exposicion`: la misma rejilla que `metricas` (`grid-cols-[1fr_auto_auto_auto]`, cabeceras Desde y Hasta): por regla, nombre (con «(años)» en Duración), `CampoNumero` desde y hasta (`etiqueta` `${dim}: desde` / `hasta`) y un botón ✕ con `aria-label={`Quitar ${dim}`}`. Debajo, un `<select aria-label="Añadir dimensión">` con `<optgroup>` por grupo de `DIMENSIONES` (las ya puestas, `disabled`); al elegir, `ponExpo(dim, {})` y vuelve a «Añadir…». Sin `expo`: «Cargando la exposición de los fondos…». Pie, en `text-[12px] text-suave`: «En % del fondo entero (la duración, en años). Regiones, sectores, tamaño y estilo salen de la parte en acciones; tipo de bono y calidad, de la parte en bonos. Los fondos sin ese desglose no pasan.»

- [ ] **Step 4: Verify**

Run: `cd web && npm test && npm run typecheck && npm run build`
Expected: todo en verde.

Luego, con `npm run dev` y Playwright (la entrada pide sesión: si no se puede entrar, se dice y se comprueba solo que la pantalla de entrada carga sin errores en consola).

- [ ] **Step 5: Commit and push**

```bash
git add web/src/datos/consultas.ts web/src/pantallas/Screener.tsx
git commit -m "Screener: grupo de filtros «Exposición» con el X-Ray de cada fondo"
git push -u origin claude/magical-cray-vheiv7
```

La web se publica desde `main`: preguntar a Xabier antes de llevarlo a `main`. `CLAUDE.md` no cambia (no describe pantallas y no hay tablas ni vistas nuevas).
