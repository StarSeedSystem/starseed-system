// src/lib/creacion/escenas-guiadas.ts
// Escenas guiadas (REP-mengto-skills): técnicas para que Astraura construya efectos, escenas 3D y prototipos de juego.
// Métodos inspirados en MengTo/Skills (MIT, © 2026 Meng To), redactados aquí en español: no se copia su código ni se
// descargan sus instrucciones, así que ningún texto de terceros llega al modelo sin revisar. Quien elige una técnica en el
// Centro de Creación abre el chat con la petición escrita; Astraura responde con una página que corre en el marco aislado
// del chat (`code-runtime.ts`) al pulsar «Ejecutar». Sin red ni estado: solo `leerAparato` mira el navegador.

import type { SkillCapability } from "@/ai/astraura/skills";

/** `3d` = Three.js si el aparato puede · `2d` = basta el lienzo del navegador · `texto` = documento, sin página. */
export type MedioEscena = "3d" | "2d" | "texto";
export interface EscenaGuiada { readonly id: string; readonly nombre: string; readonly medio: MedioEscena; readonly metodo: string }
export interface Aparato { readonly webgl2: boolean; readonly descargas: boolean; readonly tactil: boolean; readonly calma: boolean }

/** Versión fija: la misma que usa el OS. Solo se pide cuando la persona pulsa «Ejecutar». */
export const URL_THREE = "https://cdn.jsdelivr.net/npm/three@0.182.0/build/three.module.min.js";
export const PESO_THREE = "0,7 MB";
export const REPO_ESCENAS = "https://github.com/MengTo/Skills";
const PARAMETRO = "escena";

export const ESCENAS_GUIADAS: readonly EscenaGuiada[] = [
  { id: "disolver-particulas", nombre: "Disolver un objeto 3D en partículas", medio: "3d", metodo:
    "Un objeto que se deshace en granos donde lo toca el puntero y se recompone al salir. Reparte los granos por área de triángulo sobre la malla original. Sólido y granos usan el mismo umbral de erosión, medido en la posición de reposo, para que no haya huecos ni doble superficie. Detecta siempre contra la malla intacta. Multiplica cada desvío por la exposición, así los granos vuelven exactamente a su sitio; que se abra más rápido de lo que se cierra." },
  { id: "lluvia-controles", nombre: "Lluvia sobre botones y controles", medio: "2d", metodo:
    "Lluvia que choca con los botones, se acumula en el borde, resbala y cae. Mide la posición real de cada control y vuelve a medirla al cambiar el tamaño. Cada trazo termina en su punto de impacto y ese impacto alimenta la gota que escurre: nada de salpicaduras al azar. Ciclos de unos 2 segundos desfasados entre sí. El agua nunca tapa el texto y los botones se siguen pudiendo pulsar." },
  { id: "mapa-relieve", nombre: "Mapa de terreno interactivo con relieve", medio: "3d", metodo:
    "Un terreno con curvas de nivel y relieve. Define UNA función de altura con semilla y saca de ella tanto la malla como las curvas; marca más gruesa una de cada cinco. Resalta las curvas cerca del puntero. Al pulsar, una onda sale de ese punto, llega a la esquina más lejana en 1,5 segundos y todo vuelve a su sitio. Di que el terreno es inventado si no hay datos medidos." },
  { id: "jefe-juego", nombre: "Combate contra un jefe de juego", medio: "3d", metodo:
    "Un combate justo. Empieza por la respuesta del jugador a cada ataque: esquivar, bloquear o cortar. Cada ataque tiene aviso visible, momento en que fija la dirección, ventana de daño y recuperación en la que se le puede castigar. Simula a paso fijo y separa la lógica del dibujo. Cada golpe se resuelve una sola vez. La segunda fase cambia la respuesta correcta, no solo la velocidad. Incluye vida, derrota, victoria y reinicio." },
  { id: "mazmorra-procedural", nombre: "Mazmorra procedural para un juego", medio: "3d", metodo:
    "Una mazmorra que se repite igual con la misma semilla. Primero las salas y sus conexiones: entrada, salida, un bucle útil y un desvío con premio; después se excava. Comprueba recorriendo las casillas que todo es alcanzable con el ancho del personaje y, si falla, prueba otra semilla. Suelo, paredes, minimapa y colisiones salen de la misma rejilla. Muestra la semilla y un botón para generar otra." },
  { id: "video-animacion", nombre: "De un vídeo a una animación jugable", medio: "3d", metodo:
    "Un movimiento de un vídeo convertido en varias acciones jugables. Pide los fotogramas clave o una descripción con tiempos; si no puedes ver el vídeo, dilo y no inventes lo que ocurre. Empareja los tiempos del vídeo con los del juego y fija antes el contacto y la recuperación. Construye un personaje articulado sencillo y calcula la pose desde el tiempo de la acción, nunca acumulando. Un botón y una tecla por acción." },
  { id: "habitacion-3d", nombre: "Habitación 3D interactiva", medio: "3d", metodo:
    "Una habitación que se recorre con la mirada y en la que se tocan cosas. Decide quién vive ahí y qué hace: eso elige los objetos. Trabaja en metros, con la cámara a la altura de los ojos desde la puerta. Cada zona de luz tiene una fuente visible. Al menos tres objetos responden al tocarlos y una pared tapa lo que queda detrás. Siempre hay una forma clara de volver a la vista inicial." },
  { id: "consola-retro", nombre: "Consola retro en 3D", medio: "3d", metodo:
    "Una consola antigua reconocible por su silueta, sin marcas ni logotipos reales. Trabaja en milímetros y escala el grupo. Cuerpo en dos piezas con junta, ranura, rejilla, mando con cruceta y botones hundidos, y cable que cae por su peso. El plástico está más pulido donde se toca y más oscuro en las juntas. La pantalla encendida es una textura dibujada en el momento." },
  { id: "inspeccionar-objeto", nombre: "Inspeccionar un objeto en 3D", medio: "3d", metodo:
    "Un objeto que se coge, se gira 360 grados y se devuelve a su sitio exacto. Cuida la parte de atrás y el canto tanto como el frente. Acércalo en unos 0,4 segundos y encuádralo según el lado más corto de la pantalla. Las luces se quedan fijas para que el brillo recorra la superficie al girar. Arrastrar y flechas giran, Inicio lo centra y Escape lo devuelve." },
  { id: "historial-proyecto", nombre: "Historial de un proyecto", medio: "texto", metodo:
    "El historial de un proyecto en orden: qué se pidió, qué se corrigió y por qué, con herramientas, materiales, licencias y enlaces. Usa solo lo que te dé la persona o lo que conste en esta conversación; lo que falte queda como «sin dato». Quita claves y datos personales antes de entregarlo." },
  { id: "guion-tutorial", nombre: "Guion de tutorial paso a paso", medio: "texto", metodo:
    "El plan de un tutorial a partir de un proyecto real: a quién ayuda, qué tendrá hecho al acabar y cinco capítulos con objetivo, pasos que se ven en pantalla, frase para decir, captura necesaria y duración. Empieza enseñando el resultado. Marca lo que aún no se ha probado." },
];

export function escenaGuiada(id: string | null | undefined): EscenaGuiada | undefined {
  return ESCENAS_GUIADAS.find((e) => e.id === id);
}
/** Dirección que abre el chat con la técnica escrita. */
export function rutaEscena(id: string): string {
  return `/agent/chat?${PARAMETRO}=${encodeURIComponent(id)}`;
}

/** Lo que este aparato puede mover. `descargas`: con red y con los CDN permitidos por la persona. */
export function leerAparato(cdnPermitido = true): Aparato {
  if (typeof window === "undefined") return { webgl2: false, descargas: false, tactil: false, calma: false };
  const cumple = (q: string) => window.matchMedia?.(q)?.matches === true;
  let webgl2 = false;
  try {
    const gl = document.createElement("canvas").getContext("webgl2");
    webgl2 = !!gl;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch { /* sin WebGL2 */ }
  return { webgl2, descargas: cdnPermitido && navigator.onLine !== false, tactil: cumple("(pointer: coarse)"), calma: cumple("(prefers-reduced-motion: reduce)") };
}

function comoConstruir(e: EscenaGuiada, a: Aparato): string {
  if (e.medio === "texto") return "Entrégalo como documento de texto en español, listo para guardar.";
  const con3d = e.medio === "3d" && a.webgl2 && a.descargas;
  const motivo = !a.webgl2 ? "este aparato no tiene gráficos 3D (WebGL2)" : "no hay conexión o las descargas están desactivadas";
  return [
    "Entrega UNA página completa en un solo bloque que empiece por ```html run, sin imágenes, sonidos ni servicios externos.",
    con3d
      ? `Usa Three.js solo desde ${URL_THREE} con import en un script de tipo module y sin complementos. Avisa antes del bloque de que al pulsar «Ejecutar» se descargan unos ${PESO_THREE}. Si falla la descarga o no hay WebGL2, la página muestra un aviso claro.`
      : `Usa solo el lienzo 2D del navegador, sin librerías ni descargas.${e.medio === "3d" ? ` Dibuja la profundidad en perspectiva o isométrica y dile a la persona el motivo (${motivo}) y que la versión 3D puede pedirla desde otro de sus aparatos.` : ""}`,
    a.tactil ? "Es una pantalla táctil: controles grandes, sin depender del teclado ni de pasar el puntero, y como mucho 8.000 partículas." : "Funciona con ratón, teclado y tacto; como mucho 30.000 partículas.",
    a.calma ? "La persona prefiere poco movimiento: empieza quieta y anima solo cuando lo pida." : "Respeta prefers-reduced-motion y pausa la animación si la página no se ve.",
  ].join(" ");
}

/** El mensaje que queda escrito en el chat: la persona lo completa o lo envía tal cual. */
export function peticionEscena(e: EscenaGuiada, a: Aparato): string {
  return `${e.nombre}.\nMi idea: (escríbela aquí; si lo dejas así, Astraura elige un ejemplo sencillo)\n\nMétodo: ${e.metodo}\n\nCómo construirla: ${comoConstruir(e, a)}`;
}
/** Lee `?escena=` de la dirección; `null` si no hay ninguna técnica conocida. */
export function peticionDesdeUrl(busqueda: string, aparato: () => Aparato): string | null {
  const e = escenaGuiada(new URLSearchParams(busqueda).get(PARAMETRO));
  return e ? peticionEscena(e, aparato()) : null;
}

/** Para que Astraura las ofrezca también cuando se lo piden hablando. Se activa con la ficha de la Biblioteca. */
export const CAPACIDAD_ESCENAS: SkillCapability = {
  id: "escenas-guiadas",
  label: "Escenas guiadas (efectos, 3D y juegos)",
  systemPrompt:
    "Puedes construir escenas interactivas, efectos visuales y prototipos de juego que se ejecutan en el propio chat: una página completa en un bloque que empiece por ```html run, sin servicios externos. " +
    `Para 3D usa Three.js solo desde ${URL_THREE} (unos ${PESO_THREE}, se descarga al pulsar «Ejecutar»: avísalo) y muestra un aviso si no hay WebGL2. ` +
    `En el Centro de Creación hay métodos preparados; recomiéndalos por su nombre cuando encajen: ${ESCENAS_GUIADAS.map((e) => e.nombre).join("; ")}. No digas que una escena funciona si nadie la ha ejecutado.`,
  routing: {},
  packageIds: ["lib-mengto-skills", "proto-mengto-skills"],
};
