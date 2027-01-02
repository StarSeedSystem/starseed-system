/**
 * texto-canal · CAN0102A
 * Lee el texto de un mensaje de los canales: títulos, listas, negritas, código, enlaces y opciones.
 * Es el mismo criterio que `scripts/puente/canal_estilo.py` usa para Telegram. Módulo puro.
 */

export type TrozoTexto =
    | { clase: "texto" | "negrita" | "codigo"; texto: string }
    | { clase: "enlace"; texto: string; url: string };

export type BloqueTexto =
    | { clase: "titulo" | "linea"; trozos: TrozoTexto[] }
    | { clase: "punto"; nivel: number; trozos: TrozoTexto[] }
    | { clase: "codigo"; texto: string }
    | { clase: "espacio" };

export interface OpcionCanal {
    letra: string;
    texto: string;
}

const MARCAS = /`([^`\n]+)`|\*\*([^*\n]+?)\*\*|\[([^\]\n]+)\]\(([^)\s]*)\)|(https?:\/\/[^\s<>"»)\]]+)/g;

/** Solo se enlaza lo que se abre de verdad: una dirección web o una página del propio OS. */
function enlaceAbrible(url: string): boolean {
    return /^https?:\/\/[^\s/]+\.[^\s]+$/i.test(url) || /^\/[a-z][\w-]*(?:[/?#]|$)/i.test(url);
}

export function trozosDeLinea(linea: string): TrozoTexto[] {
    const trozos: TrozoTexto[] = [];
    let desde = 0;
    const texto = (t: string) => {
        if (t) trozos.push({ clase: "texto", texto: t });
    };
    for (const m of linea.matchAll(MARCAS)) {
        texto(linea.slice(desde, m.index));
        desde = (m.index ?? 0) + m[0].length;
        if (m[1] !== undefined) trozos.push({ clase: "codigo", texto: m[1] });
        else if (m[2] !== undefined) trozos.push({ clase: "negrita", texto: m[2] });
        else if (m[3] !== undefined) {
            if (enlaceAbrible(m[4])) trozos.push({ clase: "enlace", texto: m[3], url: m[4] });
            else texto(m[3]);
        } else {
            const url = m[5].replace(/[.,;:!?]+$/, "");
            trozos.push({ clase: "enlace", texto: url, url });
            texto(m[5].slice(url.length));
        }
    }
    texto(linea.slice(desde));
    return trozos;
}

export function bloquesDeTexto(texto: string): BloqueTexto[] {
    const bloques: BloqueTexto[] = [];
    texto.trim().split(/```[\w+-]*\n?([\s\S]*?)(?:```|$)/).forEach((parte, i) => {
        if (i % 2) {
            if (parte.trim()) bloques.push({ clase: "codigo", texto: parte.replace(/^\n+|\n+$/g, "") });
            return;
        }
        for (const linea of parte.split("\n")) {
            if (!linea.trim()) {
                if (bloques.length && bloques[bloques.length - 1].clase !== "espacio") bloques.push({ clase: "espacio" });
                continue;
            }
            if (/^\s*([-*_]\s*){3,}$|^\s*\|?[\s:|-]*-{3,}[\s:|-]*\|?\s*$/.test(linea)) continue;
            const titulo = /^\s{0,3}#{1,6}\s+(?!\d{1,3}\b)(.+?)\s*#*$/.exec(linea);
            const punto = /^(\s*)(?:[*+•-])\s+(.+)$/.exec(linea);
            if (titulo) bloques.push({ clase: "titulo", trozos: trozosDeLinea(titulo[1].replaceAll("**", "")) });
            else if (punto) bloques.push({ clase: "punto", nivel: Math.min(2, Math.floor(punto[1].length / 2)), trozos: trozosDeLinea(punto[2]) });
            else bloques.push({ clase: "linea", trozos: trozosDeLinea(linea.replace(/^\s*>\s?/, "")) });
        }
    });
    while (bloques.length && bloques[bloques.length - 1].clase === "espacio") bloques.pop();
    return bloques;
}

/** Las opciones «A) … B) …» de un mensaje. Hacen falta dos como mínimo y que empiecen por la A. */
export function opcionesDeTexto(texto: string): OpcionCanal[] {
    let lista: OpcionCanal[] = [];
    for (const linea of texto.replaceAll("**", "").split("\n")) {
        const m = /^[^\w]*([A-F])[).:][^\w]*\s(.+)$/.exec(linea);
        if (!m) continue;
        if (m[1] === "A") lista = [];
        if (m[1] === "ABCDEF"[lista.length]) lista.push({ letra: m[1], texto: m[2].trim() });
    }
    return lista.length >= 2 ? lista : [];
}

/** Lo que cabe en un botón y se entiende sin abrir el mensaje. */
export function etiquetaOpcion(o: OpcionCanal): string {
    const corto = o.texto.split(/ — |: |\. /)[0];
    return `${o.letra} · ${corto.length > 48 ? `${corto.slice(0, 47).replace(/\s\S*$/, "")}…` : corto}`;
}

/** El mismo mensaje que dejan los botones de Telegram: un encargo, nunca un permiso. */
export function mensajeDeOpcion(o: OpcionCanal): string {
    return `Elijo la opción ${o.letra}: ${o.texto}`;
}

/** Id del último mensaje que aún espera una elección: después de él la persona no ha escrito nada. */
export function idConOpcionesAbiertas(mensajes: readonly { id: string; rol?: string; texto: string }[]): string | null {
    for (let i = mensajes.length - 1; i >= 0; i--) {
        if (mensajes[i].rol === "alex") return null;
        if (opcionesDeTexto(mensajes[i].texto ?? "").length) return mensajes[i].id;
    }
    return null;
}
