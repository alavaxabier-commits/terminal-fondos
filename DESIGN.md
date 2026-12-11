---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; estilo Cobalto: papel de periódico (claro) y terminal medianoche (oscuro).
colors:
  fondo: "#eeede8"
  panel: "#f3f3f0"
  borde: "#d4d3cd"
  regla: "#110f0c"
  texto: "#110f0c"
  suave: "#585550"
  acento: "#244ecc"
  sobre-acento: "#ffffff"
  sube: "#077367"
  baja: "#c12535"
  aviso: "#856505"
  gris: "#8a8984"
  cabecera: "#eeede8"
  sobre-cabecera: "#110f0c"
  tuyo: "#e7effe"
  tinte-sube: "#d2e1dd"
  tinte-baja: "#ecd6d6"
  serie1: "#4a7ad5"
  serie2: "#ac7809"
  serie3: "#b96095"
  serie4: "#64635f"
  serie5: "#b2b1ac"
typography:
  display:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "IBM Plex Sans Condensed, IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "IBM Plex Sans Condensed, IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
  cifra:
    fontFamily: "IBM Plex Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "21px"
    fontWeight: 600
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  body:
    fontFamily: "IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  label:
    fontFamily: "IBM Plex Sans Condensed, IBM Plex Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.07em"
  codigo:
    fontFamily: "IBM Plex Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
rounded:
  xs: "0"
  sm: "0"
  md: "0"
  lg: "0"
spacing:
  pantalla: "16px"
  bloque: "20px"
components:
  button-primary:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.sobre-acento}"
    rounded: "{rounded.sm}"
    height: "36px"
    padding: "0 14px"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    rounded: "{rounded.sm}"
    height: "36px"
    padding: "0 14px"
  cabecera:
    backgroundColor: "{colors.cabecera}"
    textColor: "{colors.sobre-cabecera}"
    height: "48px"
  tuyo:
    backgroundColor: "{colors.tuyo}"
    textColor: "{colors.texto}"
  tarjeta:
    textColor: "{colors.texto}"
    borderTop: "2px {colors.regla}"
    paddingTop: "12px"
---

# Design System: Terminal de fondos

<!-- impeccable:design-map -->
Name: Terminal de fondos
Colors: primary: acento #244ecc; secondary: sube #077367; secondary: baja #c12535; neutral: fondo #eeede8; neutral: texto #110f0c
Fonts: IBM Plex Sans (display, body); IBM Plex Sans Condensed (headline, title, label); IBM Plex Mono (cifra, codigo)
Spacing: pantalla 16px, bloque 20px
Radius: 0 en todo
North Star: "Cobalto" (papel de día, terminal de noche)
Medianoche (tema oscuro, `data-tema="oscuro"`): fondo #040814, panel #09101f, borde #1d263a, regla #4b5873, texto #e4e8ef, suave #a7abb3, acento #82a8fe, sube #52d7c1, baja #f87d7c, aviso #f1c961, cabecera #010207, tuyo #182544, tinte-sube #132c36, tinte-baja #2a1f2c. Las series cambian de tono (`estilos.css`).
Don't:
- Don't poner rótulos o antetítulos encima de un título.
- Don't usar sombras, degradados, esquinas redondeadas ni tarjetas con caja. La tarjeta es una regla superior de 2 px (`--color-regla`); la cabecera es clara, con una regla de 2 px debajo. Excepciones funcionales: el anillo del color del panel que recorta los puntos de las tiras y el desvanecido de los bordes de las pantallas de la cabecera en el móvil.
- Don't usar el acento, el verde azulado de «sube» o el coral de «baja» como decoración, ni el color como única señal (siempre con signo o ▲ ▼).
- Don't convertir la pantalla en un artefacto: navegación, filtros y tablas siguen siendo controles web normales, en sans con números tabulares.
Do:
- Do usar el acento (azul cobalto) solo para lo tuyo (cuadrado azul, tinte `tuyo`) y para la acción principal; nunca para decir que algo va bien: eso es «sube». En las tablas de métricas, la celda se sombrea con `tinte-sube` (mejor 25 % o mejor que la referencia) o `tinte-baja`, con el texto encima en su color normal y la flecha ▲▼.
- Do enseñar el percentil con un solo lenguaje: «▲ pNN» en el color de «sube» (verde azulado) en el mejor cuarto (≥ 75), «▼ pNN» en el de «baja» (coral) en el peor (< 25), «pNN» neutro en medio; las celdas, sin fondo ni marcas, separadas por una línea `borde` (`Percentil`, con `colorPercentil` y `flechaPercentil` de `calculo/formato.ts`). En el mapa de la cartera, igual con «ref.» frente a la referencia.
- Do poner a la vista, en una leyenda, lo que dice cada marca de una tabla; el `title` solo repite.
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y decirlo en la leyenda.
- Do tachar con su fecha un dato que no es de esta semana.
- Do usar la tinta de la cartera (`tintas()` en `web/src/calculo/jornada.ts`) siempre que aparezca una cartera.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
