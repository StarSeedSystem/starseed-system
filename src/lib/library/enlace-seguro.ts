/* ============================================================
   STARSEED · Enlaces seguros de la Biblioteca
   Función pura: solo https, http para localhost y rutas internas
   de una sola barra. Rechaza javascript:, data:, «//…», espacios
   y caracteres de control. Sin red ni disco.
   ============================================================ */

const ESPACIO_O_CONTROL_RE = /[\s\u0000-\u001f\u007f]/;

const HOSTS_LOCALES = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function enlaceSeguro(raw: string | null | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const url = raw.trim();
  if (!url || ESPACIO_O_CONTROL_RE.test(url)) return undefined;
  if (url.startsWith("/")) {
    return url.startsWith("//") || url.startsWith("/\\") ? undefined : url;
  }
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:") return url;
    if (parsed.protocol === "http:" && HOSTS_LOCALES.has(parsed.hostname.toLowerCase())) return url;
    return undefined;
  } catch {
    return undefined;
  }
}
