---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; estilo Relieve, el mismo de la app de Finanzas, con un panel de color por cartera y los fondos sobre blanco.
colors:
  fondo: "#e7eeee"
  panel: "#ffffff"
  borde: "#d9e3e4"
  regla: "#a3b5b8"
  texto: "#0d3540"
  suave: "#4b6167"
  acento: "#0d3540"
  sobre-acento: "#ffffff"
  sube: "#1a6e3c"
  baja: "#a63d0b"
  aviso: "#584000"
  gris: "#84979b"
  cabecera: "#e7eeee"
  sobre-cabecera: "#0d3540"
  once: "#0d3540"
  sobre-once: "#ffffff"
  tuyo: "#eef4f4"
  tinte-sube: "#d8eddc"
  tinte-baja: "#fbe6da"
  segmento: "#dfe8e9"
  foco: "#0c737d"
  ambar: "#f0a53a"
  nota1: "#8cc4c6"
  nota2: "#bfe0e0"
  nota3: "#dfe8e9"
  nota4: "#fbe6da"
  cartera1: "#0d3540"
  cartera1-a: "#0d3540"
  cartera1-b: "#2a5562"
  cartera1-t: "#ffffff"
  cartera2: "#0c737d"
  cartera2-a: "#0c737d"
  cartera2-b: "#29808a"
  cartera2-t: "#ffffff"
  cartera3: "#b87410"
  cartera3-a: "#f0a53a"
  cartera3-b: "#f7c680"
  cartera3-t: "#0d3540"
  cartera4: "#6b3f5e"
  cartera4-a: "#6b3f5e"
  cartera4-b: "#80566f"
  cartera4-t: "#ffffff"
  cartera5: "#4a6a94"
  cartera5-a: "#4a6a94"
  cartera5-b: "#54749d"
  cartera5-t: "#ffffff"
  sincartera: "#5b7177"
  sincartera-a: "#ccd8da"
  sincartera-b: "#dde6e7"
  sincartera-t: "#0d3540"
  serie1: "#4a7ad5"
  serie2: "#ac7809"
  serie3: "#b96095"
  serie4: "#64635f"
  serie5: "#93928d"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 800
  headline:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 800
  title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 800
  cifra:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "52px"
    fontWeight: 800
  body:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  label:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
rounded:
  todo: "0"
spacing:
  pantalla: "16px"
  bloque: "10px"
components:
  button-primary:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.sobre-acento}"
    height: "36px"
    padding: "0 14px"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    border: "1px {colors.gris}"
    height: "36px"
    padding: "0 14px"
  tarjeta:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    padding: "18px"
---

# Design System: Terminal de fondos

<!-- impeccable:design-map -->
Name: Terminal de fondos
Paleta: tinta petróleo sobre suelo gris verdoso; cartera1 tinta, cartera2 petróleo, cartera3 ámbar, cartera4 ciruela, cartera5 azul grisáceo. El ámbar (`ambar`) subraya la pantalla actual.
North Star: "Relieve" (la misma línea que la app de Finanzas: cada cartera es un panel de color liso con su cifra y su gráfico en relieve; lo demás, fondos incluidos, blanco plano y tinta)
Fonts: Bricolage Grotesque para todo (`web/src/fuentes/`, servida por la propia web), con números tabulares; títulos y cifras en 800
Type scale: 12,5 (notas, rótulos) · 14 (tablas) · 15 (texto) · 18 (títulos de bloque) · 22 (título de pantalla, el mismo en todas, y cifras medianas) · 28 (cifra de la ficha lateral y portada de entrada) · 52 (la cifra protagonista); son `text-xs` … `text-3xl` en `estilos.css`, nada por debajo de 12 px ni tamaños sueltos en px (lo comprueba `estilos.test.ts`; el informe A4 va en puntos).
Radius: ninguno; todo a escuadra (solo son redondos los puntos de los gráficos). Entre paneles, 10 px.
Tema oscuro (`data-tema="oscuro"`): fondo #08191e, panel #10272e, borde #203d46, regla #3f5f68, texto #e3eeef, suave #a2b8bc, acento #e3eeef, sobre-acento #0d3540, sube #62c388, baja #f58a57, aviso #f2c94c, gris #5f7b82, cabecera #08191e, sobre-cabecera #e3eeef, once #e3eeef, sobre-once #0d3540, tuyo #17323a, tinte-sube #1a4530, tinte-baja #40281c, segmento #1f3d46, foco #4dbbc4, cartera1 #a9c4ca, cartera2 #1e9aa5, cartera3 #e09a35, cartera4 #b98aac, cartera5 #7f9fca, sincartera #8aa2a7, sincartera-a #2c4b54, sincartera-b #3b5c66, sincartera-t #ffffff, serie1 #6f9be6, serie2 #c28d24, serie3 #cf6ea8, serie4 #b0b0b4, serie5 #707076, cartera1-a #1a4350, cartera1-b #2f6070, cartera3-a #e09a35, cartera3-b #edb968, ambar #e09a35, nota1 #236b74, nota2 #1f545d, nota3 #1f3d46, nota4 #40281c.
Don't:
- Don't usar un color de cartera para otra cosa: el color dice de qué cartera es. Lo elegido y la acción principal van en tinta (`acento`).
- Don't usar el verde de «sube» o el teja de «baja» como decoración, ni el color como única señal (siempre con signo, ▲ ▼ o «más / menos»).
- Don't poner degradados, bordes en los paneles ni sombras, salvo `flota` en lo que se abre encima. Los paneles se distinguen del suelo por el color.
- Don't meter un panel dentro de otro: dentro de un panel, los apartados se separan con una línea `borde`.
- Don't poner rótulos encima de un título ni mayúsculas forzadas: minúscula de frase, en seminegrita.
- Don't convertir la pantalla en un artefacto: navegación, filtros y tablas siguen siendo controles web normales.
Do:
- Do usar `TarjetaCartera` (`componentes/`) para el panel de color, que es solo de las carteras; un fondo, con `claro`: sobre blanco, con el color en el filo de arriba y en la línea del gráfico. Y `MiniTarjeta` (el cuadradito) delante de un nombre, con la tinta de `tintas()` (`web/src/calculo/jornada.ts`). Un fondo lleva la de la cartera donde más pesa; si no está en ninguna, `sincartera` (gris).
- Do dibujar el gráfico de un panel de color con `Relieve` (relleno `-b`, línea `-t`, la referencia más fina y tenue, con sus cifras al final de la línea; en Inicio, en las columnas de al lado); en la de un fondo, el mismo `Relieve` con `claro`; en los demás, `Grafico`, con lo tuyo a 3 px en su tinta y la referencia fina en gris.
- Do enseñar la nota con `CajaNota`: casilla teñida, más fuerte cuanto más alta (`nota1` … `nota4`).
- Do enseñar el percentil con un solo lenguaje (`Percentil`): «▲ pNN» sobre `tinte-sube` en el mejor cuarto (≥ 75), «▼ pNN» sobre `tinte-baja` en el peor (< 25), «pNN» sin fondo en medio. Las barras (`barraPercentil`) y las celdas del mapa de Métricas llevan en medio el mismo color en suave: verde sobre la mediana, teja bajo ella.
- Do pintar las cantidades (exposición, tipo de activo, solapes, correlaciones) en azul `serie1` mezclado con el panel, más fuerte cuanto más pesan; otros colores solo si distinguen algo: sectores (cíclico `serie2`, sensible `serie1`, defensivo `serie3`) y calidad de los bonos (grado de inversión en azul, alto rendimiento en `serie2`). El gris, para la referencia y el contexto.
- Do usar `pestanas` + `pestana` (`estilos.css`) para elegir entre opciones: casillas pegadas, la elegida en tinta; dentro de un panel de color, con la clase `sobre`; las pequeñas (plazos, desgloses), `casillas` + `pestana`. Los plazos, con todas sus letras («3 años»), salvo en cabeceras de tabla y marcas.
- Do responder al pulsar: botones y pestañas cambian de tono (`:active`), y con el dedo miden 44 px de alto.
- Do marcar los enlaces con subrayado (siempre dentro de un texto; al pasar el ratón en nombres y menús): la tinta de la acción es la del texto.
- Do hacer que Inicio quepa entero en una pantalla de portátil (1440 × 720 útiles, con tres carteras y sin alarmas).
- Do poner a la vista, en una leyenda, lo que dice cada marca de una tabla; el `title` solo repite.
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y tachar con su fecha un dato que no es de esta semana.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do dibujar los gráficos con `estiloGrafico()` (`componentes/echarts.ts`): rejilla tenue, ejes sin línea ni marcas, textos a 12 px.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
