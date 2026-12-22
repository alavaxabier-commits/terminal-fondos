# Finanzas y Fondos: un solo mando · diseño

Estado: **solo queda el menú común**. La cartera real se construyó y se quitó el mismo 22/12/2026 (migración 0063): dos rentabilidades,
la real y la simulada, en la misma pantalla confundían; la real se queda en Finanzas. Lo de abajo es el diseño original. Afecta a dos repositorios: este y el de Finanzas. Este es público: aquí no van
importes, fondos reales, direcciones de Finanzas ni claves.

## Para qué

Pasar de una app a otra como si fueran secciones de la misma, y que la terminal revise los fondos que se tienen de verdad,
no solo las carteras modelo. Finanzas dice **cuánto hay y cómo va**; la terminal, **qué fondo elegir**.

## Objetivos

1. **Menú común**: el mismo selector «Finanzas · Fondos» arriba a la izquierda en las dos.
2. **Mi cartera real** en la terminal: ISIN y peso de hoy de los fondos de inversión, enviados por Finanzas cada día laborable.
   Entra en Revisión, Inicio, X-Ray, métricas y simulador como una cartera más, pero no se edita aquí.

## Fuera de alcance

- Fusionar código, bases o contraseñas. Cada app sigue funcionando si la otra falla.
- Importes, operaciones, plusvalías e impuestos en la terminal: se ven en Finanzas.
- Bandas de rebalanceo de la cartera real: ya las calcula Finanzas con sus objetivos.
- Comparar real y modelo, y qué traspasos acercan una a otra: siguiente paso, con su propio diseño.
- Quitar las descargas duplicadas de precios y composición de Finanzas, e igualar el resto de la estética.

## Enfoques considerados

**Cómo unirlas**
1. **Dos apps, un menú y un envío de pesos** (elegido): poco código y cada una conserva sus permisos.
2. Una sola app: obliga a reescribir una de las dos webs y a resolver accesos y repositorio público o privado, para ver casi lo mismo.
3. Solo enlaces: más barato, pero la terminal seguiría sin conocer los fondos reales.

**Cómo llegan los pesos**
1. **Finanzas los envía con un usuario de base que solo puede llamar a una función** (elegido): si la clave se filtra, solo
   permite cambiar esa lista de pesos.
2. La terminal los lee de Finanzas: necesitaría una clave que lee todas las finanzas, usada desde un repositorio público.
3. Función abierta a `anon` con un token: rompe la regla de que las funciones que escriben se revocan para `anon`.

## Cómo

### Menú

- Terminal (`App.tsx`): el selector sustituye al nombre de la app en la cabecera, también en el móvil.
- Finanzas (`index.html`, `app.js`, `app.css`): sustituye a la marca (en el móvil no hay marca: va en Opciones, `movil.js`), solo si está activada la casilla
  que ya existe en Ajustes, «Enlaces a la terminal de fondos» (por dispositivo). Sin ella, todo queda como hoy.
- Se abre en la misma pestaña. Cada app conserva su sesión: se entra una vez en cada una.
- La dirección de Finanzas no va en este repositorio: se escribe en Ajustes › Cuenta y se guarda en los datos del usuario
  (`user_metadata`), que ya vienen con la sesión. Solo se acepta `https://`. Sin dirección, se ve el nombre de siempre.
- Forma, posición y tipografía iguales; los colores son los de cada app.

### Base de la terminal (migración nueva)

- `cartera.recibida timestamptz`: vacía en las carteras modelo; en la real, cuándo llegó. Como mucho una real (índice único parcial).
- `fondos.recibir_cartera_real(p_fondos jsonb)`, `security definer`, `search_path` vacío. En una transacción crea la cartera
  («Mi cartera real», rebalanceo mensual) o le cambia los fondos y pesos, y pone `recibida`. No escribe en
  `cartera_cambio`: el historial son las operaciones de Finanzas.
- Rechaza todo, sin guardar nada, si la lista está vacía, hay ISIN repetidos, algún peso no es positivo, no suman 100 (±0,1) o falta la ficha
  de algún fondo (el error dice cuál; se arregla con `alta`).
- Usuario `finanzas_envio`: puede conectarse, usar el esquema `fondos` y ejecutar esa función, sin acceso a tablas. La función se revoca para
  `public`, `anon` y `authenticated`. La migración lo crea sin contraseña; el propietario la pone en el editor SQL de Supabase.
- Prueba en `db/pruebas/recibir_cartera_real.sql`: alta, cambio de pesos, salida de un fondo, cada rechazo y que ese usuario no lee tablas.

`fondo_diario` ya incluye los fondos de las carteras no archivadas: los reales pasan solos a descarga diaria.

### Envío desde Finanzas

- `scripts/terminal.mjs`: lee los datos con `lib.mjs`, valora los fondos con `Calc.derive` (las mismas cifras que la web), se queda
  con los que cumplen `Calc.esInversion` y tienen valor, y calcula los pesos. El colchón y las huchas no se envían.
- Los pesos se redondean a 2 decimales y el resto va al mayor, para que sumen 100.
- Último paso de `precios.yml`, también si los precios acaban en aviso, con el secreto `TERMINAL_DATABASE_URL`. Llama a la función con `psql`, que
  ya está en el equipo de Actions. Si falla, la tarea acaba en rojo y GitHub avisa; en la terminal quedan los últimos pesos.
- El cálculo de pesos va en `calc.js`, con su test.

### Mi cartera real en la terminal

- Primera de la lista. Debajo del nombre: «Llega de Finanzas · pesos de hoy · recibida el …». Con más de 5 días, en ámbar.
- Sin Editar ni Archivar, y en el simulador, sin guardar sobre ella. «Duplicar» crea una cartera modelo con esos pesos.
- En Fondos no se enseña el peso ni el desvío de la simulación: el peso recibido ya es el de hoy.
- El gráfico se titula «Con los pesos de hoy, hacia atrás» y enlaza a Finanzas para la rentabilidad real.

## Decisiones tomadas por mí

- Una sola cartera real con todos los fondos de inversión, aunque en Finanzas haya varias carteras.
- Es la del hogar: Finanzas aún no separa lo de cada persona.
- Los ETF sin ficha en la terminal hacen fallar el envío; se verá si llega el caso.

## Orden

1. Base y prueba de la función. 2. Envío desde Finanzas. 3. Cartera real en la terminal. 4. Menú en las dos.
En Finanzas, los cambios de `web/` van juntos en un pull request (cada publicación gasta créditos de Netlify).

## Cuándo está bien

- Los pesos coinciden con los de Finanzas del mismo día (±0,1 puntos).
- Los fondos reales salen en Revisión con sus señales y no se pueden editar en la terminal.
- Quien no tenga activada la casilla ve Finanzas igual que hoy.
- Con la clave de envío no se puede leer ninguna tabla.
