---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; estilo Grafito: gris perla (claro) y grafito cálido (oscuro), paneles con borde.
colors:
  fondo: "#f1f1ef"
  panel: "#ffffff"
  borde: "#dddcd8"
  regla: "#c9c8c3"
  texto: "#1b1b1a"
  suave: "#5f5e5a"
  acento: "#2f5fd0"
  sobre-acento: "#ffffff"
  sube: "#137a5e"
  baja: "#c2412d"
  aviso: "#786500"
  gris: "#8f8e89"
  cabecera: "#f1f1ef"
  sobre-cabecera: "#1b1b1a"
  tuyo: "#eaf0fd"
  tinte-sube: "#e2f1ea"
  tinte-baja: "#f8e5e1"
  serie1: "#4a7ad5"
  serie2: "#ac7809"
  serie3: "#b96095"
  serie4: "#64635f"
  serie5: "#93928d"
typography:
  display:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "2rem"
    fontWeight: 700
    lineHeight: 1.05
    letterSpacing: "-0.015em"
  headline:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "17px"
    fontWeight: 600
  cifra:
    fontFamily: "Geist Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "21px"
    fontWeight: 600
    letterSpacing: "-0.01em"
    fontFeature: "tnum"
  body:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "tnum"
  label:
    fontFamily: "Geist, ui-sans-serif, system-ui, sans-serif"
    fontSize: "11px"
    fontWeight: 600
    letterSpacing: "0.07em"
  codigo:
    fontFamily: "Geist Mono, ui-monospace, Menlo, Consolas, monospace"
    fontSize: "12px"
    fontWeight: 400
rounded:
  xs: "4px"
  sm: "6px"
  md: "8px"
  lg: "10px"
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
    border: "1px {colors.borde}"
    rounded: "{rounded.md}"
    padding: "16px"
---

# Design System: Terminal de fondos

<!-- impeccable:design-map -->
Name: Terminal de fondos
Colors: primary: acento #2f5fd0; secondary: sube #137a5e; secondary: baja #c2412d; neutral: fondo #f1f1ef; neutral: panel #ffffff; neutral: texto #1b1b1a
Fonts: Geist (display, headline, title, label, cifra, body, con números tabulares); Geist Mono (codigo: ISIN y atajos)
Type scale: 12 (notas, rótulos) · 13 (tablas) · 14 (texto) · 16 (títulos de bloque) · 22 (cifras medianas) · 32 (título de pantalla, cifras grandes) · 48 (la cifra protagonista); son `text-xs` … `text-3xl` en `estilos.css`, nada por debajo de 12 px ni tamaños sueltos en px (lo comprueba `estilos.test.ts`; el informe A4 va en puntos).
Spacing: pantalla 16px, bloque 24px
Radius: paneles 8 px, botones y controles 6 px
North Star: "Grafito" (herramienta de estudio: superficies en capas, un solo azul, calma para sesiones largas)
Grafito de noche (tema oscuro, `data-tema="oscuro"`): fondo #141414, panel #1c1c1d, borde #2e2e30, regla #3a3a3d, texto #ececea, suave #a2a29e, acento #9cc2ff (azul hielo), sube #5fd4ae, baja #ff8f7a, aviso #f1c961, cabecera #141414, tuyo #1d2636, tinte-sube #15281f, tinte-baja #2c1d1a. Las series cambian de tono (`estilos.css`).
Don't:
- Don't poner rótulos o antetítulos encima de un título.
- Don't usar sombras ni degradados, salvo `flota` en lo que se abre encima (desplegables, menús, diálogos y la lectura de los gráficos). La tarjeta es un panel (`bg-panel`, borde de 1 px `borde`, esquinas de 8 px, 16 px dentro: `Tarjeta.tsx`) sobre el fondo gris; dentro de un panel, los apartados se separan con líneas, no con más cajas. Las tablas sueltas también van en un panel (`panel`), con la cabecera pegada en el color del panel; las filas, separadas por una línea suave, sin filete cada cinco. La cabecera es del color del fondo. Excepciones funcionales: el anillo del color del panel que recorta los puntos de las tiras y el desvanecido de los bordes de las pantallas de la cabecera en el móvil.
- Don't usar el acento, el verde azulado de «sube» o el coral de «baja» como decoración, ni el color como única señal (siempre con signo o ▲ ▼).
- Don't convertir la pantalla en un artefacto: navegación, filtros y tablas siguen siendo controles web normales, en sans con números tabulares.
- Don't poner títulos ni rótulos en mayúsculas forzadas: minúscula de frase, en seminegrita.
Do:
- Do usar el acento (azul; hielo de noche) solo para lo tuyo (cuadrado azul, tinte `tuyo`) y para la acción principal; nunca para decir que algo va bien: eso es «sube». En las tablas de métricas, la celda se sombrea con `tinte-sube` (mejor 25 % o mejor que la referencia) o `tinte-baja`, con el texto encima en su color normal y la flecha ▲▼.
- Do enseñar el percentil con un solo lenguaje: «▲ pNN» en el color de «sube» (verde azulado) en el mejor cuarto (≥ 75), «▼ pNN» en el de «baja» (coral) en el peor (< 25), «pNN» neutro en medio; las celdas, sin fondo ni marcas, separadas por una línea `borde` (`Percentil`, con `colorPercentil` y `flechaPercentil` de `web/src/calculo/formato.ts`). En el mapa de la cartera, igual con «ref.» frente a la referencia.
- Do poner a la vista, en una leyenda, lo que dice cada marca de una tabla; el `title` solo repite.
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y decirlo en la leyenda.
- Do tachar con su fecha un dato que no es de esta semana.
- Do usar la tinta de la cartera (`tintas()` en `web/src/calculo/jornada.ts`) siempre que aparezca una cartera.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do dibujar los gráficos con `estiloGrafico()` (`componentes/echarts.ts`): rejilla tenue, ejes sin línea ni marcas, textos a 12 px; con dos o tres líneas, el nombre de cada una al final.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
Full: .impeccable/design-full.md (read a section when you need its detail)
