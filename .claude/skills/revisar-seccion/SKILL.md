---
name: revisar-seccion
description: Revisa y rediseña una sección, pestaña o tarjeta de la Terminal de fondos (Inicio, Screener, Seguimiento, Comparar, Mercado, Ficha, Cartera, Planes, Simular, Revisión, Ajustes o su versión móvil) por fases - crítica con los datos reales, alternativas dibujadas, elección, implementación y comparación con lo publicado. Úsala siempre que pidan revisar, criticar, compactar, reordenar o rediseñar una pantalla o tarjeta, pidan alternativas o propuestas de diseño, o digan «la siguiente sección», aunque no nombren la skill.
---

# Revisar una sección de la app

Se trabaja **una sección cada vez** y por fases. Xabier decide mirando: en cada parada enseña imágenes, recomienda una opción y espera.
Si la petición entra a mitad del proceso («compacta esta tarjeta», «me gusta la 2»), empieza en la fase que toque.
Si no dice qué sección, propón la siguiente en este orden: Inicio, Cartera, Ficha, Screener, Seguimiento, Comparar, Mercado, Revisión, Simular, Planes, Ajustes. Una pantalla con pestañas (Ficha, Cartera, Comparar) se revisa pestaña a pestaña.

Antes de empezar lee `CLAUDE.md`, `PRODUCT.md` y `DESIGN.md`, y mira si hay una rama o un pull request de diseño abierto: el trabajo sigue ahí. Haz `git fetch`, porque puede haber otra sesión subiendo cambios.

## Herramienta

`scripts/capturar.js` compila la web en una carpeta temporal, la sirve, entra con una sesión inventada, responde en lugar de Supabase con los datos que le des, hace las capturas y mide. No llama a la base ni guarda nada. `<tmp>` es la carpeta temporal de la sesión, fuera del repositorio.

**Datos reales** (una vez por sesión): pasa `scripts/datos.sql` con la herramienta `execute_sql` de Supabase (proyecto `ugobxrjfxzyrcbuxgefz`; solo lee). El resultado es grande y la herramienta lo guarda en un fichero: cópialo tal cual a `<tmp>/datos/`, sin leerlo. El Screener y Mercado llevan su propia consulta, al final del mismo fichero.

Desde la raíz del repositorio, con `npm ci` hecho en `web/`:

```bash
node .claude/skills/revisar-seccion/scripts/capturar.js --out <tmp>/antes --rutas "inicio cartera/7" --datos <tmp>/datos
```

- `--rutas`: lo que va detrás de `#/`, separado por espacios: `inicio`, `screener`, `seguimiento`, `mercado`, `revision`, `ajustes`, `plan`, `cartera/N`, `simular/N`, `fondo/ISIN`, `comparar/ISIN,ISIN`.
- `--anchos 1280,960,390` (por defecto; 390 es el móvil) y `--oscuro`.
- `--web <carpeta>`: otra copia de la web, para comparar con `main`: `git archive origin/main web | tar -x -C <tmp>/main` y `ln -s "$PWD/web/node_modules" <tmp>/main/web/node_modules`.
- `--html a.html,b.html`: captura dibujos a 2x en vez de la app. Dentro, `<html data-tema="claro">` y `<link rel="stylesheet" href="/src/estilos.css">` traen los colores y la letra de verdad (de Tailwind, solo las clases que ya usa la app; lo demás, con `style`).

Por cada captura escribe alto de página, dónde empiezan los datos, palabras, cifras, paneles con su sitio y tamaño, desbordes y errores. Si acaba con «SIN DATOS», a esa pantalla le faltan esas tablas o funciones (`rpc_…`): añádelas a la consulta antes de criticar un hueco que en la web no existe. Las pestañas no tienen ruta propia: para capturar otra que no sea la primera, amplía el script con un clic.

## 1. Crítica

Captura la sección con sus datos, mira las imágenes y lee el código de la pantalla (`web/src/pantallas/`). Con datos reales hay nombres largos, fondos sin nota y categorías con pocos fondos, que lo inventado esconde.

Responde a esto, con cifras medidas:

- ¿Qué decisión ayuda a tomar aquí (elegir un fondo, cambiar un peso, revisar algo)? ¿Se contesta sin desplazarse?
- ¿La cifra principal es la que más pesa? ¿Qué compite con ella?
- ¿Qué se repite dentro de la pantalla o en otra? ¿Qué se podría plegar o quitar?
- ¿Qué está desfasado, falta o engaña (precio viejo, clase de reparto, sin referencia, menos de 3 años)? ¿Se ve?
- ¿Qué hueco sobra y qué texto explica algo que la pantalla debería dejar claro?

Da una conclusión propia y pocos problemas, ordenados por importancia. Di también lo que funciona y no hay que tocar.

## 2. Alternativas

Dibuja **tres** (o las que pida), distintas de verdad en la disposición o en la forma de ver el dato, no en colores. Mantén el estilo ya elegido, que está en `DESIGN.md`.

- Dibujos en HTML a su tamaño real, en `<tmp>`, con los datos reales que ya has bajado: `PRODUCT.md` pide no inventar fondos, cifras ni rentabilidades en las maquetas.
- Si el estado de hoy es distinto del ideal (sin carteras, lista vacía, fondo sin nota), enseña los dos.
- Mira cada imagen antes de enviarla: textos pisados, desbordes, contraste.

Envía las imágenes y una tabla corta: cómo se lee, a favor, en contra y alto frente al de ahora. Recomienda una y termina preguntando cuál. **No toques la app todavía.** Si le gustan dos, intenta juntar lo mejor de ambas en una.

## 3. Implementación

Al elegir, llévala a la app en una rama:

1. Reutiliza lo que hay (`web/src/calculo/`, `web/src/componentes/`, los tokens de `estilos.css`). La misma cifra sale siempre del mismo sitio: la tabla `metrica` o el cálculo de carteras.
2. Actualiza las pruebas que describan lo cambiado, y `DESIGN.md` o `CLAUDE.md` solo si dejan de ser ciertos.
3. A la vez: pruebas con el subagente `verificador` (solo la web, si no has tocado Python), capturas en los tres anchos y capturas con `--oscuro`.
4. Mira las capturas y corrige antes de subir.

Cuenta qué cambia, con el alto de antes y de ahora, y qué se ha perdido por el camino. Después ajusta con lo que diga; suele haber dos o tres vueltas.

## 4. Comparación final

Cuando dé la sección por buena, compárala con la publicada (`main`) con los mismos datos, lado a lado. Sé crítico también con lo tuyo: busca datos que ya no estén, órdenes que no cumplan lo que dice el título y avisos que no digan qué pasa. Propón arreglos y deja que decida: puede preferir dejarlo así.

Pregunta entonces si lo publicas en `main` y si pasáis a la siguiente sección.

## Lo que ya sabemos que quiere

- **Poca altura:** los datos empiezan cuanto antes. Títulos, fechas, avisos y selectores comparten fila.
- **Listas con un número fijo de filas**; la lista completa, al pulsar.
- **Cifras antes que frases:** una fila de resultados en vez de texto.
- **Gráficos anchos y legibles.** Compactar quitando filas de texto, no estrechando los gráficos.
- Paneles vecinos a la misma altura, sin huecos.

## Cuidado con

- **El repositorio es público:** datos, capturas y dibujos van a la carpeta temporal, nunca al repositorio, al pull request ni a un servicio externo. Tampoco nombres ni ISIN de sus fondos en commits. Bórralos al acabar.
- **No publicar sin que lo diga:** lo que llega a `main` se publica solo.
- **El móvil es la misma web** y también se edita desde él: todo cambio se mira a 390 px.
