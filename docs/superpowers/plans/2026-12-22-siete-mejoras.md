# Siete mejoras de análisis · plan de implementación

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** saber si la nota acierta (3), qué fondo mejoraría cada cartera (4), qué pesos equilibran su riesgo (5), de dónde sale su diferencia con la referencia (6), cuánto perdería en un mal escenario (7), qué fondos activos copian al índice (9) y cómo evolucionan la TIR y la duración (14).

**Architecture:** lo que necesita el universo entero (3 y 4) lo calcula Python en `metricas` y la web solo lo lee. Lo que depende de una cartera (5, 6 y 7) se calcula en la web, en ficheros puros de `web/src/calculo/`. La 9 y la 14 usan datos que ya se guardan.

**Tech Stack:** Python 3.12, Postgres (Supabase), React 19 + TypeScript, Vitest, pytest. Sin dependencias nuevas.

**Spec:** no hay documento aparte; mandan las «Decisiones» de este plan.

## Decisiones

| N.º | Decisión | Por qué |
|---|---|---|
| 3 | Cada mes se guarda una foto de las notas que no se reescribe ni se borra. | `nota_paquete` se borra a los 13 meses y `notas --semanas` la rehace: no prueba lo que se dijo entonces. |
| 3 | Se mide a 13, 26, 52 y 156 semanas, por quintil de nota: % que bate a su índice, exceso mediano y caída media. | Es el criterio con el que se eligió la nota nueva (`comparar_notas`). |
| 3 | Mientras no haya fotos con recorrido, se enseña aparte una reconstrucción del pasado, siempre rotulada. | Solo tiene fondos que siguen vivos y los pesos se eligieron con esos mismos años: sale mejor de lo real. |
| 4 | Sustituir un fondo por otro con el mismo peso, a elegir entre **mismo tipo de activo** (por defecto) o **misma categoría**. No propone añadir fondos. | Sin ese límite ganaría siempre cambiar bolsa por bonos. Añadir uno cambia el reparto, y eso lo decide Xabier en el simulador. |
| 4 | Casilla «Solo los que vende MyInvestor», marcada al principio según el ajuste `solo_myinvestor`. | Se puede ver también qué hay fuera, sin mezclarlo con lo que se puede comprar. |
| 4 | Ni la rentabilidad, ni la volatilidad ni la caída máxima de la cartera pueden empeorar, a 3 años y a 5 si hay datos. | Una mejora no puede venir de arriesgar más, ni de tener menos bolsa y ganar menos (visto con datos reales: 62 de 138). |
| 4 | El candidato debe tener una correlación menor que `redundante_correlacion` (0,95) con cada uno de los **otros** fondos. | Evita acabar con dos fondos casi iguales. |
| 4 | El Sharpe de la cartera sube al menos 0,02 en los dos plazos; se ordena por la **menor** de las dos mejoras. Si nadie llega: «Nada mejora claramente este hueco». | Un solo plazo premia lo que acaba de subir, y menos de 0,02 es ruido. |
| 4 | Se cambia un fondo cada vez. El mismo candidato puede salir en dos huecos como alternativa; al probarlo en uno, desaparece del otro. | Al cambiar uno, la mejor opción para el otro puede ser distinta. |
| 5 | Dos repartos, mínima volatilidad y riesgo igualado, con tope por fondo. No usan la rentabilidad pasada. | Optimizar la rentabilidad elige lo que ya subió. |
| 5 | Por defecto se mantiene el peso de cada tipo de activo. | Si no, la mínima volatilidad lo pone casi todo en renta fija. |
| 6 | Diferencia = reparto + fondos elegidos + rebalanceo. | Suma exacta con series que la web ya tiene. Con la referencia combinada de sus fondos, el reparto es 0. |
| 7 | Tres golpes por separado, editables: bolsa −20 %, tipos +1 punto, dólar −10 %. No se suman. | El MSCI World en euros ya lleva dentro parte del dólar. |
| 9 | Activo, R² a 3 años ≥ 95 con su índice, TER ≥ 1 % y sin batirlo. Umbrales en Ajustes. | Hoy lo cumplen 40 fondos del universo. |
| 14 | Con 2 datos, una frase; desde 3, gráfico. | Hoy unos 420 fondos tienen 2 datos con cifras y ninguno 3: el gráfico irá apareciendo. No sale en los de bolsa. |

## Global Constraints

- RLS en toda tabla nueva: `select` solo para el propietario, nada para `anon`; escribe solo Python. Avisos de seguridad de Supabase tras cada migración.
- La migración se aplica **antes** de subir a `main` el código que la usa. Cada migración real necesita el visto bueno de Xabier.
- El repositorio y los registros de Actions son públicos: ni nombres, ni ISIN, ni carteras en registros, pruebas o documentos.
- Toda fórmula de Python va en `nucleo/metricas.py` con su test. No cambia ninguna fórmula compartida con `metricas.ts` (`caso_metricas.json` queda igual).
- Un fondo sin el dato necesario se nombra como «sin dato»; nunca cuenta como 0 en silencio.
- Textos en español y estilo de `DESIGN.md`. Colores por token y cifras tabulares. Cada pantalla se mira a 390 y 1280 px, en claro y oscuro.
- Al acabar cada tarea: subagente `verificador`, commit y push.

## Review Focus

- Cartera de un solo fondo o con menos de un año común: mensaje, sin error (tareas 4, 5 y 6).
- Fondo que desaparece después de una foto: cuenta en `sin_dato`, no se omite (tarea 8).
- Tope imposible (2 fondos con tope del 40 %): se sube al mínimo posible y se dice (tarea 6).
- Cartera cambiada después del último cálculo nocturno: aviso de que las propuestas son de la composición anterior (tarea 7).
- Bonos sin duración o en divisa desconocida: se dice qué parte de la cartera queda fuera (tarea 5).

## Orden y entregas

1. **Tareas 1 a 3:** empezar a guardar fotos, señal «Copia al índice» y evolución de la TIR.
2. **Tareas 4 a 6:** origen de la diferencia, escenarios y propuesta de pesos. Solo web, sin cambios de base.
3. **Tarea 7:** fondos que mejorarían la cartera.
4. **Tarea 8:** fiabilidad de la nota.

Cada entrega se puede publicar y usar sin las siguientes.

---

### Task 1: Guardar una foto mensual de las notas (n.º 3, primera parte)

**Files:** Create `db/migraciones/0064_nota_foto.sql`; modify `fondos/db.py`, `fondos/__main__.py` (`orden_metricas`), `tests/test_db.py`.

**Produces:** tabla `fondos.nota_foto (fecha date primary key, fondos integer[], notas real[], percentiles real[])`; `Repo.guardar_foto(lunes: dt.date, notas: list[tuple]) -> bool`.

- [ ] Migración: la tabla (sin `solo_3a`), RLS y permisos como `nota_paquete` en la 0057, y la primera foto copiada de la semana más reciente de `nota_paquete`.
- [ ] Test que falla: con `_filas` simulado, si ya hay foto en el mes de `lunes`, `guardar_foto` devuelve `False` y no ejecuta ningún `insert`; si no la hay, inserta y devuelve `True`.
- [ ] `guardar_foto`: una por mes natural, `on conflict do nothing`; nunca `update` ni `delete`.
- [ ] Llamarla en `orden_metricas` tras `guardar_notas`. `orden_notas` no la llama.
- [ ] `python -m pytest -q`, aplicar la migración con el visto bueno, comprobar que hay una foto y revisar avisos. Commit.

Ocupa unos 50 KB al mes.

### Task 2: Señal «Copia al índice» (n.º 9)

**Files:** Create `db/migraciones/0065_ajuste_copia_indice.sql`; modify `web/src/calculo/senales.ts`, `senales.test.ts`, `web/src/datos/consultas.ts`, `web/src/datos/revision.ts`.

**Produces:**
- `ajuste`: `indice_r2 = 95`, `indice_ter = 1`, con su descripción.
- `Umbrales` con `indice_r2?: number; indice_ter?: number`; tipo de señal `'Copia al índice'`.
- `senalCopia(f: { ter: number | null; gestion?: string | null; distribucion?: boolean | null }, x: { r2: number | null; exceso: number | null; conIndice: boolean }, u: Umbrales): Senal[]`.
- `q.frenteAlIndice(isins: string[]): Promise<Map<string, { r2: number | null; exceso: number | null }>>`: `metrica`, ventana `3a`, `r2` y `diferencia_seguimiento`.

- [x] Tests que fallan: activo con R² 97, TER 1,5 y exceso −0,01 → una señal cuyo motivo contiene «R² 97» y «1,50 %». Sin señal si es indexado, si R² es 94, si TER es 0,9, si exceso es 0,002, si es clase de reparto, si su referencia es la media de la categoría o si falta el R².
- [x] Implementar la función y sumarla a las señales en `revisar` y `senalesSeguidos`. `conIndice` = `claveReferencia` empieza por `indice:`.
- [x] En `revisar`, si tiene esta señal, sus alternativas incluyen primero los indexados de su categoría que pasen los filtros de MyInvestor y divisa.
- [x] Comprobar que Revisión, Cartera, Inicio y Seguimiento la enseñan sin tocar sus listas (buscar usos de `Senal['tipo']`). Migración, tests, commit.

### Task 3: Evolución de la TIR y la duración (n.º 14)

**Files:** Create `web/src/componentes/EvolucionRF.tsx`; modify `web/src/datos/consultas.ts`, `web/src/pantallas/Ficha.tsx`.

**Produces:** `q.historialRf(isin: string): Promise<{ fecha: string; tir: number | null; duracion: number | null }[]>`, con el cruce `fondo!inner(isin)` de `historialPatrimonio` y orden por `fecha_cartera`.

- [x] Componente en la pestaña «Exposición», solo con 2 fechas o más. Con 2: «TIR 3,20 % → 3,45 % · duración 4,1 → 3,9 años», con las fechas. Desde 3: dos `Grafico`, uno por magnitud, porque no comparten unidad.
- [x] Una magnitud sin al menos 2 valores no se dibuja. Typecheck, build, capturas, commit.

### Task 4: De dónde sale la diferencia con la referencia (n.º 6)

**Files:** Create `web/src/calculo/atribucion.ts`, `atribucion.test.ts`, `web/src/componentes/Diferencia.tsx`; modify `web/src/pantallas/Cartera.tsx` (pestaña «Métricas»).

**Produces:**
```ts
type Atribucion = { semanas: number; total: number; reparto: number; seleccion: number; rebalanceo: number
  fondos: { isin: string; aporta: number }[] }
function atribuir(fondos: FondoCartera[], sim: Punto[], refFija: RefSerie | null, anos: number): Atribucion | null
```

Sobre las semanas comunes a todas las series, con rentabilidad anualizada `A(·)` y pesos constantes: `K` = fondos con sus pesos, `I` = los índices de esos fondos con los mismos pesos, `F` = `refFija ?? I`.

- `reparto = A(I) − A(F)`; `seleccion = A(K) − A(I)`; `rebalanceo = A(sim) − A(K)`; `total = A(sim) − A(F)`.
- Por fondo: `a_i = Σ_t w_i·(r_i − índice_i)_t · Π_{s<t}(1+K_s) · Π_{s>t}(1+I_s)`, escalado a la selección anual: suma exacta y un fondo clavado a su índice aporta 0.
- Los fondos se leen solo en las fechas de la simulación y se deja fuera la última semana: si uno publica más tarde, no parece rebalanceo.

- [x] Tests que fallan: con fondo al 0,2 % semanal, su índice al 0,1 % y `refFija` al 0,05 %, `seleccion = 1,002^52 − 1,001^52` y `reparto = 1,001^52 − 1,0005^52`; la suma de las tres partes es `total` (tolerancia 1e-12); la suma de `aporta` es `seleccion`; con `refFija` nula, `reparto` es 0; un fondo sin referencia o menos de `anos · 52` semanas → `null`.
- [x] Implementar con `semanal`, `rendimientos` y `combinarRend`.
- [x] Componente: selector 1, 3 y 5 años (solo los disponibles), la suma en una línea y la tabla de fondos de más a menos aportación. Al pie: «Los índices no llevan gastos: el TER medio, X %, ya está dentro de los fondos elegidos».
- [x] Verificador, capturas, commit.

### Task 5: Escenarios (n.º 7)

**Files:** Create `web/src/calculo/escenarios.ts`, `escenarios.test.ts`, `web/src/componentes/Escenarios.tsx`; modify `web/src/calculo/metricas.ts` (exportar `regresion`), `web/src/pantallas/Cartera.tsx` (pestaña «Futuro», encima del Montecarlo).

**Produces:**
```ts
type Golpes = { bolsa: number; tipos: number; dolar: number }           // −20 %, +1 punto, −10 %
const GOLPES: Golpes = { bolsa: -20, tipos: 1, dolar: -10 }
type FondoGolpe = { isin: string; nombre: string; peso: number; categoria: string | null; serie: Punto[]; c: Composicion | null; duracion: number | null }
type Efecto = { total: number; fondos: { isin: string; efecto: number | null }[]; sinDato: number } // puntos de cartera; sinDato: % del peso
function escenarios(fondos: FondoGolpe[], mundo: Semanal, g: Golpes): Record<keyof Golpes, Efecto>
```

- **Bolsa:** peso × beta semanal a 3 años con `indice:msci-world` × golpe. Sin 52 semanas comunes, sin dato.
- **Tipos:** −peso × parte en bonos × duración × golpe. Duración = `duracion_efectiva` o, si falta, `ModifiedDuration`. Sin bonos o monetario, 0. Con bonos y sin duración, sin dato.
- **Dólar:** peso × parte en dólares de `divisas([fondo])` × golpe. «Bonos sin divisa conocida», «Acciones sin región» y «Sin composición» suman en `sinDato`.

- [x] Tests que fallan: 60 % con beta 1 y −20 → −12; 40 % todo en bonos con duración 5 y +1 → −2; ese fondo sin duración → `efecto: null` y `sinDato: 40`; monetario sin duración → 0; clase cubierta con acciones de Estados Unidos → dólar 0.
- [x] Implementar. La serie se pide con `q.referenciaSeries(['indice:msci-world'])` al abrir la pestaña.
- [x] Componente: los tres golpes editables, el efecto en la cartera, el fondo que más pone y el desglose. Texto: «Estimación lineal, un golpe cada vez: no se suman. Bolsa: MSCI World en euros». Con `sinDato` > 0, qué % queda fuera.
- [x] Verificador, capturas, commit.

### Task 6: Propuesta de pesos (n.º 5)

**Files:** Create `web/src/calculo/pesos.ts`, `pesos.test.ts`; modify `web/src/calculo/metricas.ts` (`covarianzas`, sacada de `riesgo`), `web/src/pantallas/Simular.tsx`.

**Produces:**
```ts
type Metodo = 'volatilidad' | 'riesgo'
type Propuesta = { pesos: number[]; topado: boolean }                    // %, de 0,5 en 0,5, suman 100
function covarianzas(rends: Map<string, number>[], anos?: number): { semanas: number; cov: number[][] } | null
function proponer(cov: number[][], pesos: number[], grupos: string[], metodo: Metodo, tope: number, mantener: boolean): Propuesta
```

- Con `mantener`, cada grupo (`tipoActivo(categoria)`) conserva su suma; sin él hay un solo grupo. En el grupo que no pueda cumplir el `tope`, sube al mínimo posible (peso del grupo entre sus fondos), y `topado` lo indica.
- **Mínima volatilidad:** mínimo de `wᵀΣw` pasando peso entre parejas del mismo grupo (el gradiente no convergía con monetarios).
- **Riesgo igualado:** en cada grupo, descenso por coordenadas de `½wᵀΣw − Σ ln w`, es decir `w_i = (−c_i + √(c_i² + 4σ_ii)) / 2σ_ii` con `c_i = Σ_{j≠i} σ_ij w_j`; se normaliza al peso del grupo y se proyecta al tope.
- Redondeo a 0,5 por restos mayores, sin pasar del tope. Un grupo cuya suma no sea múltiplo de 0,5 deja el resto en su fondo mayor.

- [x] Tests que fallan, con volatilidades 10 % y 20 % sin correlación y tope 100 si no se dice otro: mínima volatilidad 80/20; riesgo igualado 66,5/33,5; mínima volatilidad con tope 60 → 60/40; dos fondos con tope 40 → 50/50 y `topado`. Con un tercer fondo solo en otro grupo (60 + 40) y `mantener`: 48/12/40 y 40/20/40. Siempre suman 100. `riesgo` da lo mismo que antes de sacar `covarianzas` (sus tests no cambian).
- [x] Implementar.
- [x] En el simulador, «Proponer pesos»: método, tope (40 %) y «mantener el reparto por tipo de activo» (marcado). Rellena la columna «Propuesta» y el motivo; **no guarda nada**. Un fondo con peso 0 en la propuesta no entra. Sin un año común, dice qué falta.
- [x] Verificador, capturas, commit.

### Task 7: Qué fondo mejoraría la cartera (n.º 4)

**Files:** Create `db/migraciones/0066_cartera_mejora.sql`; modify `fondos/nucleo/metricas.py`, `fondos/calculo.py`, `fondos/db.py`, `fondos/__main__.py`, `tests/test_metricas.py`, `tests/test_calculo.py`, `web/src/datos/consultas.ts`, `web/src/pantallas/Simular.tsx`.

**Produces:**
- `fondos.cartera_mejora (cartera_id, sale text, entra text, sharpe_3a, sharpe_5a null, rentabilidad_3a, volatilidad_3a, caida_3a, misma_categoria boolean, myinvestor boolean, orden smallint)`, diferencias frente a la cartera de hoy; clave primaria `(cartera_id, sale, entra)`; borrado en cascada con la cartera.
- `m.resumen_riesgo(r: list[float], rf: list[float]) -> tuple[float, float, float, float] | None` (Sharpe, rentabilidad, volatilidad, caída).
- `calculo.mejoras(rend, fondos, pesos, notas_pct, rf, redundante, n=10) -> list[tuple]`.
- `datos_metricas`: claves nuevas `pesos: {cartera_id: {isin: peso}}` y `redundante: float` (de `ajuste`) y campo `myinvestor: bool` en cada fondo; `carteras` no cambia.
- `calcular` devuelve un quinto elemento, `mejoras`: actualizar `orden_metricas` y los tests que desempaquetan cuatro.

Candidato: del universo, percentil de nota ≥ 50, no es otra clase de un fondo de la cartera, una clase por fondo (si alguna se vende en MyInvestor, la mejor de esas según `orden_clase`; si no, la mejor de todas) y 156 semanas comunes con la cartera. Mismo `tipo_activo`; `misma_categoria` marca los que además comparten categoría. No se propone un fondo que ya está en la cartera.

Por cada hueco se guarda la unión de los 10 mejores de cada combinación (tipo o categoría, solo MyInvestor o todos): hasta 40 filas. Así la web filtra al momento y ningún filtro se queda corto por culpa de otro.

- [x] Tests que fallan: una serie con más Sharpe y menos caída sale primera; la que mejora a 3 años y empeora a 5 no sale; la que mejora el Sharpe y empeora la caída o la volatilidad no sale; la que lo mejora 0,01 no sale; la que tiene correlación 0,97 con **otro** fondo de la cartera no sale, pero si es con el que sustituye, sí; un candidato distinto de dos fondos parecidos puede salir en los dos huecos; en una cartera de un solo fondo no se mira la correlación; un fondo de renta fija no sustituye a uno de renta variable; otra clase del mismo fondo no sale; con 10 fondos mejores de otra categoría o fuera de MyInvestor, los de la misma categoría y los de MyInvestor se guardan igualmente; de un fondo con una clase más barata fuera de MyInvestor y otra dentro, se propone la de dentro; sin 5 años de historia, sale con `sharpe_5a` nulo y detrás de las que mejoran en los dos plazos; con `pesos` vacío, lista vacía.
- [x] Implementar con pesos constantes semanales para la cartera de hoy y para la candidata. La suma de la cartera sin el fondo que sale se calcula una vez por hueco. Medir cuánto añade a `metricas`: si pasa de 60 s, limitar a los 300 candidatos con mejor nota por tipo y combinación (hoy hay 2.266 fondos candidatos, 757 en MyInvestor).
- [x] Se guardan en la misma transacción que la diversificación (`guardar_diversificacion`), con los pesos usados en `diversificacion_base.pesos`. El registro solo dice cuántas filas.
- [x] En el simulador, tarjeta «Fondos que la mejorarían»: selector del fondo que sale, «Mismo tipo de activo / Misma categoría», casilla «Solo los que vende MyInvestor», y hasta 10 propuestas con categoría, nota, TER, si se vende en MyInvestor y cuánto cambian Sharpe (3 y 5 años), rentabilidad, volatilidad y caída, por separado. «Probar» la pone en la columna «Propuesta», que recalcula con el rebalanceo real, y quita ese fondo de los demás huecos. Vacía: «Nada mejora claramente este hueco». Texto: «Calculado con el pasado: sirve para elegir qué probar, no para predecir». Reutilizar `avisoDiversificacion` si la cartera ha cambiado y, además, avisar si solo cambian los pesos.
- [x] Migración con visto bueno, lanzar `metricas`, comparar una propuesta con lo que da el simulador (misma dirección; la magnitud varía algo por el rebalanceo). Verificador, commit.

### Task 8: Fiabilidad de la nota (n.º 3, segunda parte)

**Files:** Create `db/migraciones/0067_nota_fiabilidad.sql`, `fondos/fiabilidad.py`, `tests/test_fiabilidad.py`, `web/src/componentes/FiabilidadNota.tsx`; modify `fondos/nucleo/metricas.py`, `fondos/analisis.py`, `fondos/db.py`, `fondos/__main__.py`, `.github/workflows/diario.yml`, `web/src/datos/consultas.ts`, `web/src/pantallas/Ajustes.tsx`.

**Produces:**
- `fondos.nota_fiabilidad (origen 'publicada' | 'reconstruida', foto date, semanas smallint, grupo text, quintil smallint 1–5, n int, sin_dato int, bate real, exceso real, caida real)`, clave primaria las cinco primeras. Quintil 1 = percentil ≥ 80.
- `m.resultado_posterior(s, ref, desde: Semana, semanas: int) -> tuple[float, float] | None` (exceso sobre la referencia, caída máxima). Empieza en el cierre de la semana de la foto, así no usa nada que la nota ya supiera. Exceso acumulado hasta 52 semanas y anualizado a 156.
- `fiabilidad.medir(foto: list[tuple[str, float | None]], lunes, semanas, semanales, refs, usa, fondos) -> list[tuple]`.
- `analisis.recortar(datos, corte) -> dict`, sacada de `foto()`.
- Orden `fiabilidad --reconstruir`.

- [x] Tests que fallan: 10 fondos cuyo exceso posterior sigue su nota → quintil 1 con `bate` 100 y quintil 5 con 0; un fondo sin valores al final del plazo suma en `sin_dato` y no en `n`; una categoría con menos de 5 fondos no cuenta; dos clases del mismo fondo cuentan una vez; un plazo sin terminar no devuelve filas; los valores anteriores al cierre de la semana de la foto no cambian el resultado.
- [x] Implementar. `orden_metricas` mide solo los pares (foto, plazo) vencidos que falten en la tabla: casi todos los días, ninguno.
- [x] `fiabilidad --reconstruir`: cortes semestrales desde junio de 2019 con `recortar` y las notas de `calcular(...)[2]`, guardados como `reconstruida`. Añadir la orden a `diario.yml` y lanzarla una vez a mano.
- [x] Sección en Ajustes, junto a los pesos: por plazo, los cinco quintiles con % que bate, exceso y caída, media de las fotos y cuántas son. Dos bloques separados: «Con notas publicadas» (hasta la primera medición, «La primera, en abril de 2027 (dos semanas de margen para que lleguen los precios)») y «Reconstrucción del pasado», con su aviso. Con menos de 8 fotos: «Todavía son pocas para sacar conclusiones».
- [ ] Migración con visto bueno, ejecutar, comprobar que los `n` cuadran con los fondos con nota. Verificador, capturas, commit.

### Task 9: Cierre

- [ ] Revisión independiente de cada entrega antes de publicarla.
- [ ] `CLAUDE.md`: tablas nuevas, orden `fiabilidad`, ficheros de `calculo/` y que `nota_foto` no se reescribe nunca.
- [ ] Tras la primera ejecución nocturna de cada entrega: `registro_descarga` sin alarmas, duración de `metricas` y tamaño de la base.

## Fuera de este plan

- Cambiar solos los pesos de la nota según su fiabilidad: primero hay que ver resultados.
- Filtro «copia al índice» en el Screener y escenarios combinados: se añaden si se echan en falta.
- Guardar carteras a partir de una propuesta sin pasar por «Aplicar a la cartera».
