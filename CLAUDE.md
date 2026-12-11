# Terminal de fondos · nota técnica

App personal de Xabier (un solo usuario) para seguir fondos y escoger candidatos para **carteras modelo**. Independiente de la app de Finanzas. Estética «La jornada» (cada categoría es una liga; Barlow y Barlow Condensed, DM Mono solo para ISIN, cabecera negra, amarillo solo para lo tuyo): sistema en `DESIGN.md`, tokens en `web/src/estilos.css` (los colores de los gráficos son nombres de token; los de las series, validados con dataviz), tema claro u oscuro (botón sol/luna en la cabecera, `componentes/tema.ts`; sin elección guardada, el del sistema); puesto y movimiento a un mes salen de `fondos.puestos_semanales()` y `calculo/jornada.ts`.
Responde y escribe en **español**. Prioriza la simplicidad. Explica las decisiones y pregunta cuando haga falta.
El código manda: esta nota solo dice dónde está cada cosa y qué no se puede romper; el detalle de las tablas y los cálculos está en `DATOS.md`. Qué hace cada fase y por qué: la especificación (Claude Doc «Terminal de fondos — Especificación»).

## Fases

0 datos ✔ · 1 ficha y métricas (falta comprobar 5 fondos frente a Morningstar) · 2 carteras modelo ✔ · 3 screener, seguimiento y señales de revisión · 4 comparador, simulador y portada (hechos; falta revisarlos con datos reales).
Fuera de alcance: impuestos y operaciones reales (las carteras son modelo: fondos y pesos, simuladas).

## Piezas

- **Datos** en **Supabase** (`ugobxrjfxzyrcbuxgefz`, esquema `fondos`, expuesto a la Data API). SQL en `db/migraciones/NNNN_*.sql`, numeradas y aplicadas en orden (todas aplicadas hasta la última del directorio). Cambio de base = migración nueva. Pruebas de SQL en `db/pruebas/` (`begin … rollback`, se pasan a mano).
- **Python** `fondos/` (ingesta y cálculo), ejecutado por **GitHub Actions** con el secreto `DATABASE_URL` (session pooler, `psycopg` 3 con `prepare_threshold=None`):
  - `diario.yml`: de martes a sábado 06:17 UTC, `python -m fondos diario` (macro + precios + métricas + estado). A mano: orden y argumentos (`precios --tanda 5000`, `alta ISIN…`, `estado`, `prueba-red ISIN`…). Para ahorrar egress guarda los precios en la caché de Actions (`precios.pickle`, `CACHE_PRECIOS`): `datos_metricas` solo baja de la base los paquetes que cambiaron (`valor_anual.actualizado`, que pone un trigger solo si cambian días o valores) o que no tenía; sin caché, lo baja todo.
  - `universo.yml`: domingos 04:23 UTC, fichas de Morningstar España (si el buscador vuelve), catálogo de MyInvestor con alta por ISIN de sus fondos sin ficha (150 por ejecución), marca del universo y `composicion` (X-Ray y ficha al día: todo el universo una vez al mes, primero los de `fondo_diario`, 1.300 por ejecución).
  - `tests.yml` (pytest) y `web.yml`, solo con push a `main` (`npm ci` con `web/package-lock.json`, typecheck, tests y build de la web; deja el resultado en `registro_descarga` con fuente `web`).
- **Web** `web/`: Vite + React 19 + TypeScript + Tailwind v4 + ECharts 5 + supabase-js. Cloudflare Worker con recursos estáticos (`web/wrangler.jsonc`): https://terminal-fondos.alava-xabier.workers.dev, publicada desde `main`. Entrada con correo y contraseña o, si no, enlace mágico (no crea usuarios; la contraseña se pone dentro); rutas con hash (`#/fondo/ISIN`).

## Dónde está cada cosa

- `fondos/proveedores/`: `morningstar.py` (buscador de fichas, que responde 401 desde noviembre de 2026 y el nuevo de global.morningstar.com tiene protección anti-bots: las fichas salen de la ficha de detalle `security_details` vista `MFsnapshot` y del resumen de cotización `quote/v7` de la API de la web; series `timeseries_price`), `yahoo.py` (respaldo, solo con ticker verificado ±0,1 % en ≥5 días), `ft.py` (último mes, referencia y último recurso), `bce.py` (cambios y €STR), `myinvestor.py` (catálogo de su buscador público: el token se lee del JavaScript de la página; una petición por ejecución).
- `fondos/ingesta.py`: qué toca a cada fondo (`accion`, `planificar`) y cómo se descarga (`descargar_fondo`). `fondos/validacion.py`: huecos y saltos (`avisos`), fechas hábiles. `fondos/vigilancia.py`: alarmas de cada tarea (fallos parciales, respaldo en lugar de Morningstar, campos vacíos): la tarea acaba en rojo (GitHub avisa por correo) y la web lo enseña en Inicio.
- `fondos/db.py` (`Repo`): toda la lectura y escritura de la base; `reducir()` pasa la serie diaria a semanal + cierres de mes.
- `fondos/nucleo/metricas.py`: **motor de métricas puro** (sin red ni base). `fondos/calculo.py`: referencias (índice, índice combinado, €STR o media de la categoría) y percentiles por categoría.
- `fondos/analisis.py`: orden `analisis` (a mano, no escribe nada): con cortes semestrales pasados, qué bloques, repartos y plazos de la nota predicen mejor la rentabilidad, el Sharpe y la caída de después. De ahí salen los pesos de la nota; compara la nota anterior (`bloques_nota` + `PESOS_TIPO`) con la actual y cada bloque por separado: qué % del 20 % mejor de cada categoría bate después a su índice y cuánto cae.
- `web/src/`: `datos/` (cliente y consultas, paginadas de 1.000 en 1.000; `revision.ts` junta lo que necesitan las señales; `bandeja.ts`, la lista del comparador, que se ve en la barra de estado («Comparando N»), en `sessionStorage`), `calculo/` (series, port del motor de métricas `metricas.ts`, cálculo de carteras `cartera.ts` (con el Montecarlo), nota del screener `nota.ts`, filtros `screener.ts`, señales `senales.ts`, lo pendiente de cada cartera `pendientes.ts` (señales, fuera de banda y novedades: el «N a revisar» de la barra de estado, Inicio, Cartera y Revisión), barra de órdenes `ordenes.ts`, exposición X-Ray y formato, con test), `pantallas/` (Entrar, Inicio, Ficha, Cartera, Screener, Seguimiento, Revision, Comparar, Simular, Ajustes), `componentes/` (Buscador, que es la barra de órdenes, Grafico, Exposicion, EstadisticasCartera, TablaNota, DetalleFondo, Percentil (el «pNN» de toda la web), Dispersion y `teclas.ts`, atajos de lista).

## Datos (detalle en `DATOS.md`)

Antes de tocar uno de estos temas, lee su apartado en `DATOS.md`. Lo imprescindible:

- `fondo` (fichas, también fuera del universo) y `en_universo`: fondos abiertos en MyInvestor con ≥ 1 año y, como comparación de mercado, otros con ≥ 50 M€, ≥ 3 años y ≤ 100 por categoría. Catálogo de MyInvestor en `myinvestor`.
- **Precios** en paquetes anuales `valor_anual`: se leen con la vista `valor_liquidativo` y se escriben **solo** con `fondos.guardar_valores`. Son liquidativos sin dividendos (en clases de reparto las cifras salen bajas y la ficha lo avisa).
- `composicion` (X-Ray y posiciones; solo la última cartera), `historial_rf`, `historial_patrimonio` (base de los flujos) y `cambio_gestor`.
- Referencias: `regla_indice`, `indice` y la vista `categoria_referencia`; `fondo.indice_id` lo pone `fondos.asignar_indices()`, nunca a mano. Índice puro = serie del sustituto + su TER.
- `metrica`: se recalcula entera en cada ejecución; percentiles con una clase por fondo (`orden_clase`).
- Carteras (`cartera`, `cartera_fondo`, `cartera_cambio`), `seguimiento` y `referencia_serie`; se calculan en la web.
- Screener y nota: `perfil_screener`, `ajuste`, `nota_semanal`, `diversificacion` y la vista `screener`. Los bloques los calcula Python y la web solo los pondera; nota nueva para activos no monetarios, `bloques_nota` para indexados y monetarios. Cuestionario: ventana `cuestionario` de `metrica`.
- `registro_descarga`: lo primero que hay que mirar si algo falla.

## Reglas que no se pueden romper

- **Seguridad**: RLS en todas las tablas; solo el propietario (`fondos.es_propietario()`, que mira el correo en `fondos.propietario`). La web solo lee, salvo las carteras (`cartera`, `cartera_fondo`, `cartera_cambio`), `seguimiento`, `perfil_screener` y `ajuste`; el resto lo escriben únicamente los scripts. Las funciones que escriben se revocan para `anon` y `authenticated`. Revisa los avisos de seguridad de Supabase tras cada migración.
- **Métricas como Morningstar**: series en EUR; años naturales y YTD con cierres de mes exactos; volatilidad y Sharpe mensuales con desviación muestral × √12; percentiles invertidos donde menos es mejor; beta sin percentil. Todo cálculo nuevo va en `nucleo/metricas.py` con su test.
- Las mismas cifras en todas partes: si la web muestra una métrica de un fondo, sale de la tabla `metrica`. Excepciones: las carteras, que se calculan en la web con `web/src/calculo/metricas.ts` (port de `nucleo/metricas.py`), y la nota del screener con pesos propios (`nota.ts`, que pondera los bloques guardados por Python); los dos lados pasan el caso común `caso_metricas.json` (métricas, lectura de los bloques y pesos por defecto) (`python -m tests.caso_metricas` lo regenera), así que una fórmula se cambia en los dos lados a la vez. Igual con `PESOS_GRUPO` (`nucleo/metricas.py`) y `PESOS_TIPO_DEFECTO` (`nota.ts`), y con el cuestionario (`PREGUNTAS` en Python y `calculo/cuestionario.ts`).
- **Límites**: Supabase gratis (500 MB de base, unos 2 correos por hora), Actions sin límite de minutos (repositorio público), pero cada trabajo como mucho 6 h (`universo.yml` tiene 240 min). Morningstar: una petición por fondo (tres para la composición y para un alta por ISIN) y como mucho una cada 1,5 s (`Sesion` en `morningstar.py`, que además para la tarea tras tres 429/403 seguidos); nada de descargas diarias de todo el universo.
- La contraseña de la base y las claves secretas nunca van al chat ni al código: solo en los secretos de GitHub. La clave `sb_publishable_…` está en `web/src/datos/supabase.ts` a propósito.

## Tests y cómo trabajar

- `python -m pytest -q` (sin red ni base) y en `web/`: `npm test`, `npm run typecheck`, `npm run build`. Al acabar un cambio de código, pásalos con el subagente `verificador` (`.claude/agents/`), que devuelve solo los fallos.
- Desde aquí sí hay acceso a Supabase (herramientas MCP) y a GitHub (`gh api …`, sin GraphQL; las acciones se lanzan con `POST …/actions/workflows/<fichero>/dispatches`). No hay acceso a Morningstar ni a Yahoo: se prueba con una acción (`prueba-red`).
- Los cambios pueden ir directos a `main`. Las migraciones las aplica Claude con Supabase y Xabier aprueba si se le pide.
- Al escribir argumentos en Actions, el Mac cambia `--` por una raya; `diario.yml` lo corrige.
- Al terminar un cambio, actualiza esta nota o `DATOS.md` **solo si cambia algo de lo que dicen**; no describas pantallas aquí.
