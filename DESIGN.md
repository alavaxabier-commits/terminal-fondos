---
name: Terminal de fondos
description: Herramienta personal para elegir fondos y revisar carteras modelo; estilo Relieve, el mismo de la app de Finanzas, con un panel de color por cartera y los fondos sobre blanco.
colors:
  fondo: "#f3f6f6"
  panel: "#ffffff"
  borde: "#e1e8e8"
  regla: "#a5b5b6"
  texto: "#0f363e"
  suave: "#4c6063"
  acento: "#0f363e"
  sobre-acento: "#ffffff"
  sube: "#145d8b"
  baja: "#9d4529"
  aviso: "#533d01"
  gris: "#849698"
  cabecera: "#f3f6f6"
  sobre-cabecera: "#0f363e"
  once: "#0f363e"
  sobre-once: "#ffffff"
  tuyo: "#eef5f6"
  tinte-sube: "#d4e9fa"
  tinte-baja: "#fee3da"
  tinte-sube-fuerte: "#9ccbf0"
  tinte-baja-fuerte: "#fab8a2"
  segmento: "#e4eaea"
  pastilla: "#ffffff"
  foco: "#06717a"
  cartera1: "#0f363e"
  cartera1-a: "#0f363e"
  cartera1-b: "#2f5058"
  cartera1-t: "#ffffff"
  cartera2: "#2c656b"
  cartera2-a: "#2c656b"
  cartera2-b: "#3f7176"
  cartera2-t: "#ffffff"
  cartera3: "#9e7a39"
  cartera3-a: "#d4b683"
  cartera3-b: "#e3ceab"
  cartera3-t: "#0f363e"
  cartera4: "#604256"
  cartera4-a: "#604256"
  cartera4-b: "#6b5061"
  cartera4-t: "#ffffff"
  cartera5: "#4e6582"
  cartera5-a: "#4e6582"
  cartera5-b: "#5d728d"
  cartera5-t: "#ffffff"
  sincartera: "#5e7072"
  sincartera-a: "#d1d7d8"
  sincartera-b: "#dee4e5"
  sincartera-t: "#0f363e"
  cantidad: "#0e7f7c"
  serie1: "#4a8a22"
  serie2: "#7650c9"
  serie3: "#c23a86"
  serie4: "#34393a"
  serie5: "#919697"
typography:
  display:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "28px"
    fontWeight: 700
  headline:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 700
  title:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "18px"
    fontWeight: 700
  cifra:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "52px"
    fontWeight: 700
  body:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 400
  label:
    fontFamily: "Bricolage Grotesque, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 500
rounded:
  panel: "8px"
  control: "6px"
  celda: "4px"
spacing:
  pantalla: "16px"
  bloque: "10px"
components:
  button-primary:
    backgroundColor: "{colors.acento}"
    textColor: "{colors.sobre-acento}"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 14px"
  button-secondary:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    border: "1px, tinta al 16 %"
    rounded: "{rounded.control}"
    height: "36px"
    padding: "0 14px"
  tarjeta:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.texto}"
    rounded: "{rounded.panel}"
    padding: "18px"
  hoja:
    backgroundColor: "{colors.panel}"
    rounded: "{rounded.panel}"
    border: "1px, borde, también entre sus paneles"
---

# Design System: Terminal de fondos

<!-- impeccable:design-map -->
Name: Terminal de fondos
Paleta: tinta petróleo sobre suelo gris verdoso muy claro; cartera1 tinta, cartera2 petróleo, cartera3 arena, cartera4 ciruela, cartera5 azul grisáceo; sube en azul, baja en teja. La pantalla actual va en una píldora de tinta.
North Star: "Relieve" (la misma línea que la app de Finanzas: cada cartera es un panel de color liso con su cifra y su gráfico en relieve; lo demás, fondos incluidos, blanco y tinta, en una sola hoja por pantalla, dividida por líneas finas)
Fonts: Bricolage Grotesque para todo (`web/src/fuentes/`, servida por la propia web), con números tabulares; títulos y cifras en 700, la negrita más fuerte
Type scale: 12,5 (notas, rótulos) · 14 (tablas) · 15 (texto) · 18 (títulos de bloque) · 22 (título de pantalla, el mismo en todas, y cifras medianas) · 28 (portada de entrada y lo ganado en Cartera y Ficha) · 52 (lo ganado por cada cartera, solo en Inicio); son `text-xs` … `text-3xl` en `estilos.css`, nada por debajo de 12 px ni tamaños sueltos en px (lo comprueba `estilos.test.ts`; el informe A4 va en puntos).
Radius: `rounded-panel` (8 px) en paneles, `rounded-control` (6 px) en botones, campos y selectores, `rounded-celda` (4 px) en notas y celdas teñidas; píldora solo en el menú, los puntos de estado y las barras de progreso (lo comprueba `estilos.test.ts`). Las barras y columnas que miden algo desde un eje, rectas. Los paneles de una pantalla van pegados en una `hoja`, con una línea de 1 px entre ellos; lo que queda fuera (las carteras en Inicio, la tabla y la ficha del Screener y de Seguimiento), a 10 px.
Tema oscuro (`data-tema="oscuro"`): fondo #0d181b, panel #192528, borde #303d40, regla #505e61, texto #e8eef0, suave #a8b7bb, acento #e8eef0, sobre-acento #0f363e, sube #80bde4, baja #ea906d, aviso #f2c94c, gris #6c7a7e, cabecera #0d181b, sobre-cabecera #e8eef0, once #e8eef0, sobre-once #0f363e, tuyo #243033, tinte-sube #233e4f, tinte-baja #4f3328, tinte-sube-fuerte #2f658a, tinte-baja-fuerte #87472f, segmento #2f3c3f, pastilla #4a5a5f, foco #59bcc7, cartera1 #cee2e7, cartera2 #5c9fa6, cartera3 #daac5b, cartera4 #9e7991, cartera5 #90add3, sincartera #93a1a5, sincartera-a #3b484b, sincartera-b #4b585b, sincartera-t #ffffff, cantidad #3c9d9a, serie1 #6aa83c, serie2 #9275e6, serie3 #dd5a9e, serie4 #bfc5c6, serie5 #6a7070, cartera1-a #1a3f48, cartera1-b #36575f, cartera3-a #caac7a, cartera3-b #dbc49f.
Don't:
- Don't usar un color de cartera para otra cosa: el color dice de qué cartera es. La acción principal y la pantalla actual van en tinta (`acento`).
- Don't usar el azul de «sube» o el teja de «baja» como decoración, ni el color como única señal (siempre con signo, ▲ ▼ o «más / menos»).
- Don't poner más sombra que `flota`, en lo que se abre encima; un `panel` solo lleva un filo tenue. Nada de cristal difuminado. El único degradado es el relleno de `Relieve`, que se desvanece hacia abajo.
- Don't dejar tarjetas sueltas: los paneles (`Tarjeta`) de una pantalla o pestaña van dentro de una `hoja` (`estilos.css`), que es la rejilla que los coloca y admite otra dentro. Excepción: las carteras de Inicio, separadas, porque se comparan entre sí.
- Don't repetir una cifra: si el titular la da, el gráfico no la escribe otra vez al final de la línea (`finAparte` en `Relieve`).
- Don't poner filos de color en un panel: de qué cartera es lo dicen `MiniTarjeta` y la línea del gráfico.
- Don't meter un panel dentro de otro: dentro de un panel, los apartados se separan con una línea `borde`.
- Don't poner rótulos encima de un título ni mayúsculas forzadas: minúscula de frase, en seminegrita.
- Don't convertir la pantalla en un artefacto: navegación, filtros y tablas siguen siendo controles web normales.
Do:
- Do usar `TarjetaCartera` (`componentes/`) para el panel de color, que es solo de las carteras; un fondo va en un `panel` blanco, con el color en su cuadradito y en la línea del gráfico. Y `MiniTarjeta` (el cuadradito) delante de un nombre, con la tinta de `tintas()` (`web/src/calculo/jornada.ts`). Un fondo lleva la de la cartera donde más pesa; si no está en ninguna, `sincartera` (gris).
- Do dibujar el gráfico de un panel de color con `Relieve` (relleno `-b` que se desvanece, línea `-t` de 2,25 px, la referencia más fina y tenue, con sus cifras al final de la línea; en Inicio, junto a la cifra grande); en la de un fondo, el mismo `Relieve` con `claro`; en los demás, `Grafico`, con lo tuyo a 2,25 px en su tinta y la referencia fina en gris.
- Do enseñar la nota con `CajaNota`: casilla azul (`tinte-sube`) desde 75, gris (`segmento`) desde 50 y teja (`tinte-baja`) por debajo.
- Do enseñar el percentil con un solo lenguaje (`Percentil`): «▲ pNN» sobre `tinte-sube` en el mejor cuarto (≥ 75), «▼ pNN» sobre `tinte-baja` en el peor (< 25), «pNN» sin fondo en medio. Las barras (`barraPercentil`), en gris en medio.
- Do pintar las cantidades (exposición, tipo de activo, solapes, correlaciones) en petróleo `cantidad` (no en azul, que es lo que sube) mezclado con el panel, más fuerte cuanto más pesan; otros colores solo si distinguen algo: sectores (cíclico `serie2`, sensible `cantidad`, defensivo `serie3`) y calidad de los bonos (grado de inversión en petróleo, alto rendimiento en `serie2`). El gris, para la referencia y el contexto.
- Do comparar cosas que no son carteras con `serie1` (verde), `serie2` (violeta) y `serie3` (rosa): tonos que no lleva ninguna cartera (lo comprueba `estilos.test.ts`).
- Do usar `pestanas` + `pestana` (`estilos.css`) para las secciones de una pantalla: texto sobre el suelo, la elegida subrayada en tinta. Para plazos, desgloses y grupos, `casillas` + `pestana`: un carril gris con lo elegido en una pastilla blanca (`pastilla`); dentro de un panel de color, con la clase `sobre`. Los plazos, con todas sus letras («3 años»), salvo en cabeceras de tabla y marcas.
- Do teñir solo los extremos y con una única escala, `tinte` (`calculo/formato.ts`): azul a mejor, teja a peor, sin grados. El mejor y el peor cuarto de la categoría (`tintePercentil`), y en las métricas del Screener y de Seguimiento un tono más intenso en el mejor y el peor 10 % (`tinteMetrica`), porque ahí la celda no dice el percentil; entre pocas cosas comparadas, la mejor y la peor (`extremos`). Una rentabilidad no se tiñe por ser positiva o negativa: ya lleva su signo.
- Do poner el tinte en el `style` del `td`: `estilos.css` las recorta en una casilla redondeada con aire alrededor. Fuera de una tabla, `rounded-celda`.
- Do dejar el menú, en el móvil, en la barra que flota abajo (`App.tsx`); lo que se fije al pie o abra un desplegable le deja sitio.
- Do responder al pulsar: botones y pestañas cambian de tono (`:active`), y con el dedo miden 44 px de alto.
- Do abrir en el móvil el detalle de lo que se toca en una lista con `PanelInferior` (sube desde abajo, como mucho el 85 % del alto), sin mover la lista; en pantallas mayores, al lado o bajo la fila.
- Do dejar fija la columna del nombre en una tabla que se desliza de lado, con el fondo opaco de su fila; en la de fondos, además, `desliza` la desvanece a la derecha mientras quedan columnas.
- Do confirmar con `avisar()` (`datos/aviso.ts`, lo pinta `Toast`) y su «Deshacer» lo que se puede devolver tal como estaba (dejar de seguir, archivar); `confirm()`, solo antes de borrar para siempre o de cambiar la composición de una cartera.
- Do enseñar cada filtro puesto en su pastilla con aspa (`filtrosPuestos` en `calculo/screener.ts`), no en el botón que lo abre.
- Do usar `Combobox` para elegir de una lista larga (los índices); con pocas opciones, un `select`.
- Do marcar los enlaces con subrayado (siempre dentro de un texto; al pasar el ratón en nombres y menús): la tinta de la acción es la del texto.
- Do hacer que Inicio quepa entero en una pantalla de portátil (1440 × 720 útiles, con tres carteras y sin alarmas); si sobra alto, los gráficos crecen.
- Do dejar la leyenda de los colores en la barra de estado (▲ mejor, ▼ peor; «Ayuda» la explica) y no repetirla en cada tabla; las marcas propias de una, en su «Leyenda». El `title` solo repite.
- Do usar los iconos de `Icono` (`componentes/`), todos con el mismo trazo; ningún símbolo de texto como icono, salvo ▲ y ▼, que dicen si algo sube o baja (lo comprueba `estilos.test.ts`).
- Do separar los datos de una línea con espacio (`gap`) o comas, no con «·».
- Do sacar puesto y movimiento de la nota guardada (`nota_semanal`), y tachar con su fecha un dato que no es de esta semana.
- Do cambiar los colores de los controles en 80 ms lineales.
- Do dibujar los gráficos con `estiloGrafico()` (`componentes/echarts.ts`): rejilla tenue, ejes sin línea ni marcas, textos a 12 px.
- Do mantener los dos temas: cada color es un token con su valor oscuro; texto ≥ 4,5:1.
Map: web/src/calculo/jornada.ts
