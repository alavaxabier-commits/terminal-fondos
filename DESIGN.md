---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; estilo Tarjetas, de fintech actual, con una tarjeta de color por cartera.
colors:
  fondo: "#e8edf4"
  panel: "#ffffff"
  borde: "#dbe1ea"
  regla: "#aeb7c7"
  texto: "#17264a"
  suave: "#4e5d7b"
  acento: "#17264a"
  sobre-acento: "#ffffff"
  sube: "#0b7056"
  baja: "#b8321f"
  aviso: "#755c00"
  gris: "#808ca3"
  cabecera: "#e8edf4"
  sobre-cabecera: "#17264a"
  once: "#17264a"
  sobre-once: "#ffffff"
  tuyo: "#eef1f7"
  tinte-sube: "#d8f3ea"
  tinte-baja: "#fde2da"
  segmento: "#d7dee7"
  foco: "#2f6bff"
  cartera1: "#213f7e"
  cartera1-a: "#3a5a9c"
  cartera1-b: "#4f70b3"
  cartera1-t: "#ffffff"
  cartera2: "#90720b"
  cartera2-a: "#e6c25f"
  cartera2-b: "#efd48a"
  cartera2-t: "#1f1400"
  cartera3: "#5b9f8a"
  cartera3-a: "#74b8a2"
  cartera3-b: "#9acdbc"
  cartera3-t: "#001c14"
  cartera4: "#75507f"
  cartera4-a: "#75507f"
  cartera4-b: "#896393"
  cartera4-t: "#ffffff"
  cartera5: "#702e00"
  cartera5-a: "#d98b61"
  cartera5-b: "#e5a884"
  cartera5-t: "#2a0b00"
  sincartera: "#4e5d7b"
  sincartera-a: "#c7cedb"
  sincartera-b: "#d5dbe6"
  sincartera-t: "#11161f"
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
Paleta: «Azulejo mate», los pigmentos de la cerámica con poca saturación: cartera1 cobalto, cartera2 antimonio, cartera3 cobre, cartera4 manganeso, cartera5 hierro; suelo azul grisáceo y tinta azul.
North Star: "Tarjetas" (fintech actual: cada cartera es una tarjeta de color, como la de un banco; lo demás, blanco y tinta)
Fonts: Outfit para todo, con números tabulares (también el ISIN)
Type scale: 12 (notas, rótulos) · 13 (tablas) · 14 (texto) · 16 (títulos de bloque) · 22 (cifras medianas) · 32 (título de pantalla) · 48 (la cifra protagonista); son `text-xs` … `text-3xl` en `estilos.css`, nada por debajo de 12 px ni tamaños sueltos en px (lo comprueba `estilos.test.ts`; el informe A4 va en puntos).
Radius: paneles 24 px (`md`), tarjeta de color 18 px (`lg`), y en píldora lo que mide una línea (`sm`: botones, campos, etiquetas, selectores, barras).
Tema oscuro (`data-tema="oscuro"`): fondo #0e1420, panel #192231, borde #2f3746, regla #4c5461, texto #f2f3f6, suave #a5a8af, acento #f2f3f6, sobre-acento #0e1420, sube #5fd4ae, baja #ff8f7a, aviso #f1c961, gris #6b727e, cabecera #0e1420, sobre-cabecera #f2f3f6, once #f2f3f6, sobre-once #0e1420, tuyo #232c3a, tinte-sube #12372d, tinte-baja #44231b, segmento #293241, foco #7fa4ff, cartera1 #4d6fb2, cartera2 #e6c25f, cartera3 #a0e5ce, cartera4 #aa83b5, cartera5 #d98b61, sincartera #a5a8af, sincartera-a #414957, sincartera-b #515966, sincartera-t #ffffff, serie1 #6f9be6, serie2 #c28d24, serie3 #cf6ea8, serie4 #b0b0b4, serie5 #707076.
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
- Do hacer que Inicio quepa entero en una pantalla de portátil (1440 × 720 útiles, con tres carteras y sin alarmas).
- Do poner a la vista, en una leyenda, lo que dice cada marca de una tabla; el `title` solo repite.
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y tachar con su fecha un dato que no es de esta semana.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do dibujar los gráficos con `estiloGrafico()` (`componentes/echarts.ts`): rejilla tenue, ejes sin línea ni marcas, textos a 12 px.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
