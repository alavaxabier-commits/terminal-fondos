# Estilo «Nítido» Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Toda la web con el estilo Nítido (claro) y los colores de Noche (oscuro), sin cambiar la distribución de ninguna pantalla, y vista previa de cada PR en Cloudflare.

**Architecture:** El estilo sale de los tokens y utilidades de `web/src/estilos.css` y de las fuentes de `web/index.html`; se cambian ahí, se añade un token `--color-regla` y se repasan los pocos sitios con estilo a mano. Un test lee `estilos.css` y comprueba el contraste de los tokens de texto en los dos temas. `web.yml` sube una versión de vista previa en cada PR.

**Tech Stack:** Tailwind v4 (`@theme static`), React 19, Vitest, GitHub Actions, Wrangler 4.

**Spec:** `docs/superpowers/specs/2026-12-09-estilo-nitido-design.md`

## Global Constraints

- Ninguna pantalla cambia de distribución ni de contenido: solo clases de estilo, tokens y fuentes.
- Fuentes: IBM Plex Sans (texto), IBM Plex Sans Condensed (`--font-estrecha`), IBM Plex Mono (`--font-mono` y utilidad `cifra`); tablas en sans con números tabulares.
- Radios a 0 (`--radius-xs/sm/md/lg: 0`); `rounded-full` se queda.
- Claro: fondo y panel `#ffffff`, borde `#e3e3e3`, regla `#000000`, texto `#000000`, suave `#4d4d4d`, acento `#0f3fd8`, sobre-acento `#ffffff`, sube `#0f3fd8`, baja `#c2410c`.
- Oscuro: fondo `#111418`, panel `#191d23`, borde `#2a3039`, regla `#5b6370`, texto `#e7e9ec`, suave `#a3aab5`, acento `#8ab4ff`, sobre-acento `#0b1220`, sube `#6fa0f5`, baja `#e08a52`.
- «Lo tuyo»: `--color-once` = acento, `--color-sobre-once` = sobre-acento; `--color-tuyo` = `#eef2fd` (claro) / `#1f2633` (oscuro).
- Series `serie1…5`: sin cambios.
- Texto (texto, suave, acento, sube, baja, aviso) ≥ 4,5:1 sobre fondo y panel en los dos temas.
- Cambios de color de controles: 80 ms lineales; `mueve`, `aparece`, `velo` y `.cajon` sin cambios.

## Review Focus

- Tablas anchas (screener, mapa de métricas) con Plex Sans Condensed en lugar de Barlow Condensed: no deben cortarse ni pasar a dos líneas → captura del screener en la Task 3.
- Aviso (ámbar) y baja (naranja) distinguibles entre sí → el test de la Task 1 exige ΔE (OKLab ×100) ≥ 15 entre `aviso` y `baja` en los dos temas.
- Reglas de 2 px que hoy usan `border-texto`: en oscuro no deben ser blanco brillante → Task 2 las pasa a `border-regla`.
- Cabecera pegada (`--alto-cabecera`): al pasar de negra a clara debe seguir separándose del contenido → regla de 2 px abajo, captura en la Task 3.
- Selección de texto (`::selection` usa `once`): legible en los dos temas → cubierto por el contraste sobre-acento/acento del test.

---

### Task 1: Tokens, fuentes y utilidades

**Files:**
- Modify: `web/src/estilos.css` (bloque `@theme static`, `:root[data-tema="oscuro"]`, utilidades `cifra`, `rotulo`, `boton`, `boton-pri`, regla `h1`, transiciones de `@layer base`, comentario de cabecera)
- Modify: `web/index.html` (enlace de Google Fonts: `IBM+Plex+Sans:ital,wght@0,400;0,500;0,600;0,700;1,400`, `IBM+Plex+Sans+Condensed:wght@500;600;700`, `IBM+Plex+Mono:wght@400;500;600`; `theme-color` claro `#ffffff`, oscuro `#111418`)
- Test: `web/src/estilos.test.ts`

**Interfaces:**
- Produces: tokens `--color-regla` (nuevo) y los de Global Constraints; utilidad `cifra` en `var(--font-mono)` peso 600; `h1` en `--font-sans` 700, sin mayúsculas, `letter-spacing: -0.015em`; `rotulo` en `--font-estrecha` 600, 11px, `letter-spacing: 0.07em`.

- [ ] **Step 1: Write the failing test** `web/src/estilos.test.ts`: lee `estilos.css` con `fs`, extrae los valores `--color-*` del bloque `@theme` (claro) y de `:root[data-tema="oscuro"]` (oscuro, heredando los que no redefine), y comprueba:

```ts
test('contraste del texto ≥ 4,5:1 en los dos temas', () => {
  for (const tema of [claro, oscuro])
    for (const t of ['texto', 'suave', 'acento', 'sube', 'baja', 'aviso'])
      for (const f of ['fondo', 'panel']) expect(contraste(tema[t], tema[f])).toBeGreaterThanOrEqual(4.5)
})
test('sobre-acento legible sobre el acento', () => { for (const tema of [claro, oscuro]) expect(contraste(tema['sobre-acento'], tema.acento)).toBeGreaterThanOrEqual(4.5) })
test('aviso y baja se distinguen', () => { for (const tema of [claro, oscuro]) expect(deltaE(tema.aviso, tema.baja)).toBeGreaterThanOrEqual(15) })
test('estilo Nítido: radios a 0 y regla definida', () => { expect(claro.regla).toBe('#000000'); expect(oscuro.regla).toBe('#5b6370'); expect(css).toMatch(/--radius-sm:\s*0/) })
```

`contraste` = WCAG 2 (luminancia relativa); `deltaE` = distancia euclídea en OKLab × 100. Funciones locales del test.

- [ ] **Step 2: Run to verify it fails** — `cd web && npx vitest run src/estilos.test.ts` → FAIL (regla no existe, radios ≠ 0).
- [ ] **Step 3: Implement** los valores de Global Constraints en `estilos.css` e `index.html`. Aviso: elegir un ámbar que pase el test (punto de partida claro `#8a5a00`, oscuro `#d9b55a`). `tinte-alta`/`tinte-baja`: claro `#e3e9fb`/`#fbe3d6`, oscuro `#22324f`/`#43301f`. `cabecera` = fondo y `sobre-cabecera` = texto en los dos temas. Transición de controles `80ms linear`. Reescribir el comentario de cabecera del fichero (Nítido + Noche).
- [ ] **Step 4: Run** `npx vitest run src/estilos.test.ts` → PASS; `node /tmp/claude-0/bundled-skills/*/*/dataviz/scripts/validate_palette.js "<sube,baja,serie1…5>" --mode light` y `--mode dark` sin FAIL (anotar el resultado en el commit).
- [ ] **Step 5: Commit** `Web: estilo Nítido, tokens y fuentes (IBM Plex), tema oscuro con los colores de Noche`.

### Task 2: Sitios con estilo a mano

**Files:**
- Modify: `web/src/componentes/Tarjeta.tsx` (sin caja: `border-t-2 border-regla pt-3`, sin `bg-panel`/`p-4`; título con `rotulo` en lugar de `estrecha text-[17px] uppercase`)
- Modify: `web/src/App.tsx:132,171` (cabecera: `bg-cabecera text-sobre-cabecera border-b-2 border-regla`; subnavegación `border-borde`)
- Modify: los 9 ficheros con `border-texto` (Ficha, Screener, Inicio, Cartera, Mercado, Seguimiento, Caidas, MapaMetricas, MapaCartera): `border-texto` → `border-regla`
- Modify: `web/src/pantallas/Cartera.tsx:299` (`font-[Barlow]` → `font-sans`)
- Modify: usos de `bg-once`/`border-once`/`text-sobre-once`/`bg-tuyo` solo si dejan de leerse (los tokens ya cambian solos)

**Interfaces:**
- Consumes: `--color-regla`, `rotulo` (Task 1).

- [ ] **Step 1:** `grep -rn "border-texto\|font-\[Barlow\]" web/src` → lista de sitios.
- [ ] **Step 2:** Aplicar los cambios de arriba.
- [ ] **Step 3: Verify** `grep -rn "border-texto\|Barlow" web/src` → solo comentarios; `npm run typecheck && npm test && npm run build` → todo en verde.
- [ ] **Step 4: Commit** `Web: Nítido en tarjetas, cabecera y reglas`.

### Task 3: Comprobación visual

**Files:** ninguno del producto (capturas en el scratchpad).

- [ ] **Step 1:** `npm run build && npx vite preview --port 4173` y, con Playwright (deviceScaleFactor 1), capturas a 1440 px y a 390 px de `#/` sin sesión (Entrar) y, con una sesión falsa en `localStorage` (sin datos: estados vacíos y de error), de Inicio, Screener, Ficha, Cartera, Comparar y Ajustes, en `data-tema` claro y oscuro.
- [ ] **Step 2:** Mirar cada captura: nada cortado ni solapado, reglas visibles y no brillantes en oscuro, cabecera separada del contenido. Corregir y volver a capturar.
- [ ] **Step 3: Commit** de las correcciones, si las hay.

### Task 4: Vista previa en los PR y documentación

**Files:**
- Modify: `.github/workflows/web.yml` (añadir `pull_request` con `paths: ['web/**', '.github/workflows/web.yml']`; `permissions: pull-requests: write, contents: read`; paso «Vista previa» si `github.event_name == 'pull_request' && env.CF_TOKEN != ''`: `npx --yes wrangler@4 versions upload --preview-alias pr-${{ github.event.number }}`, extraer la URL `https://pr-N-…workers.dev` del log y publicarla con `gh api repos/${{ github.repository }}/issues/${{ github.event.number }}/comments -f body=…` solo si no hay ya un comentario con esa URL; «Anotar resultado» solo en `push`)
- Modify: `DESIGN.md` (reescrito para Nítido + Noche: frontmatter de colores y tipografía con los valores de Global Constraints, reglas de uso)
- Modify: `CLAUDE.md` (primer párrafo: «Estética Nítido…» en lugar de «La jornada»; la frase de `web.yml` en Piezas: «con push a `main` y en los PR (vista previa)»)

- [ ] **Step 1:** Editar los tres ficheros.
- [ ] **Step 2: Verify** `python3 -c "import yaml,sys; yaml.safe_load(open('.github/workflows/web.yml'))"` sin error; la publicación de producción sigue condicionada a `refs/heads/main`.
- [ ] **Step 3: Commit** `Web: vista previa de cada PR en Cloudflare; DESIGN.md y nota técnica con el estilo Nítido`.

### Task 5: PR

- [ ] **Step 1:** `git push -u origin claude/kind-maxwell-s3gvln`; crear el PR a `main` con `gh api repos/alavaxabier-commits/terminal-fondos/pulls` (título «Web: estilo Nítido (claro) y Noche (oscuro), con vista previa»; cuerpo: qué cambia, qué no, capturas, cómo entrar en la vista previa).
- [ ] **Step 2:** Esperar al job de `web.yml` del PR; comprobar que comenta la URL de la vista previa y que responde 200.
