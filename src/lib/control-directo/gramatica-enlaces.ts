/**
 * Reglas de enlaces para `open`: sin DNS, sin red y sin buscar aplicaciones.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `open_links.py`.
 *
 * Solo se abren http, https y borradores mailto. file, javascript, data, esquemas de apps y
 * cualquier cosa que arranque un programa se rechazan antes de que la línea llegue a un
 * ejecutor, tanto en la gramática como en el reflejo.
 */

import { DOMINIOS_PRIMER_NIVEL } from "./gramatica-dominios";
import { S, W, esDecimal, esImprimible, quitarEspacios, rx } from "./gramatica-unicode";

export const ESQUEMA = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;
// Nunca se deduce una dirección web de una ruta absoluta ni de un sufijo de aplicación.
const DOMINIO = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
export const ESQUEMA_RECHAZADO = "open_scheme_refused: use an HTTP or HTTPS link or a mailto draft";
export const ENLACE_INVALIDO = "open_invalid_url: check the address and encode spaces as %20";

const SUFIJOS_LOCALES = [".app", ".exe", ".txt", ".md", ".pdf", ".docx", ".xlsx"];
const PREFIJOS_PAQUETE = ["com.", "org.", "net.", "io."];

/**
 * Reconoce esquemas explícitos (aunque sean inválidos, para que el planificador no los reintente).
 * Un nombre suelto se vuelve enlace https solo si es un host con un dominio de primer nivel real:
 * «budget.csv» o «Notas» siguen siendo nombres que el ejecutor resuelve como app o carpeta.
 */
export function enlaceInstantaneo(nombre: string): string | null {
  const host = nombre.split(/[/#?]/, 1)[0];
  const dosPuntos = host.indexOf(":");
  const dominio = dosPuntos >= 0 ? host.slice(0, dosPuntos) : host;
  const puerto = dosPuntos >= 0 ? host.slice(dosPuntos + 1) : "";
  const bajo = dominio.toLowerCase();
  // Se respetan los identificadores de paquete y nombres locales comunes como Notas.app.
  let local = PREFIJOS_PAQUETE.some((p) => bajo.startsWith(p)) && bajo.split(".").length - 1 >= 2;
  local = local || SUFIJOS_LOCALES.some((s) => bajo.endsWith(s));
  const ultimo = bajo.slice(bajo.lastIndexOf(".") + 1);
  const real = DOMINIOS_PRIMER_NIVEL.has(ultimo);
  if (!local && real && DOMINIO.test(dominio) && (!puerto || esDecimal(puerto))) return "https://" + nombre;
  if (ESQUEMA.test(nombre)) return nombre;
  return null;
}

/** `urllib.parse.unquote`: secuencias %XX en UTF-8, con reemplazo si no son válidas. */
function desescapar(s: string): string {
  return s.replace(/(?:%[0-9a-fA-F]{2})+/g, (trozo) => {
    const bytes = new Uint8Array(trozo.length / 3);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(trozo.slice(3 * i + 1, 3 * i + 3), 16);
    return new TextDecoder("utf-8").decode(bytes);
  });
}

interface UrlPartida {
  esquema: string;
  red: string;
  ruta: string;
  consulta: string;
}

/** Lo que hace falta de `urllib.parse.urlsplit` (con sus errores) para http, https y mailto. */
function partirUrl(url: string): UrlPartida | null {
  let resto = url;
  let esquema = "";
  const i = resto.indexOf(":");
  if (i > 0 && /^[A-Za-z]/.test(resto) && /^[A-Za-z0-9+.-]+$/.test(resto.slice(0, i))) {
    esquema = resto.slice(0, i).toLowerCase();
    resto = resto.slice(i + 1);
  }
  let red = "";
  if (resto.startsWith("//")) {
    const corte = resto.slice(2).search(/[/?#]/);
    red = corte >= 0 ? resto.slice(2, 2 + corte) : resto.slice(2);
    resto = corte >= 0 ? resto.slice(2 + corte) : "";
    const abre = red.includes("[");
    const cierra = red.includes("]");
    if (abre !== cierra) return null;
    if (abre && !hostEntreCorchetesValido(red)) return null;
  }
  const almohadilla = resto.indexOf("#");
  if (almohadilla >= 0) resto = resto.slice(0, almohadilla);
  let consulta = "";
  const interrogacion = resto.indexOf("?");
  if (interrogacion >= 0) {
    consulta = resto.slice(interrogacion + 1);
    resto = resto.slice(0, interrogacion);
  }
  if (!redValidaNfkc(red)) return null;
  return { esquema, red, ruta: resto, consulta };
}

function redValidaNfkc(red: string): boolean {
  if (!red || /^[\x00-\x7f]*$/.test(red)) return true;
  const n = red.replace(/[@:#?]/g, "");
  const normal = n.normalize("NFKC");
  if (n === normal) return true;
  return !/[/?#@:]/.test(normal);
}

function hostEntreCorchetesValido(red: string): boolean {
  const hostYPuerto = red.slice(red.lastIndexOf("@") + 1);
  const a = hostYPuerto.indexOf("[");
  if (a < 0) return true;
  if (a > 0) return false;
  const c = hostYPuerto.indexOf("]");
  const host = hostYPuerto.slice(1, c);
  const tras = hostYPuerto.slice(c + 1);
  if (tras && !tras.startsWith(":")) return false;
  if (/^[vV]/.test(host)) return /^[vV][a-fA-F0-9]+\.[^\n]+$/.test(host);
  return esIpv6(host);
}

function esIpv6(host: string): boolean {
  const [dir, zona] = host.split("%", 2);
  if (zona !== undefined && !zona) return false;
  let grupos = dir.split(":");
  const ultimo = grupos[grupos.length - 1];
  let extra = 0;
  if (ultimo.includes(".")) {
    const partes = ultimo.split(".");
    if (partes.length !== 4 || partes.some((p) => !/^\d{1,3}$/.test(p) || Number(p) > 255 || (p.length > 1 && p[0] === "0"))) return false;
    grupos = grupos.slice(0, -1);
    extra = 2;
  }
  const doble = dir.indexOf("::");
  if (doble !== dir.lastIndexOf("::")) return false;
  const validos = (gs: string[]) => gs.every((g) => /^[0-9a-fA-F]{1,4}$/.test(g));
  if (doble >= 0) {
    const [izq, der] = dir.split("::");
    const gi = izq ? izq.split(":") : [];
    let gd = der ? der.split(":") : [];
    if (extra) gd = gd.slice(0, -1);
    return validos(gi) && validos(gd) && gi.length + gd.length + extra <= 7;
  }
  return validos(grupos) && grupos.length + extra === 8;
}

const MAILTO_RUTA = rx(`^[^@/:,;?&%]+@(?:${W}|[.-])+$`);
const PROHIBIDOS = rx(`${S}|[\\\\"<>]|%(?![0-9a-fA-F]{2})`);

/** `null` si `nombre` se puede abrir; si no, el motivo. Los nombres de app y carpeta pasan tal cual. */
export function errorDeEnlace(nombre: string): string | null {
  const n = quitarEspacios(nombre);
  if (!ESQUEMA.test(n)) return null;
  const esquema = n.slice(0, n.indexOf(":")).toLowerCase();
  if (esquema !== "http" && esquema !== "https" && esquema !== "mailto") return ESQUEMA_RECHAZADO;
  if (PROHIBIDOS.test(n) || !esImprimible(desescapar(n))) return ENLACE_INVALIDO;
  const url = partirUrl(n);
  if (!url) return ENLACE_INVALIDO;
  if (url.esquema === "mailto") {
    // Solo los campos normales de un borrador: nunca opciones arbitrarias del cliente de correo.
    if (n.slice(7).startsWith("//") || n.includes("#") || !MAILTO_RUTA.test(url.ruta)) return ENLACE_INVALIDO;
    if (url.consulta) {
      for (const campo of url.consulta.split("&")) {
        const clave = campo.split("=", 1)[0].toLowerCase();
        if ((clave !== "subject" && clave !== "body") || !campo.includes("=")) return ENLACE_INVALIDO;
      }
    }
    return null;
  }
  const hostInfo = url.red.slice(url.red.lastIndexOf("@") + 1);
  let host: string;
  let puerto: string;
  const corchete = hostInfo.indexOf("[");
  if (corchete >= 0) {
    const dentro = hostInfo.slice(corchete + 1);
    const cierre = dentro.indexOf("]");
    host = cierre >= 0 ? dentro.slice(0, cierre) : dentro;
    const tras = cierre >= 0 ? dentro.slice(cierre + 1) : "";
    puerto = tras.includes(":") ? tras.slice(tras.indexOf(":") + 1) : "";
  } else {
    const dp = hostInfo.indexOf(":");
    host = dp >= 0 ? hostInfo.slice(0, dp) : hostInfo;
    puerto = dp >= 0 ? hostInfo.slice(dp + 1) : "";
  }
  if (puerto && !/^[0-9]+$/.test(puerto)) return ENLACE_INVALIDO;
  if (puerto && Number(puerto) > 65535) return ENLACE_INVALIDO;
  if (!host || url.red.includes("@") || url.red.includes("%") || (puerto && Number(puerto) === 0) || url.red.endsWith(":")) {
    return ENLACE_INVALIDO;
  }
  return null;
}
