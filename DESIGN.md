---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; estilo Tarjetas, de fintech actual, con una tarjeta de color por cartera.
colors:
  fondo: "#ecedf2"
  panel: "#ffffff"
  borde: "#e2e3e8"
  regla: "#b4b8c2"
  texto: "#171a21"
  suave: "#5a5f6b"
  acento: "#171a21"
  sobre-acento: "#ffffff"
  sube: "#0b7056"
  baja: "#b8321f"
  aviso: "#755c00"
  gris: "#8c909c"
  cabecera: "#ecedf2"
  sobre-cabecera: "#171a21"
  once: "#171a21"
  sobre-once: "#ffffff"
  tuyo: "#eceef6"
  tinte-sube: "#d8f3ea"
  tinte-baja: "#fde2da"
  segmento: "#dfe1e8"
  foco: "#2f6bff"
  cartera1: "#d94a26"
  cartera1-a: "#ff7a59"
  cartera1-b: "#ff9a76"
  cartera1-t: "#2b0d04"
  cartera2: "#1d2b53"
  cartera2-a: "#1d2b53"
  cartera2-b: "#34467c"
  cartera2-t: "#ffffff"
  cartera3: "#0e7f61"
  cartera3-a: "#8fdcc4"
  cartera3-b: "#b4ebd9"
  cartera3-t: "#06281e"
  cartera4: "#966a00"
  cartera4-a: "#f6cc62"
  cartera4-b: "#fbdf9b"
  cartera4-t: "#2b1f00"
  cartera5: "#7349c4"
  cartera5-a: "#c4b2f2"
  cartera5-b: "#dccff9"
  cartera5-t: "#1e1140"
  sincartera: "#454a57"
  sincartera-a: "#c9ccd6"
  sincartera-b: "#dee0e7"
  sincartera-t: "#171a21"
  serie1: "#4a7ad5"
  serie2: "#ac7809"
  serie3: "#b96095"
  serie4: "#64635f"
  serie5: "#93928d"
typography:
  display:
    fontFamily: "Outfit, ui-sans-serif, system-ui, sans-serif"
    fontSize: "32px"
    fontWeight: 600
  headline:
    fontFamily: "Outfit, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
  title:
    fontFamily: "Outfit, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 600
  cifra:
    fontFamily: "Outfit, ui-sans-serif, system-ui, sans-serif"
    fontSize: "48px"
    fontWeight: 600
  body:
    fontFamily: "Outfit, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
  label:
    fontFamily: "Outfit, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
rounded:
  xs: "4px"
  sm: "20px"
  md: "24px"
  lg: "18px"
spacing:
  pantalla: "16px"
  bloque: "16px"
components:
  button-primary:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.sobre-acento}"
    rounded: "{rounded.sm}"
    height: "36px"
    padding: "0 16px"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    border: "1px {colors.gris}"
    rounded: "{rounded.sm}"
    height: "36px"
    padding: "0 16px"
  tarjeta:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    rounded: "{rounded.md}"
    padding: "20px"
---

# Design System: Terminal de fondos

<!-- impeccable:design-map -->
Name: Terminal de fondos
North Star: "Tarjetas" (fintech actual: cada cartera es una tarjeta de color, como la de un banco; lo demás, blanco y tinta)
Fonts: Outfit para todo, con números tabulares (también el ISIN)
Type scale: 12 (notas, rótulos) · 13 (tablas) · 14 (texto) · 16 (títulos de bloque) · 22 (cifras medianas) · 32 (título de pantalla) · 48 (la cifra protagonista); son `text-xs` … `text-3xl` en `estilos.css`, nada por debajo de 12 px ni tamaños sueltos en px (lo comprueba `estilos.test.ts`; el informe A4 va en puntos).
Radius: paneles 24 px (`md`), tarjeta de color 18 px (`lg`), y en píldora lo que mide una línea (`sm`: botones, campos, etiquetas, selectores, barras).
Tema oscuro (`data-tema="oscuro"`): fondo #11131a, panel #1c1f29, borde #2e3240, regla #4a5062, texto #f2f3f7, suave #a9afbe, acento #f2f3f7, sobre-acento #171a21, sube #5fd4ae, baja #ff8f7a, aviso #f1c961, gris #6c7284, cabecera #11131a, sobre-cabecera #f2f3f7, once #f2f3f7, sobre-once #171a21, tuyo #232734, tinte-sube #12372d, tinte-baja #44231b, segmento #2a2e3b, foco #7fa4ff, cartera1 #ff8a6b, cartera2 #93a9ea, cartera3 #6fd9b8, cartera4 #f0c65a, cartera5 #c3a8f7, sincartera #c5cad7, cartera2-a #33477f, cartera2-b #4a62a6, sincartera-a #3a3f4f, sincartera-b #4d5366, sincartera-t #f2f3f7, serie1 #6f9be6, serie2 #c28d24, serie3 #cf6ea8, serie4 #b0b0b4, serie5 #707076.
Don't:
- Don't usar un color de cartera para otra cosa: el color dice de qué cartera es. Lo elegido y la acción principal van en tinta (`acento`).
- Don't usar el verde de «sube» o el teja de «baja» como decoración, ni el color como única señal (siempre con signo, ▲ ▼ o «más / menos»).
- Don't poner degradados fuera de la tarjeta de color y del relleno bajo una línea, ni sombras salvo `flota` en lo que se abre encima. Los paneles no llevan borde: se distinguen del suelo por el color.
- Don't meter un panel dentro de otro: dentro de un panel, los apartados se separan con una línea `borde`.
- Don't poner rótulos encima de un título ni mayúsculas forzadas: minúscula de frase, en seminegrita.
- Don't convertir la pantalla en un artefacto: navegación, filtros y tablas siguen siendo controles web normales.
Do:
- Do usar `TarjetaCartera` (`componentes/`) para la tarjeta de color y `MiniTarjeta` delante de un nombre, con la tinta de `tintas()` (`web/src/calculo/jornada.ts`). Un fondo lleva la de la cartera donde más pesa; si no está en ninguna, `sincartera` (gris).
- Do dibujar lo tuyo con la tinta de su cartera, a 3 px y con relleno suave, y la referencia siempre a trazos en gris (en `Grafico`, el color «suave»).
- Do enseñar la nota con `AnilloNota` donde haya sitio; en las tablas, solo la cifra.
- Do enseñar el percentil con un solo lenguaje (`Percentil`): «▲ pNN» sobre `tinte-sube` en el mejor cuarto (≥ 75), «▼ pNN» sobre `tinte-baja` en el peor (< 25), «pNN» sin fondo en medio.
- Do usar `pestanas` + `pestana` (`estilos.css`) para elegir entre opciones.
- Do marcar los enlaces con subrayado (siempre dentro de un texto; al pasar el ratón en nombres y menús): la tinta de la acción es la del texto.
- Do hacer que Inicio quepa casi entero en una pantalla de portátil (1440 × 800).
- Do poner a la vista, en una leyenda, lo que dice cada marca de una tabla; el `title` solo repite.
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y tachar con su fecha un dato que no es de esta semana.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do dibujar los gráficos con `estiloGrafico()` (`componentes/echarts.ts`): rejilla tenue, ejes sin línea ni marcas, textos a 12 px.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
