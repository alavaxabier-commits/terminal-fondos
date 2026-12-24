---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; papel blanco, reglas finas y tablas claras, con un color por cartera.
colors:
  fondo: "#ffffff"
  panel: "#ffffff"
  cabecera: "#f5f7f6"
  borde: "#dfe4e3"
  regla: "#aeb7b6"
  gris: "#87928f"
  texto: "#1d2427"
  suave: "#55605f"
  acento: "#0c5a66"
  sobre-acento: "#ffffff"
  elegido: "#dfeae9"
  sube: "#187a2a"
  baja: "#b3261e"
  aviso: "#6f5500"
  tuyo: "#eef4f3"
  segmento: "#e6ebea"
  foco: "#0c737d"
  tinte-sube: "#e0f1e4"
  tinte-baja: "#fbe4e2"
  tinte-aviso: "#fdf5e4"
  nota1: "#b7d6d3"
  nota2: "#d8e8e6"
  nota3: "#edf1f0"
  nota4: "#fbe4e2"
  cartera1: "#0d3540"
  cartera2: "#0f7f8a"
  cartera3: "#b9770e"
  cartera4: "#7d4a6e"
  cartera5: "#4a6a94"
  sincartera: "#5b7177"
  serie1: "#4a7ad5"
  serie2: "#ac7809"
  serie3: "#b96095"
  serie4: "#64635f"
  serie5: "#93928d"
typography:
  display:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
  headline:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 600
  title:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15.5px"
    fontWeight: 600
  cifra:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "30px"
    fontWeight: 600
  body:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "14px"
    fontWeight: 400
  label:
    fontFamily: "Public Sans, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
rounded:
  control: "5px"
  flota: "6px"
spacing:
  pantalla: "28px"
  bloque: "36px"
components:
  button-primary:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.sobre-acento}"
    height: "34px"
    padding: "0 13px"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    border: "1px {colors.regla}"
    height: "34px"
    padding: "0 13px"
---

# Design System: Terminal de fondos

<!-- impeccable:design-map -->
Name: Terminal de fondos
Paleta: papel blanco, texto casi negro y un solo color de acción, el petróleo (`acento`); verde (`sube`) y rojo (`baja`) solo para mejor o peor; `aviso`, ocre, para lo que hay que revisar.
North Star: que cada cifra se entienda a la primera: dato, referencia y diferencia juntos, con su rótulo; nada de adorno.
Fonts: Public Sans para todo (`web/src/fuentes/`, servida por la propia web), con números tabulares; 600 en títulos y cifras, 700 como mucho.
Type scale: 12,5 (notas, rótulos) · 13,5 (tablas, controles) · 14 (texto) · 15,5 (títulos de bloque) · 18 · 22 (título de pantalla) · 30 (una cifra protagonista); son `text-xs` … `text-3xl` en `estilos.css`, nada por debajo de 12 px ni tamaños sueltos en px (lo comprueba `estilos.test.ts`; el informe A4 va en puntos).
Radius: 5 px en controles, 6 px en lo elegido, los avisos y lo que flota; las tablas y los gráficos, sin redondear.
Layout: a todo el ancho, alineado a la izquierda (tope 100 rem). Carteras lleva a la izquierda la lista de carteras (`LateralCarteras`), con cómo va cada una; por debajo de 1280 px, la segunda fila de la cabecera. Entre bloques, `gap-x-9 gap-y-6`. Los bloques se colocan según el sitio que tienen: variantes `@min-[58rem]:` y `@min-[67rem]:` (`contenedor` en `estilos.css`), salvo en Screener, Seguimiento y Ajustes, que miran la ventana.
Tema oscuro (`data-tema="oscuro"`): fondo #111819, panel #111819, cabecera #182123, borde #2a3534, regla #4a5856, gris #74827f, texto #e6ebea, suave #a5b1af, acento #7cc3cf, sobre-acento #08252b, elegido #1c3a3f, sube #84cf66, baja #f28b82, aviso #ecc94b, tuyo #172725, segmento #2a3534, foco #7cc3cf, tinte-sube #183a25, tinte-baja #45211f, tinte-aviso #33290f, nota1 #1f5a62, nota2 #1c444a, nota3 #253130, nota4 #45211f, cartera1 #b3cdd3, cartera2 #27a3ae, cartera3 #e09a35, cartera4 #c293b4, cartera5 #86a5cf, sincartera #8aa2a7, serie1 #6f9be6, serie2 #c28d24, serie3 #cf6ea8, serie4 #b0b0b4, serie5 #707076.
Don't:
- Don't meter los bloques en cajas: ni borde, ni sombra, ni fondo. Un bloque es su título con una línea debajo (`titulo`, o el componente `Tarjeta`) y aire alrededor. `cabecera` tiñe solo el lateral, las barras y las filas que agrupan.
- Don't usar un color de cartera para otra cosa: el color dice de qué cartera es. Ni verde o rojo como decoración, ni el color como única señal (siempre con signo, ▲ ▼ o «más / menos»).
- Don't poner degradados ni sombras, salvo `flota` en lo que se abre encima.
- Don't poner rótulos encima de un título ni mayúsculas forzadas: minúscula de frase.
- Don't escribir frases donde basta una cifra con su rótulo, ni lemas.
Do:
- Do poner `MiniTarjeta` (el cuadradito) delante de un nombre, con la tinta de `tintas()` (`web/src/calculo/jornada.ts`). Un fondo lleva la de la cartera donde más pesa; si no está en ninguna, `sincartera` (gris).
- Do comparar en tres columnas: el dato (`cifra`), su referencia en `suave` y la diferencia en verde o rojo. En volatilidad y coste, menos es mejor.
- Do dibujar una cartera o un fondo con `Evolucion`: su línea con el color de su cartera (2,25 px), la referencia fina en gris, rejilla tenue, eje a la derecha y meses debajo. Los demás, `Grafico` con `estiloGrafico()`.
- Do enseñar la nota con `CajaNota`: casilla teñida, más fuerte cuanto más alta (`nota1` … `nota4`).
- Do enseñar el percentil con un solo lenguaje (`Percentil`): «▲ pNN» sobre `tinte-sube` en el mejor cuarto (≥ 75), «▼ pNN» sobre `tinte-baja` en el peor (< 25), «pNN» sin fondo en medio. Las barras (`barraPercentil`) llevan en medio el mismo color en suave.
- Do pintar las cantidades (exposición, solapes, correlaciones) en azul `serie1` mezclado con el papel, más fuerte cuanto más pesan; otros colores solo si distinguen algo: sectores (cíclico `serie2`, sensible `serie1`, defensivo `serie3`) y calidad de los bonos (grado de inversión en azul, alto rendimiento en `serie2`). El gris, para la referencia y el contexto.
- Do usar `pestanas` + `pestana` (`estilos.css`) para elegir: con `role="tablist"` son las secciones de una pantalla (subrayadas); con `aria-pressed`, filtros y plazos (botones pegados, el elegido teñido con `elegido`).
- Do usar `enlace` en los enlaces sueltos (en acento, subrayados al pasar el ratón) y `boton` / `boton-pri` en las acciones; una sola principal por pantalla.
- Do señalar lo que hay que revisar con `aviso` en el texto y, en una fila de tabla, `bg-tinte-aviso`.
- Do hacer que Inicio quepa entero en una pantalla de portátil (1440 × 900, con tres carteras y sin alarmas).
- Do poner a la vista, en una leyenda, lo que dice cada marca de una tabla; el `title` solo repite.
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y tachar con su fecha un dato que no es de esta semana.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
