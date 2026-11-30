# Producción StarSeed · proyectos ordenados, fichas vivas y capa personal (PRO1130)

**Fecha:** 2026-11-30 · **Pedido de Maggasukha (chat de producción):** «una categorización bien ordenada y acomodada
visualmente de cada proyecto, cada uno con folders y archivos de todo tipo de contextos de diseño, producción y
desarrollo audiovisual, en Drive y en la Maggabox como capa personal usable desde cualquier medio, vinculada a
MetaGenesis y al canal de diseño; y que las síntesis expliquen cada proyecto en detalle: estado, lo que sigue,
opciones y variaciones, y pasos ordenados con objetivos y propósitos para resultados súper profesionales».

**Relación:** completa `canal-diseno-1130.md` (CAN1130: mensajero, casos y resumen del día) y
`higgsfield-cuenta-produccion-1129.md` (HGF1129: paquete de producción, guardia y cuenta @maggasukha). Ninguna regla
de esos contratos cambia.

## 1. Lo que ya existe (provisional, hecho por la dirección el 30-11)

| Pieza | Dónde | Qué es |
|---|---|---|
| Estructura en Drive | «Pláticas y videos › Producción StarSeed» (`1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY`) | 7 categorías, 12 proyectos «#NN · nombre» y 10 etapas por proyecto |
| Mapa de ids | A1 `~/.starseed/canal/estructura.json` | raíz, categorías, proyectos y etapas → id de Drive |
| Casos | A1 `~/.starseed/canal/expedientes.json` | 12 casos con fase 0–5, estado, hay/falta, historial, `categoria`, `drive`, `maggabox`, `higgsfield`, `ficha`, `guion` e `indice` |
| Capa personal | Maggabox `~/StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/` | El mismo árbol (134 carpetas), `capa.json`, `LEEME.md`, las fichas en `.md`, los guiones de #4 y #5, el mapa y el máster de la intro en #01/08 |
| Fichas | A1 `~/.starseed/canal/{fichas.py, fichas_datos.py, md_html.py, publicar_fichas.py, mapa.py}` | Ficha y plan por proyecto como Google Doc en «00 Ficha y plan», reescrito en el mismo Doc; índice y mapa en «0 · Índice y tablero» |

**Taxonomía (fuente de verdad: `estructura.json`):**
- **0 · Índice y tablero**
- **1 · Películas y ensayos:** #3, #4, #6, #7
- **2 · Explicativos del OS y la marca:** #2, #5, #12
- **3 · Redes y piezas cortas:** #8, #11
- **4 · Identidad y personajes:** #1, #9
- **5 · Alcance y comunidad:** #10
- **6 · Banco de ideas**

**Etapas de cada proyecto:** 00 Ficha y plan · 01 Guion · 02 Storyboard · 03 Plan de escenas · 04 Bocetos Blender ·
05 Referencias · 06 Assets (texturas, HDRI, audio, tipografías) · 07 Higgsfield · 08 Montaje y finales ·
09 Publicación y difusión. El alcance (#10) tiene sus propias etapas: 00 Ficha y plan · 01 Investigación del canal ·
02 Mensajes · 03 Respuestas y seguimiento.

**Regla de almacén:**
- **Drive** guarda lo ligero: documentos, guiones, storyboards en PDF o imagen, enlaces y previsualizaciones de ≤ 25 MB.
- **La Maggabox** guarda lo pesado: `.blend`, renders, EXR, WAV, másteres, texturas y HDRI de Poly Haven.
- Las dos llevan el mismo árbol. En Drive, cada etapa con pesados tiene un `pesados.md` con la lista (nombre, tamaño, sha256 y ruta en la Maggabox).

## 2. Ficha y plan (formato fijo)

1. Cabecera: categoría, tipo, fecha, **estado** (✅ / 🟡 / 🔄 / ⏸), **fase** y barra de 6 fases, **siguiente paso**.
2. Qué es y para qué: propósito, objetivo, público, idea fuerza, registro visual de la Matriz y formatos.
3. Lo que ya está hecho, con enlaces.
4. En producción ahora.
5. Te toca decidir, con la respuesta exacta para el chat («#n sí», «#n cambios: …», «#10 aprobar A»).
6. Plan paso a paso, en tabla: paso, para qué, resultado esperado, herramienta, quién lo hace y quién decide.
7. Opciones y variaciones por faceta: guion, imagen, sonido, formato y difusión.
8. Higgsfield: solo propuestas, con modelo y créditos estimados; nada se genera sin el «sí».
9. Criterios de calidad, como lista de comprobación (los comunes están en `fichas_datos.CALIDAD`).
10. Archivos y enlaces: carpeta, etapas, ruta en la Maggabox, proyecto de Higgsfield y origen.

Se sube como **HTML** (`md_html.drive_doc_html`). El import de `text/markdown` de Drive deja literal el contenido de las
celdas de las tablas y rompe los emojis de 4 bytes; por eso los caracteres fuera del BMP van como entidad.

## 3. Lo que tiene que hacer MetaGenesis

### PRO1130A · Taxonomía en el paquete de producción y «crear proyecto»

- `paquete_produccion.py` (HGF1129E) adopta las 10 etapas y las categorías de `estructura.json`, que se migra a
  `~/.starseed/produccion/estructura.json`, con un enlace simbólico en la ruta vieja.
- La ruta de la Maggabox pasa de `StarSeed-almacen/pesados/produccion/<clave>` a
  `StarSeed-almacen/capas_privadas/maggasukha/produccion-starseed/<categoría>/<#NN · nombre>/<etapa>`. Los archivos ya
  guardados en la ruta vieja se mueven a la nueva y la ruta vieja queda como enlace.
- `crear_proyecto(nombre, tipo, categoria, origen)` hace de una vez:
  1. el número de caso;
  2. el árbol en Drive y en la Maggabox;
  3. el vínculo con su proyecto de Higgsfield (crearlo no gasta créditos);
  4. la ficha inicial;
  5. la tarjeta 🎬 en el canal.
- Se dispara cuando Maggasukha aprueba una idea del banco o pide un vídeo nuevo.
- Las pruebas van sin red: con Drive, la Maggabox y Telegram falsos.

### PRO1130B · Fichas vivas en el repo

- `fichas.py`, `md_html.py`, `publicar_fichas.py` y `mapa.py` pasan a `scripts/puente/produccion_fichas.py`, con su prueba.
- El contenido editorial de cada ficha sale de `fichas_datos.py` a `~/.starseed/produccion/fichas/NN.json`, con los
  mismos campos, y se siembra desde el archivo actual.
- Cada cambio de un caso reescribe su Doc en el mismo id: estado, fase, hay/falta e historial (el historial va en una
  sección «Historial» al final).
- El mapa PNG se actualiza en el mismo archivo de Drive, por PATCH de media sobre `indice.mapa_id`, y lo mismo el índice.

### PRO1130C · La síntesis explica cada proyecto en detalle

- **Cada día**, para cada caso que cambió, se actualiza la ficha: lo hecho y el siguiente paso.
- **Inmersión rotativa:** un proyecto al día, empezando por el que lleva más tiempo sin revisar y saltando los ✅.
  Escribe en su ficha una sección «Análisis del 〈fecha〉» con:
  - el estado real comparado con el plan;
  - riesgos;
  - los 3 pasos siguientes con objetivo y resultado;
  - opciones y variaciones nuevas por faceta;
  - una propuesta concreta para el criterio de calidad más débil.
- Lo que ya está en el banco de ideas o en la ficha **no se vuelve a proponer** (deduplicación por hash del texto
  normalizado).
- **Al chat** solo va la tarjeta corta del resumen del día (CAN1130, ≤ 600 caracteres) con el botón «📄 Ficha de #n».
- Modelos gratuitos o NotebookLM. Si no hay modelo, la ficha se actualiza solo con los hechos y la tarjeta lo dice
  en una línea.

### PRO1130D · Sincronización Maggabox ↔ Drive

- Corre en un nodo con acceso a la Maggabox por la LAN (hoy, la Mac, con la clave de `mb.sh`). Las escrituras en
  Drive pasan por el A1, que tiene el token: **no se copian credenciales entre nodos**.
- **Cada hora:**
  1. Copia las fichas `.md` del A1 a «00 Ficha y plan» de la Maggabox.
  2. Recorre la capa personal y crea o actualiza `pesados.md` en la etapa correspondiente de Drive.
  3. Lo ligero que aparezca en la Maggabox (≤ 25 MB y de tipo documento o imagen) se sube a Drive.
- Nunca borra nada: si algo desaparece, lo marca como «ausente desde 〈fecha〉».

### PRO1130E · La capa personal en la Biblioteca de StarSeed OS

- En la Biblioteca de la cuenta aparece «Producción StarSeed»: categorías → proyectos → etapas, con el estado y la
  fase de cada caso, y los botones «Ficha», «Carpeta en Drive» y «Abrir en mi neurona».
- **Local primero:** el índice (`capa.json` más un resumen de los casos sin datos privados) lo sirve la neurona del
  dueño (la Maggabox) por la malla.
- Si la neurona no responde, se muestran solo los enlaces de Drive. **Nada de esto va a Supabase.**
- Antes de escribir, el agente estudia cómo lista contenido la Biblioteca (`/library`) y cómo habla el OS con una
  neurona (`/malla`, `/instalar`).
- Lo que todavía no existe va con el rótulo «en desarrollo».

## 4. Reglas que no cambian

- Nada se publica, envía ni genera en Higgsfield sin la palabra de Maggasukha.
- Su nombre civil no aparece en material oficial ni en el repo.
- Las credenciales viven solo en los archivos privados (600) de cada nodo.
- Las pruebas no usan red. No se hace push ni deploy sin su palabra.
