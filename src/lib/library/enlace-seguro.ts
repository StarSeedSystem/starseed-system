/**
 * Enlaces de las fichas de la Biblioteca. Las fichas las escriben otras personas: aquí se bloquea lo que
 * ejecutaría código (`javascript:`, `data:`…) o engañaría sobre el destino (`//sitio`), y se deja abrir todo
 * enlace normal. Lo que solo está mal escrito (espacios) se corrige en vez de bloquearse. PURO.
 */

// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f]/;
const PROTOCOLOS = new Set(["https:", "http:", "mailto:", "blob:"]);

export function enlaceSeguro(raw: string | null | undefined): string | undefined {
  if (typeof raw !== "string") return undefined;
  const url = raw.trim();
  if (!url || CONTROL_RE.test(url)) return undefined;
  if (url.startsWith("/")) {
    return /^\/[/\\]/.test(url) ? undefined : url.replace(/\s/g, "%20");
  }
  try {
    const leida = new URL(url);
    if (!PROTOCOLOS.has(leida.protocol)) return undefined;
    return /\s/.test(url) ? leida.href : url;
  } catch {
    return undefined;
  }
}
