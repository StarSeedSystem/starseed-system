export interface AislarDiagramaOpciones {
  permitirAnimacion?: boolean;
}

export interface AislarDiagramaResultado {
  ok: boolean;
  srcdoc?: string;
  sandbox?: string;
  motivos: string[];
}

const LIMITE_BYTES = 2 * 1024 * 1024;

function bytesDe(texto: string): number {
  return new TextEncoder().encode(texto).length;
}

function metaCsp(permitirAnimacion: boolean): string {
  const directivas = [
    "default-src 'none'",
    "style-src 'unsafe-inline'",
    "img-src data:",
    "font-src data:",
  ];
  if (permitirAnimacion) directivas.push("script-src 'unsafe-inline'");
  return `<meta http-equiv="Content-Security-Policy" content="${directivas.join("; ")}">`;
}

function insertarCsp(html: string, permitirAnimacion: boolean): string {
  const meta = metaCsp(permitirAnimacion);
  if (/<head\b[^>]*>/i.test(html)) {
    return html.replace(/<head\b[^>]*>/i, (etiqueta) => `${etiqueta}\n${meta}`);
  }
  if (/<html\b[^>]*>/i.test(html)) {
    return html.replace(/<html\b[^>]*>/i, (etiqueta) => `${etiqueta}\n<head>\n${meta}\n</head>`);
  }
  return html.replace(/<!DOCTYPE[^>]*>/i, (etiqueta) => `${etiqueta}\n<head>\n${meta}\n</head>`);
}

function limpiar(html: string, motivos: string[]): string {
  let limpio = html;
  const aplicar = (patron: RegExp, reemplazo: string, motivo: string) => {
    const antes = limpio;
    limpio = limpio.replace(patron, reemplazo);
    if (limpio !== antes) motivos.push(motivo);
  };

  aplicar(/<meta\b[^>]*http-equiv\s*=\s*["']?content-security-policy["']?[^>]*>/gi, "", "quitada una CSP previa");
  aplicar(/<meta\b[^>]*http-equiv\s*=\s*["']?refresh["']?[^>]*>/gi, "", "quitado meta refresh");
  aplicar(/<link\b[^>]*>/gi, "", "quitado <link> remoto");
  aplicar(/<\/?(?:iframe|object|embed|form)\b[^>]*>/gi, "", "quitado elemento interactivo (iframe/object/embed/form)");
  aplicar(/([\s/])on[a-z]+\s*=\s*"[^"]*"/gi, "$1", "quitado manejador on*=");
  aplicar(/([\s/])on[a-z]+\s*=\s*'[^']*'/gi, "$1", "quitado manejador on*=");
  aplicar(/([\s/])on[a-z]+\s*=\s*[^\s>]+/gi, "$1", "quitado manejador on*=");
  aplicar(/javascript\s*:/gi, "", "quitado javascript:");
  aplicar(/@import\b[^;]*;?/gi, "", "quitado @import remoto");
  aplicar(/url\s*\(\s*['"]?\s*(?:https?:)?\/\/[^)]*\)/gi, 'url("data:,")', "quitado url(http…) remoto");
  return limpio;
}

export function prepararDiagrama(
  html: string,
  opciones: AislarDiagramaOpciones = {},
): AislarDiagramaResultado {
  const permitirAnimacion = opciones.permitirAnimacion === true;
  const sandbox = permitirAnimacion ? "allow-scripts" : "";
  const motivos: string[] = [];

  if (bytesDe(html) > LIMITE_BYTES) {
    motivos.push("excede el límite de 2 MB");
    return { ok: false, sandbox, motivos };
  }

  const limpio = limpiar(html, motivos);
  const tieneSvg = /<svg\b/i.test(limpio);
  if (!tieneSvg) motivos.push("falta etiqueta <svg>");

  const doctypes = (limpio.match(/<!DOCTYPE\b/gi) || []).length;
  if (doctypes !== 1) {
    motivos.push(`espera exactamente un documento HTML (${doctypes} <!DOCTYPE>)`);
  }

  const erroresCriticos = motivos.filter(
    (m) =>
      m.includes("excede") ||
      m.includes("falta etiqueta") ||
      m.includes("espera exactamente"),
  );
  const ok = erroresCriticos.length === 0 && tieneSvg && doctypes === 1;

  return {
    ok,
    srcdoc: ok ? insertarCsp(limpio, permitirAnimacion) : undefined,
    sandbox,
    motivos,
  };
}