# Estilos de los widgets y su radar (EST1222W)

> Encargo de Maggasukha (22-12): estilos y temas variados para cada widget predeterminado, ampliables desde la Librería o con la IA de Astraura; y
> el radar de los widgets con lo nuevo del radar de Señales, con opción de ocultarlo y dejar la lista.

## 1. Un estilo es un dato
`EstiloWidget` (`src/lib/widgets/estilos/modelo.ts`) es un objeto de vocabulario cerrado: tono, fondo, acentos, opacidad, desenfoque, forma, borde,
sombra, textura, letra, movimiento, piel del radar y diseño interior sugerido por tipo. No lleva CSS, HTML, código ni direcciones. Todo lo que entra
de fuera (archivo, Librería, Biblioteca, IA, otro dispositivo) pasa por `normalizarEstilo`, que descarta lo desconocido y oscurece o aclara el fondo hasta un contraste de 4,5.

- **De fábrica:** 28 en `catalogo.ts`, en cinco familias (claros, naturaleza, creativos, sobrios, cósmicos).
- **Propios:** `almacen.ts`, clave `starseed.widgets.estilos.v1` (hasta 60), sincronizada con la cuenta.
- **Diseños interiores propios** (`DISENOS_POR_TIPO`, `src/components/widgets-estilos/disenos/`): reloj, clima, tareas, eventos, accesos, actividad, avisos, estado del sistema y notas. `"siempre"` = el original.
- **Composiciones generales** (`COMPOSICIONES`, clave `TODOS` de `disenos`): titular, lomo, pestaña, medallón, banda, pie, consola y discreto. Mueven y visten la cabecera de cualquier widget (`cabecera-compuesta.tsx`) y dan trato a sus listas. Entran por las tres cabeceras del tablero: `CabeceraMarco`, `EncabezadoE` y `CabeceraClima` (clima, cosmos y datos oficiales). Un widget nuevo que use una de las tres ya las tiene.
- **Qué manda:** lo elegido en el widget › el diseño propio que sugiere el estilo › su composición general › el original.
- **Sin título de fábrica** (calculadora, lanzador, respuesta viva, Protomolécula): la composición solo sale si se elige en ese widget (`CabeceraPrestada`); ningún estilo se la impone.
- **Tamaños:** en micro no hay composición. Música, radio, Audiomorphic e inmersivo solo enseñan cabecera en grande, así que en pequeño la composición no se nota. En dos columnas el lomo pasa a pestaña y el pie a titular.

## 2. Dónde se guarda la elección
Manda lo más concreto: `widget.settings.estiloId` › `AppearanceConfig.estilos.widgets.porTipo[TIPO]` › `estilos.widgets.porDefecto` › diseño de siempre.
**De fábrica no hay ninguno puesto: nadie ve cambiar su tablero.**

## 3. Quién pinta
`MarcoEstilo` envuelve el widget en `widget-registry`. En tono claro invierte el contenido, porque está hecho para fondo oscuro; por eso:
- lo que deba verse tal cual (fotos, iconos del clima) lleva `data-tal-cual` (`"sombra"` si además necesita contorno);
- los acentos que se usan dentro salen de `pintarEstilo(...).dentro`, ya girados.
Las animaciones son solo de transformación y opacidad, y se apagan con ahorro de rendimiento o movimiento reducido.

## 4. Ventana «Estilos de widget»
`EstudioEstilos`: Elegir · Personalizar · Crear con Astraura · Librería, con vista previa del widget real. Se abre desde los ajustes del widget, el
editor del tablero y Apariencia. Alcance: este widget, todos los de su tipo o todo el tablero.
- **Astraura** (`ia.ts`): tres propuestas por petición, solo con IA gratuita o local, 10 por hora. Sin IA, «Variar sin IA».
- **Compartir:** publicar en la Librería (categoría `estilos-widget`), guardar en la Biblioteca o exportar un archivo (`paquete.ts`).
- **Por voz o chat:** herramienta `estilo_widget`.
- **Para otros módulos:** `empaquetarEstilosPropios(ids)` e `instalarEstilos(piezas)`.

## 5. El radar de los widgets
`ZonaRadar` (`src/components/widgets-estilos/radar/`) lo usan «Radar de internet» y «Radar Mesh». Toma las posiciones de `colocarAparatos` y
`useContextoRadar` (RAD1222): una marca por aparato, distancia medida cuando la hay y «sin medir» cuando no. Seis dibujos: Señales, sonar, constelación,
topográfico, mínimo y flor de la vida. Los nombres que se taparían no se pintan; salen al elegir el aparato y siempre están en la lista.
«Solo lista» guarda `settings.radarOculto` en ese widget; si no se ha tocado, sigue la preferencia común de los mapas (`ocultarRadar`).

## 6. Pendiente
- Probar en una cuenta y aparatos reales, y la creación con Astraura contra un modelo real.
- El widget de Astraura lleva sus diseños aparte (WAS1222A).
