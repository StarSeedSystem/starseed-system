/**
 * Acciones del menú único de selección de texto (SEL1128).
 *
 * Aquí vive la LÓGICA pura (qué acciones salen según el contexto, el título que se guarda,
 * el texto citado a Astraura, la ruta de búsqueda y la colocación del menú). El menú
 * (`components/seleccion/menu-seleccion-sistema.tsx`) solo pinta y ejecuta. Sin DOM.
 */

export type IdAccionSeleccion =
  | "copiar"
  | "cortar"
  | "pegar"
  | "seleccionar-todo"
  | "biblioteca"
  | "compartir"
  | "conversar"
  | "investigar"
  | "resaltar"
  | "leer";

export interface AccionSeleccion {
  readonly id: IdAccionSeleccion;
  readonly etiqueta: string;
  /** `principal` va en la barra; `mas` en el submenú «Más». */
  readonly grupo: "principal" | "mas";
}

export interface ContextoAcciones {
  /** Texto seleccionado (puede ser "" con el cursor en un campo editable: solo Pegar). */
  readonly texto: string;
  readonly editable: boolean;
  readonly soloLectura?: boolean;
  /** Campo de contraseña: no se ofrece nada. */
  readonly esClave?: boolean;
  /** `navigator.share` existe: si no, «Compartir» abre la hoja propia (`viasCompartir`). */
  readonly puedeCompartir: boolean;
  /** Hay motor de voz de Astraura para leer en voz alta. */
  readonly puedeLeer: boolean;
}

const ETIQUETAS: Record<IdAccionSeleccion, { etiqueta: string; grupo: "principal" | "mas" }> = {
  copiar: { etiqueta: "Copiar", grupo: "principal" },
  cortar: { etiqueta: "Cortar", grupo: "principal" },
  pegar: { etiqueta: "Pegar", grupo: "principal" },
  "seleccionar-todo": { etiqueta: "Seleccionar todo", grupo: "mas" },
  biblioteca: { etiqueta: "Guardar en Biblioteca", grupo: "principal" },
  compartir: { etiqueta: "Compartir", grupo: "principal" },
  conversar: { etiqueta: "Conversar con Astraura", grupo: "principal" },
  investigar: { etiqueta: "Investigar en el navegador", grupo: "principal" },
  resaltar: { etiqueta: "Resaltar", grupo: "mas" },
  leer: { etiqueta: "Leer en voz alta", grupo: "mas" },
};

/** Orden de aparición. */
const ORDEN: readonly IdAccionSeleccion[] = [
  "copiar",
  "cortar",
  "pegar",
  "biblioteca",
  "compartir",
  "conversar",
  "investigar",
  "resaltar",
  "leer",
  "seleccionar-todo",
];

/** Qué acciones salen en este contexto. Ninguna sin destino real. */
export function accionesDisponibles(ctx: ContextoAcciones): AccionSeleccion[] {
  if (ctx.esClave) return [];
  const hayTexto = ctx.texto.trim().length > 0;
  const escribible = ctx.editable && !ctx.soloLectura;
  const visible: Record<IdAccionSeleccion, boolean> = {
    copiar: hayTexto,
    cortar: escribible && hayTexto,
    pegar: escribible,
    biblioteca: hayTexto,
    // Sin navigator.share (app de la Mac, Linux, Firefox) se abre la hoja propia: siempre hay destino.
    compartir: hayTexto,
    conversar: hayTexto,
    investigar: hayTexto,
    resaltar: hayTexto && !escribible,
    leer: hayTexto && ctx.puedeLeer,
    "seleccionar-todo": true,
  };
  return ORDEN.filter((id) => visible[id]).map((id) => ({ id, ...ETIQUETAS[id] }));
}

export type IdViaCompartir = "sistema" | "copiar" | "mensajes" | "publicacion" | "biblioteca";

export interface ViaCompartir {
  readonly id: IdViaCompartir;
  readonly etiqueta: string;
}

const ETIQUETAS_VIAS: Record<IdViaCompartir, string> = {
  sistema: "Compartir con el sistema",
  copiar: "Copiar el texto",
  mensajes: "Enviar a un chat de Mensajes",
  publicacion: "Crear una publicación",
  biblioteca: "Guardar en Biblioteca",
};

/**
 * Vías de la hoja «Compartir». Solo las que tienen destino real: la del sistema únicamente si
 * existe `navigator.share`; las demás viven dentro del OS. Sin texto no hay nada que compartir.
 */
export function viasCompartir(ctx: { texto: string; puedeCompartir: boolean }): ViaCompartir[] {
  if (ctx.texto.trim().length === 0) return [];
  const ids: IdViaCompartir[] = ["copiar", "mensajes", "publicacion", "biblioteca"];
  if (ctx.puedeCompartir) ids.unshift("sistema");
  return ids.map((id) => ({ id, etiqueta: ETIQUETAS_VIAS[id] }));
}

export interface PersonalidadLectura {
  readonly id: string;
  readonly nombre: string;
}

/**
 * Opciones para «Leer en voz alta»: la personalidad activa primero y sin repetidos ni nombres
 * vacíos. Con una sola (o ninguna) no hay nada que elegir: el menú lee directo.
 */
export function opcionesLectura(
  personalidades: readonly PersonalidadLectura[],
  activaId?: string,
): PersonalidadLectura[] {
  const vistos = new Set<string>();
  const limpias = personalidades.filter((p) => {
    if (!p.id || !p.nombre.trim() || vistos.has(p.id)) return false;
    vistos.add(p.id);
    return true;
  });
  const activa = limpias.find((p) => p.id === activaId);
  return activa ? [activa, ...limpias.filter((p) => p !== activa)] : limpias;
}

/** ¿Hay que dejar elegir personalidad al leer? */
export function debeElegirPersonalidad(opciones: readonly PersonalidadLectura[]): boolean {
  return opciones.length > 1;
}

const TOPE_TITULO = 80;

/** Título legible de la nota guardada: la primera línea con sentido, acotada. */
export function tituloBiblioteca(texto: string): string {
  const limpio = texto.replace(/\s+/g, " ").trim();
  if (limpio.length <= TOPE_TITULO) return limpio;
  return `${limpio.slice(0, TOPE_TITULO - 1).trimEnd()}…`;
}

const TOPE_CITA = 2000;

/** Lo que se deja escrito en el chat de Astraura: la cita y una línea para que siga el usuario. */
export function citarParaAstraura(texto: string): string {
  const limpio = texto.trim();
  const recorte = limpio.length > TOPE_CITA ? `${limpio.slice(0, TOPE_CITA).trimEnd()}…` : limpio;
  const cita = recorte
    .split("\n")
    .map((linea) => `> ${linea}`)
    .join("\n");
  return `${cita}\n\n`;
}

const TOPE_BUSQUEDA = 300;

/** Ruta interna del navegador de StarSeed con la búsqueda. */
export function rutaInvestigar(texto: string): string {
  const consulta = texto.replace(/\s+/g, " ").trim().slice(0, TOPE_BUSQUEDA);
  return `/navegador?q=${encodeURIComponent(consulta)}`;
}

/** Lee `q` de una cadena de búsqueda (`?q=...`); "" si no hay. */
export function consultaDeBusqueda(search: string): string {
  try {
    return (new URLSearchParams(search).get("q") ?? "").replace(/\s+/g, " ").trim().slice(0, TOPE_BUSQUEDA);
  } catch {
    return "";
  }
}

export interface CajaRect {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
}

export interface PosicionMenu {
  readonly left: number;
  readonly top: number;
  readonly abajo: boolean;
}

/**
 * Coloca el menú sin tapar el texto: encima de la selección si cabe y debajo si no (o si el
 * dispositivo es táctil, porque ahí el sistema pone su propia barra ENCIMA de la selección).
 * Se mantiene dentro de la ventana con 8 px de margen.
 */
export function posicionarMenu(
  caja: CajaRect,
  tam: { ancho: number; alto: number },
  vista: { ancho: number; alto: number },
  tactil = false,
): PosicionMenu {
  const margen = 8;
  const hueco = 8;
  const cabeArriba = caja.top - hueco - tam.alto >= margen;
  const cabeAbajo = caja.bottom + hueco + tam.alto <= vista.alto - margen;
  const abajo = tactil ? cabeAbajo || !cabeArriba : !cabeArriba && cabeAbajo;
  let top = abajo ? caja.bottom + hueco : caja.top - hueco - tam.alto;
  top = Math.max(margen, Math.min(top, vista.alto - tam.alto - margen));
  const centro = (caja.left + caja.right) / 2;
  const left = Math.max(margen, Math.min(centro - tam.ancho / 2, vista.ancho - tam.ancho - margen));
  return { left: Math.round(left), top: Math.round(top), abajo };
}

export type ColorResaltado = "amarillo" | "verde" | "azul" | "rosa";

const COLORES_RESALTADO: readonly ColorResaltado[] = ["amarillo", "verde", "azul", "rosa"];

/**
 * Devuelve el primer color de la lista que no esté en `usados`.
 * Si todos están usados, vuelve a 'amarillo'.
 */
export function colorResaltadoSiguiente(usados: readonly string[]): ColorResaltado {
  const usadosSet = new Set(usados);
  for (const color of COLORES_RESALTADO) {
    if (!usadosSet.has(color)) return color;
  }
  return "amarillo";
}
