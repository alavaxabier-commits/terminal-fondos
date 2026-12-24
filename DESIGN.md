---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; estilo Matriz, grises neutros sin cajas y un color por cartera.
colors:
  fondo: "#e8e8e9"
  panel: "#e8e8e9"
  borde: "#c6c7ca"
  regla: "#6e7075"
  texto: "#222326"
  suave: "#4a4c50"
  acento: "#222326"
  sobre-acento: "#ffffff"
  sube: "#005f96"
  baja: "#a83a08"
  aviso: "#4d3d00"
  gris: "#85878c"
  cabecera: "#e8e8e9"
  sobre-cabecera: "#222326"
  once: "#222326"
  sobre-once: "#ffffff"
  tuyo: "#dadbdd"
  tinte-sube: "#cad6de"
  tinte-baja: "#ecd9d0"
  segmento: "#d2d3d6"
  foco: "#1262c4"
  ambar: "#f0a53a"
  nota1: "#94b7cb"
  nota2: "#bcced9"
  nota3: "#d2d3d6"
  nota4: "#ecd9d0"
  cartera1: "#1f74bd"
  cartera1-b: "#b4cade"
  cartera2: "#147a5c"
  cartera2-b: "#b1cbc4"
  cartera3: "#a06500"
  cartera3-b: "#d5c6ac"
  cartera4: "#8d4a8d"
  cartera4-b: "#d0bfd1"
  cartera5: "#5d656e"
  cartera5-b: "#c4c6c9"
  sincartera: "#4a4c50"
  sincartera-b: "#bfbfc1"
  serie1: "#4a7ad5"
  serie2: "#ac7809"
  serie3: "#b96095"
  serie4: "#64635f"
  serie5: "#93928d"
typography:
  display:
    fontFamily: "Libre Franklin, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 650
  headline:
    fontFamily: "Libre Franklin, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 650
  title:
    fontFamily: "Libre Franklin, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 650
  cifra:
    fontFamily: "Libre Franklin, ui-sans-serif, system-ui, sans-serif"
    fontSize: "52px"
    fontWeight: 650
  body:
    fontFamily: "Libre Franklin, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  label:
    fontFamily: "Libre Franklin, ui-sans-serif, system-ui, sans-serif"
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
Paleta: grises neutros, un solo suelo; cartera1 azul, cartera2 verde, cartera3 ámbar, cartera4 violeta, cartera5 gris azulado. Sube en azul, baja en naranja. El ámbar (`ambar`) subraya la pantalla actual.
North Star: "Matriz" (las carteras, una al lado de otra, con cada cifra en la misma fila y la de su referencia al lado; sin cajas: solo filos y el color de cada cartera)
Fonts: Libre Franklin para todo (`web/src/fuentes/`, servida por la propia web), con números tabulares; títulos y cifras en 650
Type scale: 12,5 (notas, rótulos) · 14 (tablas) · 15 (texto) · 18 (títulos de bloque) · 22 (cifras medianas) · 28 (título de pantalla) · 52 (la cifra protagonista); son `text-xs` … `text-3xl` en `estilos.css`, nada por debajo de 12 px ni tamaños sueltos en px (lo comprueba `estilos.test.ts`; el informe A4 va en puntos).
Radius: ninguno; todo a escuadra (solo son redondos los puntos de los gráficos). Entre paneles, 10 px.
Tema oscuro (`data-tema="oscuro"`): fondo #232426, panel #232426, borde #46484c, regla #8a8d92, texto #f3f3f1, suave #c3c5c8, acento #f3f3f1, sobre-acento #232426, sube #8accff, baja #ff9f78, aviso #ffea85, gris #85888d, cabecera #232426, sobre-cabecera #f3f3f1, once #f3f3f1, sobre-once #232426, tuyo #303235, tinte-sube #323d47, tinte-baja #443632, segmento #3b3d41, foco #8ec5ff, ambar #f0b44a, cartera1 #62b4f8, cartera1-b #38556d, cartera2 #5acca8, cartera2-b #365d52, cartera3 #f0b44a, cartera3-b #695532, cartera4 #dc9cdb, cartera4-b #624d64, cartera5 #b9c3cf, cartera5-b #565a5f, sincartera #c3c5c8, sincartera-b #595b5d, nota1 #486074, nota2 #3e505e, nota3 #3b3d41, nota4 #443632, serie1 #6f9be6, serie2 #c28d24, serie3 #cf6ea8, serie4 #b0b0b4, serie5 #707076.
Don't:
- Don't usar un color de cartera para otra cosa: el color dice de qué cartera es. Lo elegido y la acción principal van en tinta (`acento`).
- Don't usar el azul de «sube» o el naranja de «baja» como decoración, ni el color como única señal (siempre con signo, ▲ ▼ o «más / menos»).
- Don't poner degradados, cajas ni sombras, salvo `flota` en lo que se abre encima. Un bloque (`panel`) es un filo `regla` arriba, que su margen descuenta para no gastar alto.
- Don't meter un panel dentro de otro: dentro de un panel, los apartados se separan con una línea `borde`.
- Don't poner rótulos encima de un título ni mayúsculas forzadas: minúscula de frase, en seminegrita.
- Don't convertir la pantalla en un artefacto: navegación, filtros y tablas siguen siendo controles web normales.
Do:
- Do usar `TarjetaCartera` (`componentes/`) para el bloque de una cartera o un fondo, con el filo grueso de su color, y `MiniTarjeta` (el cuadradito) delante de un nombre, con la tinta de `tintas()` (`web/src/calculo/jornada.ts`). Un fondo lleva la de la cartera donde más pesa; si no está en ninguna, `sincartera` (gris).
- Do dibujar el gráfico de una cartera con `Relieve` (relleno `-b`, línea gruesa de su color que acaba en un anillo, la referencia fina y gris, con sus cifras al final de la línea; en Inicio, en las filas de debajo); en los demás, `Grafico`, con lo tuyo a 3 px en su tinta y la referencia fina en gris.
- Do enseñar la nota con `CajaNota`: casilla teñida, más fuerte cuanto más alta (`nota1` … `nota4`).
- Do enseñar el percentil con un solo lenguaje (`Percentil`): «▲ pNN» sobre `tinte-sube` en el mejor cuarto (≥ 75), «▼ pNN» sobre `tinte-baja` en el peor (< 25), «pNN» sin fondo en medio. Las barras (`barraPercentil`) y las celdas del mapa de Métricas llevan en medio el mismo color en suave: azul sobre la mediana, naranja bajo ella.
- Do pintar las cantidades (exposición, solapes, correlaciones) en azul `serie1` mezclado con el panel, más fuerte cuanto más pesan; otros colores solo si distinguen algo: sectores (cíclico `serie2`, sensible `serie1`, defensivo `serie3`) y calidad de los bonos (grado de inversión en azul, alto rendimiento en `serie2`). El gris, para la referencia y el contexto.
- Do usar `pestanas` + `pestana` (`estilos.css`) para elegir entre opciones: casillas pegadas, la elegida en tinta.
- Do marcar los enlaces con subrayado (siempre dentro de un texto; al pasar el ratón en nombres y menús): la tinta de la acción es la del texto.
- Do hacer que Inicio quepa entero en una pantalla de portátil (1440 × 720 útiles, con tres carteras y sin alarmas): una columna por cartera y una fila por cifra (`subgrid`); por debajo de 1280 px, una cartera debajo de otra.
- Do poner a la vista, en una leyenda, lo que dice cada marca de una tabla; el `title` solo repite.
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y tachar con su fecha un dato que no es de esta semana.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do dibujar los gráficos con `estiloGrafico()` (`componentes/echarts.ts`): rejilla tenue, ejes sin línea ni marcas, textos a 12 px.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
