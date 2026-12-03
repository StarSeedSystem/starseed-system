/**
 * preview-enlaces-canal · Ola MCR1202B
 * Utilidades puras de preview OpenGraph/favicon y validación anti-SSRF/anti-traversal
 * ─────────────────────────────────────────────────────────────────────────────
 * - esUrlExternaSegura(url): acepta solo http/https, rechaza localhost, IPs privadas,
 *   [::1] y credenciales embebidas.
 * - extraerMetadatosOpenGraph(html, baseUrl): devuelve { url, dominio, titulo,
 *   descripcion, faviconUrl, imagenUrl } resolviendo URLs relativas y saneando etiquetas.
 * - resolverRutaSeguraCapa(rel): rechaza .., %2e%2e, rutas absolutas y archivos de secretos;
 *   solo permite rutas limpias bajo produccion-starseed o revision-taller.
 * - mimeSeguroPorExtension(nombre): comprueba extensiones de archivo seguras.
 */

export function esUrlExternaSegura(url: string): boolean {
    try {
        const parsed = new URL(url);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
            return false;
        }
        const hostname = parsed.hostname.toLowerCase();
        // Rechazar credenciales embebidas (username:password@)
        if (parsed.username || parsed.password) {
            return false;
        }
        // Rechazar localhost y IPv6 localhost (con o sin brackets)
        if (
            hostname === "localhost" ||
            hostname === "127.0.0.1" ||
            hostname === "::1" ||
            hostname === "[::1]" ||
            hostname === "[::1]".toLowerCase()
        ) {
            return false;
        }
        // Rechazar rangos de IP privados
        if (hostname.startsWith("10.")) return false;
        if (hostname.startsWith("192.168.")) return false;
        if (hostname.startsWith("169.254.")) return false;
        return true;
    } catch {
        return false;
    }
}

function extraerValorMetatag(html: string, regex: RegExp): string | null {
    const match = html.match(regex);
    return match ? match[1].trim() : null;
}

function sanitizeHtmlAttribute(value: string): string {
    return value
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#x27;");
}

function resolveRelativeUrl(href: string, baseUrl: string): string {
    try {
        return new URL(href, baseUrl).href;
    } catch {
        return href;
    }
}

export function extraerMetadatosOpenGraph(
    html: string,
    baseUrl: string
): { url: string; dominio: string; titulo: string; descripcion: string; faviconUrl: string; imagenUrl: string } {
    // Og:title
    const ogTitleRegex = /<meta[^>]*property="og:title"[^>]*content="([^"]*)"/i;
    // Og:description
    const ogDescRegex = /<meta[^>]*property="og:description"[^>]*content="([^"]*)"/i;
    // Og:image
    const ogImageRegex = /<meta[^>]*property="og:image"[^>]*content="([^"]*)"/i;
    // Og:url
    const ogUrlRegex = /<meta[^>]*property="og:url"[^>]*content="([^"]*)"/i;
    // Og:site_name
    const ogSiteNameRegex = /<meta[^>]*property="og:site_name"[^>]*content="([^"]*)"/i;
    // Favicon
    const faviconRegex = /<link[^>]*rel=["']icon["'][^>]*href=["']([^"']*)["']/i;
    // Favicon shortcut
    const faviconShortcutRegex = /<link[^>]*rel=["']shortcut["']icon["'][^>]*href=["']([^"']*)["']/i;

    const tituloRaw = extraerValorMetatag(html, ogTitleRegex);
    const descripcionRaw = extraerValorMetatag(html, ogDescRegex);
    const imagenRaw = extraerValorMetatag(html, ogImageRegex);
    const urlRaw = extraerValorMetatag(html, ogUrlRegex);
    const siteNameRaw = extraerValorMetatag(html, ogSiteNameRegex);

    const titulo = (tituloRaw ? sanitizeHtmlAttribute(tituloRaw) : "") || "";
    const descripcion = (descripcionRaw ? sanitizeHtmlAttribute(descripcionRaw) : "") || "";
    const imagenUrl = imagenRaw
        ? resolveRelativeUrl(imagenRaw, baseUrl)
        : "" as string;
    const url = urlRaw || baseUrl;
    const dominio = new URL(url).hostname;

    // Favicon: intentar ambos patrones
    let faviconUrl: string = "";
    const faviconMatch = html.match(faviconRegex) || html.match(faviconShortcutRegex);
    if (faviconMatch) {
        faviconUrl = resolveRelativeUrl(faviconMatch[1], baseUrl);
    }

    return {
        url,
        dominio,
        titulo,
        descripcion,
        faviconUrl,
        imagenUrl,
    };
}

export function mimeSeguroPorExtension(nombre: string): boolean {
    const extensionesPeligrosas = [".js", ".sh", ".bat", ".cmd", ".php", ".py", ".rb", ".pl"];
    const extension = `.${nombre.split(".").pop()?.toLowerCase() || ""}`;
    return !extensionesPeligrosas.includes(extension);
}

export function resolverRutaSeguraCapa(rel: string): boolean {
    // Rechazar directorio .. y %2e%2e (encoded ..)
    if (rel.includes("..") || rel.includes("%2e%2e")) return false;
    // Rechazar rutas absolutas (empiezan con /)
    if (rel.startsWith("/")) return false;
    // Rechazar archivos de secretos
    const lower = rel.toLowerCase();
    if (lower.includes("*env*") || lower.includes(".key") || lower.includes("*token*")) return false;
    // Solo permitir rutas bajo produccion-starseed o revision-taller
    const permite = ["produccion-starseed", "revision-taller"];
    const partes = rel.split("/");
    const primeraParte = partes[0];
    return permite.includes(primeraParte);
}
