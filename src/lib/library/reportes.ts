/**
 * Biblioteca · REPORTES PRIVADOS de fallo o mal uso (puro, sin Node ni React).
 * Contrato: architecture/centro-creacion-biblioteca-calendarios-1218.md §3.
 * Nunca se guardan en los comentarios ni se leen desde la ficha pública:
 * van solo a quien mantiene ESA versión del paquete.
 */

export const ID_PAQUETE_OS = "starseed-os";
export const MAX_CAMPO_REPORTE = 10 * 1024;
export const TIPOS_REPORTE = ["fallo", "mal-uso"] as const;
export type TipoReporte = (typeof TIPOS_REPORTE)[number];

export interface Reporte {
  paqueteId: string;
  version: string;
  tipo: TipoReporte;
  plataforma: string;
  descripcion: string;
  pasos?: string;
  /** Solo si la persona marcó aceptar. */
  registros?: string;
  contacto?: string;
}

export type ResultadoReporte =
  | { ok: true; reporte: Reporte }
  | { ok: false; errores: string[] };

/** A dónde va el reporte: los mantenedores del manifiesto o la cola de la dirección. */
export type DestinoReporte =
  | { via: "cola-os"; archivo: string; avisarDirector: true }
  | { via: "mantenedores"; mantenedores: string[] }
  | { via: "sin-destino"; motivo: string };

export const ARCHIVO_COLA_OS = "starseed_memory_root/olas/reportes-biblioteca.jsonl";

const MARCA = "[tachado]";
// Claves con forma de clave: prefijos conocidos y pares nombre=valor largos.
const PATRONES_SECRETO: RegExp[] = [
  /\b(?:sk|gsk|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{16,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{12,}/gi,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{5,}/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b([A-Z][A-Z0-9_]*(?:KEY|TOKEN|SECRET|PASSWORD))\s*[=:]\s*\S+/g,
];
const PATRON_CORREO = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;

/** Tacha claves con forma de clave y correos. */
export function tacharSensibles(texto: string): string {
  let t = texto;
  for (const p of PATRONES_SECRETO) t = t.replace(p, MARCA);
  return t.replace(PATRON_CORREO, MARCA);
}

function campo(v: unknown): string {
  return typeof v === "string" ? v.trim().slice(0, MAX_CAMPO_REPORTE) : "";
}

/** Valida, recorta (10 KB por campo) y tacha registros. `aceptaRegistros` lo marca la persona. */
export function validarReporte(entrada: unknown): ResultadoReporte {
  const e = (entrada && typeof entrada === "object" ? entrada : {}) as Record<string, unknown>;
  const errores: string[] = [];
  const paqueteId = campo(e.paqueteId);
  const version = campo(e.version);
  const plataforma = campo(e.plataforma);
  const descripcion = campo(e.descripcion);
  const tipo = TIPOS_REPORTE.find((t) => t === e.tipo);
  if (!paqueteId) errores.push("Falta el paquete.");
  if (!version) errores.push("Falta la versión.");
  if (!tipo) errores.push("El tipo debe ser «fallo» o «mal-uso».");
  if (!plataforma) errores.push("Falta la plataforma.");
  if (!descripcion) errores.push("Falta la descripción.");
  if (errores.length || !tipo) return { ok: false, errores };
  const reporte: Reporte = { paqueteId, version, tipo, plataforma, descripcion };
  const pasos = campo(e.pasos);
  const contacto = campo(e.contacto);
  const registros = e.aceptaRegistros === true ? tacharSensibles(campo(e.registros)) : "";
  if (pasos) reporte.pasos = pasos;
  if (registros) reporte.registros = registros;
  if (contacto) reporte.contacto = contacto;
  return { ok: true, reporte };
}

/** Destino según el manifiesto: StarSeed OS → cola de la dirección; otros → sus mantenedores. */
export function destinoDeReporte(paqueteId: string, mantenedores: readonly string[]): DestinoReporte {
  if (paqueteId === ID_PAQUETE_OS) {
    return { via: "cola-os", archivo: ARCHIVO_COLA_OS, avisarDirector: true };
  }
  const lista = mantenedores.map((m) => m.trim()).filter(Boolean);
  if (lista.length === 0) {
    return { via: "sin-destino", motivo: "El manifiesto de este paquete no declara mantenedores." };
  }
  return { via: "mantenedores", mantenedores: lista };
}
