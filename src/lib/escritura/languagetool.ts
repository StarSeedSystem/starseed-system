/**
 * Corrector de ortografía y gramática con un servidor PROPIO de LanguageTool (REP0102).
 * https://github.com/languagetool-org/languagetool (LGPL-2.1): se usa su API, no su código.
 * Privacidad: sin servidor propio configurado no sale ni una letra; no hay servidor por defecto.
 */
import { direccionRevision, fallo, type Fallo } from "./languagetool-servidor";

export { AYUDA_SERVIDOR, direccionRevision } from "./languagetool-servidor";

export interface ErrorTexto {
    /** Posición en unidades UTF-16, las mismas que usa `String.slice`. */
    inicio: number;
    longitud: number;
    fragmento: string;
    explicacion: string;
    resumen: string;
    sugerencias: string[];
    regla: string;
    tipo: string;
}

export type ResultadoRevision = { ok: true; idioma: string; errores: ErrorTexto[] } | Fallo;

interface Coincidencia {
    offset?: unknown;
    length?: unknown;
    message?: string;
    shortMessage?: string;
    replacements?: { value?: string }[];
    rule?: { id?: string; issueType?: string };
}

/** Traduce la respuesta del servidor; `null` si no es la que promete la API. */
function leerRespuesta(texto: string, cuerpo: unknown): ResultadoRevision | null {
    const datos = cuerpo as { language?: { code?: string }; matches?: Coincidencia[] } | null;
    if (!Array.isArray(datos?.matches)) return null;
    const errores: ErrorTexto[] = [];
    for (const c of datos.matches) {
        const { offset: inicio, length: longitud } = c;
        if (typeof inicio !== "number" || typeof longitud !== "number") return null;
        if (inicio < 0 || longitud < 0 || inicio + longitud > texto.length) return null;
        errores.push({
            inicio,
            longitud,
            fragmento: texto.slice(inicio, inicio + longitud),
            explicacion: c.message ?? "",
            resumen: c.shortMessage ?? "",
            sugerencias: (c.replacements ?? []).flatMap((r) => (typeof r.value === "string" ? [r.value] : [])),
            regla: c.rule?.id ?? "",
            tipo: c.rule?.issueType ?? "",
        });
    }
    return { ok: true, idioma: datos.language?.code ?? "", errores };
}

export interface OpcionesRevision {
    servidor: string | undefined;
    /** Código de idioma (`es`, `en-US`…); `auto` lo detecta el servidor. */
    idioma?: string;
    signal?: AbortSignal;
    pedir?: (url: string, init?: RequestInit) => Promise<Response>;
}

/** Revisa un texto. Solo se llama cuando la persona usa el corrector. */
export async function revisarTexto(texto: string, opciones: OpcionesRevision): Promise<ResultadoRevision> {
    const destino = direccionRevision(opciones.servidor);
    if (!destino.ok) return destino;
    const idioma = opciones.idioma ?? "auto";
    if (!texto.trim()) return { ok: true, idioma, errores: [] };
    const pedir = opciones.pedir ?? fetch;
    try {
        const respuesta = await pedir(destino.url, {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ text: texto, language: idioma }),
            // Una redirección podría llevar el texto a otro sitio: se corta.
            redirect: "error",
            credentials: "omit",
            signal: opciones.signal ?? AbortSignal.timeout(20_000),
        });
        if (!respuesta.ok) return fallo("sin-respuesta", `Tu servidor respondió con el error ${respuesta.status}.`);
        const leido = leerRespuesta(texto, await respuesta.json().catch(() => null));
        return leido ?? fallo("respuesta-no-valida", "El servidor respondió algo que no es de LanguageTool.");
    } catch {
        return fallo("sin-respuesta", "No hay respuesta de tu servidor. Mira que esté encendido y con --allow-origin.");
    }
}

/** Devuelve el texto con la sugerencia puesta; igual si el fragmento ya cambió. */
export function aplicarSugerencia(
    texto: string,
    error: Pick<ErrorTexto, "inicio" | "longitud" | "fragmento">,
    sugerencia: string,
): string {
    const fin = error.inicio + error.longitud;
    if (texto.slice(error.inicio, fin) !== error.fragmento) return texto;
    return texto.slice(0, error.inicio) + sugerencia + texto.slice(fin);
}
