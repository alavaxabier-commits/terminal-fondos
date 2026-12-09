---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; estilo Nítido (claro) y Noche (oscuro).
colors:
  fondo: "#ffffff"
  panel: "#ffffff"
  borde: "#e3e3e3"
  regla: "#000000"
  texto: "#000000"
  suave: "#4d4d4d"
  acento: "#0f3fd8"
  sobre-acento: "#ffffff"
  sube: "#0f3fd8"
  baja: "#c2410c"
  aviso: "#7a6a00"
  gris: "#8c8c8c"
  cabecera: "#ffffff"
  sobre-cabecera: "#000000"
  tuyo: "#eef2fd"
  tinte-alta: "#e3e9fb"
  tinte-baja: "#fbe3d6"
  serie1: "#5e82c5"
  serie2: "#c48225"
  serie3: "#bb5c84"
  serie4: "#6f6b64"
  serie5: "#b0aca3"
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
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    rounded: "{rounded.lg}"
    padding: "16px"
---

# Design System: Terminal de fondos

<!-- impeccable:design-map -->
Name: Terminal de fondos
Colors: primary: acento #0f3fd8; secondary: baja #c2410c; neutral: fondo #ffffff; neutral: texto #000000
Fonts: IBM Plex Sans (display, body); IBM Plex Sans Condensed (headline, title, label); IBM Plex Mono (cifra, codigo)
Spacing: pantalla 16px, bloque 20px
Radius: 0 en todo
North Star: "Nítido"
Noche (tema oscuro, `data-tema="oscuro"`): fondo #111418, panel #191d23, borde #2a3039, regla #5b6370, texto #e7e9ec, suave #a3aab5, acento #8ab4ff, sube #6fa0f5, baja #e08a52, aviso #e6d070, tuyo #1f2633, tinte-alta #22324f, tinte-baja #43301f. Las series cambian de tono (`estilos.css`).
Don't:
- Don't poner rótulos o antetítulos encima de un título.
- Don't usar sombras, degradados, esquinas redondeadas ni tarjetas con caja. La tarjeta es una regla superior de 2 px (`--color-regla`); la cabecera es clara, con una regla de 2 px debajo. Excepciones funcionales: el anillo del color del panel que recorta los puntos de las tiras y el desvanecido de los bordes de las pantallas de la cabecera en el móvil.
- Don't usar el acento, el azul de «sube» o el naranja de «baja» como decoración, ni el color como única señal (siempre con signo o ▲ ▼).
- Don't convertir la pantalla en un artefacto: navegación, filtros y tablas siguen siendo controles web normales, en sans con números tabulares.
Do:
- Do usar el acento solo para lo tuyo (cuadrado azul, tinte `tuyo`) y para la acción principal.
- Do enseñar el percentil con un solo lenguaje: tinte y texto azules en el mejor cuarto (≥ 75), naranjas en el peor (< 25), neutros en medio (`colorPercentil` y `fondoPercentil` en `calculo/formato.ts`).
- Do poner a la vista, en una leyenda, lo que dice cada marca de una tabla; el `title` solo repite.
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y decirlo en la leyenda.
- Do tachar con su fecha un dato que no es de esta semana.
- Do usar la tinta de la cartera (`tintas()` en `web/src/calculo/jornada.ts`) siempre que aparezca una cartera.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
