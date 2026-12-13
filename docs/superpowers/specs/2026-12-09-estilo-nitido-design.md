# Estilo «Nítido» para toda la web (diseño corto)

Aprobado por Xabier el 09-12-2026, tras cinco rondas de maquetas (lienzo «Terminal de fondos — rediseño», páginas 3 a 5).

## Qué y por qué

Cambiar el estilo de toda la web de «La jornada» (Barlow, cabecera negra, amarillo para lo tuyo) a **Nítido**: rejilla estricta, sin esquinas, reglas de 2 px, IBM Plex y un solo acento azul. Tema oscuro con los colores de **Noche**. El objetivo es que cifras y gráficos se lean y comparen más rápido.

- **Sí**: tokens, fuentes, bordes, botones, rótulos, cabecera, tarjetas y colores de los gráficos, en los dos temas; `DESIGN.md` y el primer párrafo de `CLAUDE.md`; vista previa de cada PR en Cloudflare.
- **No**: cambiar la distribución ni el contenido de las pantallas (ni «A revisar» en Inicio, ni barras dobles por año, ni la matriz de correlación de las maquetas: quedan para después).
- **Anti-objetivos**: que una tabla se descuadre o se corte por las fuentes nuevas; texto por debajo de 4,5:1; color como única señal.

## Enfoques

1. **Tokens y utilidades** (elegido): casi todo el estilo sale de `web/src/estilos.css` y de las fuentes de `index.html`; se cambian ahí y se repasan los pocos sitios con estilo a mano (`border-texto`, `font-[Barlow]`, cabecera, `Tarjeta`).
2. Reescribir las clases pantalla a pantalla: el mismo resultado con mucho más riesgo y diff.

## Sistema

- **Tipografía**: IBM Plex Sans (texto); IBM Plex Sans Condensed en `--font-estrecha` (rótulos, puestos, notas: conserva los anchos de Barlow Condensed) *(decisión de Claude)*; IBM Plex Mono en `--font-mono` y en la utilidad `cifra` (cifras grandes e ISIN). Las tablas siguen en sans con números tabulares *(decisión de Claude: la mono ensancharía el screener)*.
- **Bordes**: radios a 0. `Tarjeta` sin caja: regla superior de 2 px (`--color-regla`). Cabecera clara con regla de 2 px debajo.
- **Claro**: fondo y panel #FFFFFF, borde #E3E3E3, texto #000, suave #4D4D4D, acento #0F3FD8; mejor = azul, peor = naranja #C2410C (siempre con signo o ▲ ▼); aviso ámbar, distinto del naranja; «lo tuyo» = acento (cuadrado azul), tinte #EEF2FD.
- **Oscuro (Noche)**: fondo #111418, panel #191D23, borde #2A3039, regla #5B6370, texto #E7E9EC, suave #A3AAB5, acento #8AB4FF, mejor #6FA0F5, peor #E08A52.
- **Series**: sin cambios (validadas). Todas las paletas se pasan por `validate_palette.js` en los dos temas.
- **Movimiento**: se quedan `mueve`, `aparece`, `velo` y el cajón; los cambios de color pasan a 80 ms lineales.

## Vista previa

`web.yml` también con `pull_request`: comprueba (typecheck, tests, build) y, con el token, `wrangler versions upload --preview-alias pr-N`; deja la dirección en un comentario del PR. No publica en producción. En la vista previa se entra con contraseña (el enlace mágico necesitaría la dirección en Supabase).

## Lo que queda al constructor

Valores exactos del ámbar de aviso y de los tintes en oscuro (validados con dataviz y contraste ≥ 4,5:1), y los ajustes de tamaño que pida cada pantalla al cambiar de fuente, comprobados en captura en claro y en oscuro.
