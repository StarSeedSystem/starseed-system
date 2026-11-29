/**
 * SEL1128A · Lógica pura del menú único de selección.
 *
 * Decide qué acciones salen según el contexto (hay texto o no, el campo es
 * editable o no) y resuelve la búsqueda/posición del menú sin tocar el DOM.
 * El componente que pinta los botones vive en `system-selection-provider.tsx`.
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
    | "mas";

export interface ContextoAccionesSeleccion {
    readonly texto: string;
    readonly esEditable: boolean;
}

export interface RectanguloSeleccion {
    readonly left: number;
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly width: number;
    readonly height: number;
}

export interface VistaSeleccion {
    readonly ancho: number;
    readonly alto: number;
}

export interface TamanoMenu {
    readonly ancho: number;
    readonly alto: number;
}

export interface PosicionMenuSeleccion {
    readonly izquierda: number;
    readonly arriba: number;
    readonly colocacion: "arriba" | "abajo";
}

const ETIQUETAS: Readonly<Record<IdAccionSeleccion, string>> = {
    copiar: "Copiar",
    cortar: "Cortar",
    pegar: "Pegar",
    "seleccionar-todo": "Seleccionar todo",
    "guardar-biblioteca": "Guardar en Biblioteca",
    compartir: "Compartir",
    "conversar-astraura": "Conversar con Astraura",
    "investigar-navegador": "Investigar en el navegador",
    mas: "Más",
};

/** Texto útil de una selección: sin espacios de relleno ni NBSP, nunca `null`. */
export function textoSeleccionUtil(texto: string | null | undefined): string {
    if (typeof texto !== "string") return "";
    return texto.replace(/\u00a0/g, " ").trim();
}

/** Acciones visibles, en el orden en que se pintan. */
export function accionesDisponibles(contexto: ContextoAccionesSeleccion): IdAccionSeleccion[] {
    const hayTexto = textoSeleccionUtil(contexto.texto).length > 0;
    const lista: IdAccionSeleccion[] = [];
    if (hayTexto) lista.push("copiar");
    if (contexto.esEditable) {
        if (hayTexto) lista.push("cortar");
        lista.push("pegar");
    }
    lista.push("seleccionar-todo");
    if (hayTexto) {
        lista.push(
            "guardar-biblioteca",
            "compartir",
            "conversar-astraura",
            "investigar-navegador",
            "mas",
        );
    }
    return lista;
}

export function etiquetaAccion(id: IdAccionSeleccion): string {
    return ETIQUETAS[id];
}

/** Primera línea corta para el título de una entidad guardada. */
export function extractoSeleccion(texto: string, maximo = 80): string {
    const limpio = textoSeleccionUtil(texto).replace(/\s+/g, " ");
    if (!limpio) return "Texto seleccionado";
    return limpio.length > maximo ? `${limpio.slice(0, maximo - 1).trimEnd()}…` : limpio;
}

/** Texto que se guarda/comparte, recortado para no reventar la cuota local. */
export function textoParaGuardar(texto: string, maximo = 4000): string {
    const limpio = textoSeleccionUtil(texto);
    return limpio.length > maximo ? limpio.slice(0, maximo) : limpio;
}

/** URL de búsqueda web (mismo motor que el navegador del OS). */
export function urlBusquedaNavegador(
    texto: string,
    motor = "https://duckduckgo.com/?q=",
): string {
    return `${motor}${encodeURIComponent(textoSeleccionUtil(texto))}`;
}

/** Ruta interna que abre el navegador de StarSeed con la búsqueda ya puesta. */
export function rutaNavegadorConBusqueda(texto: string): string {
    return `/navegador?url=${encodeURIComponent(urlBusquedaNavegador(texto))}`;
}

function limitar(valor: number, minimo: number, maximo: number): number {
    if (maximo < minimo) return minimo;
    return Math.round(Math.min(Math.max(valor, minimo), maximo));
}

/**
 * Coloca el menú pegado a la selección sin salirse de la ventana. Prefiere
 * encima del texto; si no cabe, debajo; y si tampoco, lo pega al borde.
 */
export function posicionMenuSeleccion(
    rect: RectanguloSeleccion,
    vista: VistaSeleccion,
    menu: TamanoMenu,
    margen = 8,
): PosicionMenuSeleccion {
    const izquierda = limitar(
        rect.left + rect.width / 2 - menu.ancho / 2,
        margen,
        vista.ancho - menu.ancho - margen,
    );

    const arribaCabe = rect.top - menu.alto - margen >= margen;
    const abajoCabe = rect.bottom + menu.alto + margen <= vista.alto - margen;

    if (arribaCabe) {
        return { izquierda, arriba: Math.round(rect.top - menu.alto - margen), colocacion: "arriba" };
    }
    if (abajoCabe) {
        return { izquierda, arriba: Math.round(rect.bottom + margen), colocacion: "abajo" };
    }
    return {
        izquierda,
        arriba: limitar(rect.top - menu.alto - margen, margen, vista.alto - menu.alto - margen),
        colocacion: "arriba",
    };
}
