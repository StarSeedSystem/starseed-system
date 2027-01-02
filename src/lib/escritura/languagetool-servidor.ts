/** Dirección del servidor PROPIO de LanguageTool. Sin ella no se envía nada (REP0102). */

/** Texto claro para quien aún no tiene servidor. El tamaño es aproximado. */
export const AYUDA_SERVIDOR =
    "Para corregir el texto necesitas un servidor propio de LanguageTool. Puede estar en este aparato " +
    "o en otro de tu red. Ocupa unos 250 MB de descarga (cifra aproximada; descomprimido ocupa más) y " +
    "pide Java 17 o posterior. Arráncalo con «java -cp languagetool-server.jar " +
    "org.languagetool.server.HTTPServer --port 8081 --allow-origin \"*\"» y escribe su dirección. " +
    "Mientras no la escribas, tu texto no se envía a ningún sitio.";

/** Servicios públicos de LanguageTool: no son «un servidor propio». */
const DOMINIOS_PUBLICOS = ["languagetool.org", "languagetoolplus.com"];

export type Motivo =
    | "sin-servidor"
    | "direccion-no-valida"
    | "servidor-publico"
    | "sin-respuesta"
    | "respuesta-no-valida";
export type Fallo = { ok: false; motivo: Motivo; mensaje: string };

export const fallo = (motivo: Motivo, mensaje: string): Fallo => ({ ok: false, motivo, mensaje });

/** Convierte lo que escribe la persona en la dirección de `/v2/check`, o dice por qué no vale. */
export function direccionRevision(servidor: string | undefined): { ok: true; url: string } | Fallo {
    const escrito = servidor?.trim();
    if (!escrito) return fallo("sin-servidor", AYUDA_SERVIDOR);
    let url: URL;
    try {
        url = new URL(escrito.includes("://") ? escrito : `http://${escrito}`);
    } catch {
        return fallo("direccion-no-valida", "La dirección del servidor no se entiende. Ejemplo: http://localhost:8081");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        return fallo("direccion-no-valida", "La dirección del servidor debe empezar por http:// o https://");
    }
    const host = url.hostname.replace(/\.+$/, "");
    if (DOMINIOS_PUBLICOS.some((d) => host === d || host.endsWith(`.${d}`))) {
        return fallo("servidor-publico", "Ese es el servicio público de LanguageTool. Usa un servidor tuyo.");
    }
    const base = url.pathname.replace(/\/+$/, "").replace(/\/v2(\/check)?$/, "");
    return { ok: true, url: `${url.origin}${base}/v2/check` };
}
