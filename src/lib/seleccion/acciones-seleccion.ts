/**
 * Acciones del menú único de selección de texto (SEL1128A).
 *
 * Módulo 100 % puro (sin DOM, sin red, sin disco): decide QUÉ acciones se
 * ofrecen y cuáles están habilitadas según el contexto. El componente
 * `GlobalSelectionMenu` solo pinta lo que devuelve `construirAccionesSeleccion`.
 *
 * Regla de honestidad: solo se ofrecen acciones que existen de verdad en el OS.
 * Por eso «Traducir» no aparece mientras el paquete de traducción viva siga sin
 * hacer nada (`src/lib/library/packages.ts`).
 */

export type IdAccionSeleccion =
    | "copiar"
    | "cortar"
    | "pegar"
    | "seleccionar-todo"
    | "guardar-biblioteca"
    | "compartir"
    | "conversar-astraura"
    | "investigar-navegador"
    | "leer-voz"
    | "crear-nota"
    | "crear-tarea";

export type GrupoAccionSeleccion = "portapapeles" | "destino" | "mas";

export interface ContextoSeleccion {
    /** Texto seleccionado tal cual lo devuelve `window.getSelection().toString()`. */
    texto: string;
    /** Hay un rango no colapsado (aunque el texto aún no se haya normalizado). */
    haySeleccion: boolean;
    /** La selección vive dentro de un input, textarea o contenteditable. */
    editable: boolean;
    /** El portapapeles permite leer (para Pegar). */
    puedePegar: boolean;
    /** Existe `navigator.share` (hoja nativa). */
    puedeCompartir: boolean;
}

export interface AccionSeleccion {
    id: IdAccionSeleccion;
    etiqueta: string;
    grupo: GrupoAccionSeleccion;
    habilitada: boolean;
    /** Atajo visual: se pinta en la fila principal, no dentro de «Más». */
    primaria: boolean;
}

export const ETIQUETAS_ACCION_SELECCION: Record<IdAccionSeleccion, string> = {
    copiar: "Copiar",
    cortar: "Cortar",
    pegar: "Pegar",
    "seleccionar-todo": "Seleccionar todo",
    "guardar-biblioteca": "Guardar en Biblioteca",
    compartir: "Compartir",
    "conversar-astraura": "Conversar con Astraura",
    "investigar-navegador": "Investigar en el navegador",
    "leer-voz": "Leer en voz alta",
    "crear-nota": "Crear nota",
    "crear-tarea": "Crear tarea",
};

/** Normaliza espacios para copiar, guardar y titular sin saltos ni ruido. */
export function normalizarTextoSeleccion(texto: string): string {
    return texto.replace(/\s+/g, " ").trim();
}

/** Título corto y legible a partir del texto seleccionado. */
export function tituloDesdeSeleccion(texto: string, maximo = 64): string {
    const limpio = normalizarTextoSeleccion(texto);
    if (!limpio) return "Texto seleccionado";
    if (limpio.length <= maximo) return limpio;
    return `${limpio.slice(0, Math.max(1, maximo - 1)).trimEnd()}…`;
}

/** Texto recortado para búsquedas y consultas (evita URLs gigantes). */
export function textoParaConsulta(texto: string, maximo = 240): string {
    const limpio = normalizarTextoSeleccion(texto);
    return limpio.length <= maximo ? limpio : limpio.slice(0, maximo);
}

/**
 * Construye la lista completa y ordenada de acciones. Las de grupo `mas`
 * (leer, nota, tarea) viven en el desplegable «Más»; el resto, en la barra.
 */
export function construirAccionesSeleccion(contexto: ContextoSeleccion): AccionSeleccion[] {
    const texto = normalizarTextoSeleccion(contexto.texto);
    const hay = contexto.haySeleccion && texto.length > 0;

    const acciones: AccionSeleccion[] = [
        { id: "copiar", etiqueta: ETIQUETAS_ACCION_SELECCION.copiar, grupo: "portapapeles", habilitada: hay, primaria: true },
    ];

    if (contexto.editable) {
        acciones.push(
            { id: "cortar", etiqueta: ETIQUETAS_ACCION_SELECCION.cortar, grupo: "portapapeles", habilitada: hay, primaria: true },
            { id: "pegar", etiqueta: ETIQUETAS_ACCION_SELECCION.pegar, grupo: "portapapeles", habilitada: contexto.puedePegar, primaria: true },
        );
    }

    acciones.push(
        { id: "seleccionar-todo", etiqueta: ETIQUETAS_ACCION_SELECCION["seleccionar-todo"], grupo: "portapapeles", habilitada: true, primaria: false },
        { id: "guardar-biblioteca", etiqueta: ETIQUETAS_ACCION_SELECCION["guardar-biblioteca"], grupo: "destino", habilitada: hay, primaria: false },
        { id: "compartir", etiqueta: ETIQUETAS_ACCION_SELECCION.compartir, grupo: "destino", habilitada: hay, primaria: false },
        { id: "conversar-astraura", etiqueta: ETIQUETAS_ACCION_SELECCION["conversar-astraura"], grupo: "destino", habilitada: hay, primaria: false },
        { id: "investigar-navegador", etiqueta: ETIQUETAS_ACCION_SELECCION["investigar-navegador"], grupo: "destino", habilitada: hay, primaria: false },
        { id: "leer-voz", etiqueta: ETIQUETAS_ACCION_SELECCION["leer-voz"], grupo: "mas", habilitada: hay, primaria: false },
        { id: "crear-nota", etiqueta: ETIQUETAS_ACCION_SELECCION["crear-nota"], grupo: "mas", habilitada: hay, primaria: false },
        { id: "crear-tarea", etiqueta: ETIQUETAS_ACCION_SELECCION["crear-tarea"], grupo: "mas", habilitada: hay, primaria: false },
    );

    return acciones;
}

/** Separa la barra principal del desplegable «Más» sin recalcular nada. */
export function agruparAccionesSeleccion(acciones: readonly AccionSeleccion[]): {
    principales: AccionSeleccion[];
    mas: AccionSeleccion[];
} {
    return {
        principales: acciones.filter((a) => a.grupo !== "mas"),
        mas: acciones.filter((a) => a.grupo === "mas"),
    };
}
