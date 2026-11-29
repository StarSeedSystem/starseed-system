/**
 * Acciones del menú ÚNICO de selección de texto (SEL1128A).
 *
 * Módulo 100 % puro: decide qué acciones salen según el contexto (editable o no,
 * con o sin texto, capacidades del navegador) y construye las rutas/consultas que
 * usan los componentes. No toca DOM, red ni disco.
 */

export type GrupoAccionSeleccion = "basicas" | "sistema" | "mas";

export type AccionSeleccionId =
    | "copiar"
    | "cortar"
    | "pegar"
    | "seleccionar-todo"
    | "guardar-biblioteca"
    | "compartir"
    | "conversar-astraura"
    | "investigar-navegador"
    | "leer-voz-alta"
    | "traducir"
    | "crear-nota";

export interface ContextoAccionesSeleccion {
    /** Texto seleccionado (puede venir con espacios). */
    texto: string;
    /** La selección nace dentro de un input, textarea o contenteditable. */
    esEditable: boolean;
    /** `navigator.clipboard` disponible (con respaldo nativo en Tauri). */
    tienePortapapeles?: boolean;
    /** `navigator.share` disponible. */
    puedeCompartirNativo?: boolean;
    /** Existen vías internas de compartir (chat o publicación). */
    hayDestinoCompartir?: boolean;
    /** La Biblioteca puede persistir el texto. */
    puedeGuardarBiblioteca?: boolean;
    /** Hay motor de voz para leer en alto. */
    puedeLeerEnVozAlta?: boolean;
    /** Hay traducción real (menú de traducción del OS). */
    puedeTraducir?: boolean;
    /** Se puede crear una nota persistente. */
    puedeCrearNota?: boolean;
}

export interface AccionSeleccion {
    id: AccionSeleccionId;
    etiqueta: string;
    grupo: GrupoAccionSeleccion;
}

/** Recorta y limpia el texto antes de pasarlo a una acción. */
export function textoParaAccion(texto: string, maximo = 4000): string {
    const limpio = (texto ?? "").replace(/\s+/g, " ").trim();
    if (!limpio) return "";
    return limpio.length > maximo ? `${limpio.slice(0, maximo - 1)}…` : limpio;
}

/** URL de búsqueda web (DuckDuckGo) para «Investigar en el navegador». */
export function urlBusquedaNavegador(texto: string): string {
    const consulta = textoParaAccion(texto, 300);
    return `https://duckduckgo.com/?q=${encodeURIComponent(consulta)}`;
}

/** Ruta interna del navegador de StarSeed con la búsqueda ya cargada. */
export function rutaNavegadorBusqueda(texto: string): string {
    return `/navegador?url=${encodeURIComponent(urlBusquedaNavegador(texto))}`;
}

/** Cita el texto para abrir el chat de Astraura sin perder el original. */
export function textoCitaParaAstraura(texto: string): string {
    const limpio = textoParaAccion(texto, 2000);
    return limpio ? `Sobre este fragmento:\n\n«${limpio}»\n\n` : "";
}

/**
 * Decide las acciones visibles. Nunca devuelve botones vacíos: cada acción
 * aparece solo si hay texto y la capacidad real está disponible.
 */
export function accionesSeleccion(ctx: ContextoAccionesSeleccion): AccionSeleccion[] {
    const hayTexto = textoParaAccion(ctx.texto).length > 0;
    const acciones: AccionSeleccion[] = [];

    if (hayTexto) acciones.push({ id: "copiar", etiqueta: "Copiar", grupo: "basicas" });
    if (ctx.esEditable && hayTexto) acciones.push({ id: "cortar", etiqueta: "Cortar", grupo: "basicas" });
    if (ctx.esEditable) acciones.push({ id: "pegar", etiqueta: "Pegar", grupo: "basicas" });
    acciones.push({ id: "seleccionar-todo", etiqueta: "Seleccionar todo", grupo: "basicas" });

    if (hayTexto && ctx.puedeGuardarBiblioteca !== false) {
        acciones.push({ id: "guardar-biblioteca", etiqueta: "Guardar en Biblioteca", grupo: "sistema" });
    }
    if (hayTexto && (ctx.puedeCompartirNativo || ctx.hayDestinoCompartir)) {
        acciones.push({ id: "compartir", etiqueta: "Compartir", grupo: "sistema" });
    }
    if (hayTexto) {
        acciones.push({ id: "conversar-astraura", etiqueta: "Conversar con Astraura", grupo: "sistema" });
        acciones.push({ id: "investigar-navegador", etiqueta: "Investigar en el navegador", grupo: "sistema" });
    }

    if (hayTexto && ctx.puedeLeerEnVozAlta !== false) {
        acciones.push({ id: "leer-voz-alta", etiqueta: "Leer en voz alta", grupo: "mas" });
    }
    if (hayTexto && ctx.puedeTraducir) {
        acciones.push({ id: "traducir", etiqueta: "Traducir", grupo: "mas" });
    }
    if (hayTexto && ctx.puedeCrearNota) {
        acciones.push({ id: "crear-nota", etiqueta: "Crear nota", grupo: "mas" });
    }

    return acciones;
}

/** Agrupa las acciones para pintar secciones del menú. */
export function agruparAcciones(
    acciones: readonly AccionSeleccion[],
): Record<GrupoAccionSeleccion, AccionSeleccion[]> {
    return {
        basicas: acciones.filter((a) => a.grupo === "basicas"),
        sistema: acciones.filter((a) => a.grupo === "sistema"),
        mas: acciones.filter((a) => a.grupo === "mas"),
    };
}
