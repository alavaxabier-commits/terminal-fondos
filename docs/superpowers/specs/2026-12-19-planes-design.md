# Planes de cartera · diseño

## Para qué

Antes de elegir fondos, decidir el **reparto**: qué mezcla de activos, con qué pesos, para qué horizonte y con qué aportaciones. El plan se simula solo con índices (sin fondos) y luego guía la elección de fondos y vigila que la cartera no se aparte de él.

## Objetivos

- Crear, editar y borrar planes: nombre, horizonte (años), importe inicial, aportación mensual, notas y huecos (índice + peso).
- Ver al momento lo que daría el plan con los índices: rentabilidad, volatilidad, caída máxima y Sharpe a 3, 5 y 10 años, año a año y Montecarlo con su horizonte, importe y aportación.
- Desde cada hueco, «Buscar fondos»: el screener filtrado por las categorías de ese índice.
- «Crear cartera»: cartera nueva enlazada al plan (`cartera.plan_id`), con el nombre del plan como objetivo.
- En una cartera enlazada: tarjeta «Frente al plan» (peso planificado frente al de los fondos de cada hueco, y los fondos fuera del plan), y el plan como referencia si no se ha elegido un índice.

## Fuera de alcance

- Cuestionario de perfil de riesgo o recomendaciones automáticas de reparto.
- Rebalanceo propio del plan: los pesos se mantienen constantes (como una referencia combinada).
- Huecos por categoría de Morningstar: el hueco es un índice.
- Señales de revisión por desviación del plan (las bandas siguen siendo las de la cartera).

## Restricciones

- RLS del propietario en las tablas nuevas, con escritura desde la web (como las carteras); la función de guardar, security invoker.
- Las cifras del plan salen del mismo motor que la referencia de una cartera (`metricas.ts`); nada nuevo en Python.
- El histórico común lo marca el índice más corto: con €STR, desde finales de 2019 (87 meses); High yield global, 68 meses.

## Enfoques considerados

1. **Hueco = índice** (elegido). Los 36 índices tienen serie en `referencia_serie`, cada fondo ya trae su `indice_id`, así que la pertenencia de un fondo a un hueco es directa y el screener se filtra por las categorías de ese índice.
2. Hueco = categoría de Morningstar: más fino, pero un hueco «RV global» rechazaría un fondo Growth si se eligió Blend; y las categorías sin índice no se pueden simular.
3. Hueco = tipo de activo (RV/RF/monetario): demasiado grueso para simular o buscar fondos.

## Cómo

- **Base** (`0056_planes.sql`): `plan (id, nombre único, horizonte, inicial, aporte, notas, creado)`, `plan_hueco (plan_id, indice_id, peso)` con PK `(plan_id, indice_id)`, `cartera.plan_id` (on delete set null). `fondos.guardar_plan(p_id, p_plan, p_huecos)` como `guardar_cartera`. Grants y políticas como `0011_acceso_web.sql`.
- **Cálculo** (`web/src/calculo/plan.ts`, con test):
  - `seriePlan(huecos: [RefSerie, peso][])` → `RefSerie` combinada (semanal y mensual en niveles, pesos constantes).
  - `calcularPlan(ref, rf, hoy)` → métricas por ventanas (semanal) y años naturales (mensual), igual que la referencia en `calcularCartera`.
  - `frentePlan(huecos, fondos)` → por hueco: planificado y actual (fondos con `indice_id` igual al del hueco o a su versión cubierta); y fondos fuera del plan.
- **Web**: pantalla `pantallas/Plan.tsx` en `#/plan` (el primero) y `#/plan/N`, en el grupo Carteras (fila: carteras · Planes · Revisión). Reutiliza `AnoAno`, `Grafico`, `MonteCarlo` (con valores iniciales opcionales del plan). En `Cartera.tsx`, tarjeta «Frente al plan» en Resumen y selector de plan junto al objetivo.

## Lo que queda a quien lo construya

Textos, orden de las tarjetas y aspecto, siguiendo `DESIGN.md`.
