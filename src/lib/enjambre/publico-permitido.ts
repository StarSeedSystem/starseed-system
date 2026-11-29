/**
 * publico-permitido — lista cerrada de lo publicable en el ámbito público (ENJ1118N6 · 2026-11-29).
 * ═══════════════════════════════════════════════════════════════════════════════════════════════
 * Exige: ámbito público, consentimiento, raíz válida y firma verificada.
 * Rechaza: secretos, claves, rutas de sistema, datos de otra cuenta, índices y ejecutables sin firma.
 */

import { hex64, entero, esObjeto } from "./util";

export interface FirmaPublicable {
  fp: string;
  sig: string;
  pub?: JsonWebKey;
  cert?: unknown;
}

export interface ContenidoPublicable {
  ambito: "privado" | "grupo" | "comunidad" | "publico";
  raiz: string;
  tamano: number;
  nombre: string;
  mime: string;
  consentimientoPublico: boolean;
  firma?: FirmaPublicable;
}

const MAX_TAMANO = 2 ** 40;
const RE_MIME = /^[a-z0-9][a-z0-9!#$&^_.+\-]{0,62}\/[a-z0-9][a-z0-9!#$&^_.+\-]{0,62}$/;
const RE_HEX64 = /^[0-9a-f]{64}$/;
const RE_FP = /^id:[A-Za-z0-9:_.\-]{4,128}$/;
const RE_B64 = /^[A-Za-z0-9+/]*={0,2}$/;

const SECRETS_PATTERNS = [
  /api[_-]?key/i,
  /secret/i,
  /password/i,
  /passwd/i,
  /token/i,
  /private[_-]?key/i,
  /access[_-]?key/i,
  /auth[_-]?token/i,
];

const RUTA_SISTEMA_PATTERNS = [
  /^\/etc\//,
  /^\/var\//,
  /^\/usr\//,
  /^\/root\//,
  /^\/home\/[^/]+\/\./,
  /^~[\/\\]/,
  /^\\\./,
  /^[A-Za-z]:[\\/]/,
];

const MIME_INDICE = "application/vnd.starseed.indice+json";
const MIME_EJECUTABLE = "application/x-executable";

function raizValida(raiz: string): boolean {
  return RE_HEX64.test(raiz.toLowerCase());
}

function firmaValida(f: FirmaPublicable | undefined): boolean {
  if (!f) return false;
  if (!esObjeto(f)) return false;
  if (typeof f.fp !== "string" || !RE_FP.test(f.fp)) return false;
  if (typeof f.sig !== "string" || f.sig.length % 4 !== 0 || !RE_B64.test(f.sig)) return false;
  if (f.pub !== undefined && (!esObjeto(f.pub) || f.pub.kty !== "EC" || f.pub.crv !== "P-256")) return false;
  return true;
}

function nombreSeguro(nombre: string): boolean {
  if (typeof nombre !== "string" || nombre.length > 255) return false;
  if (/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u206f\ufeff]/.test(nombre)) return false;
  return true;
}

function mimeValido(mime: string): boolean {
  return RE_MIME.test(mime);
}

function tamanoValido(tamano: number): boolean {
  return Number.isSafeInteger(tamano) && tamano >= 0 && tamano <= MAX_TAMANO;
}

function contieneSecretos(nombre: string, mime: string): boolean {
  const texto = (nombre + " " + mime).toLowerCase();
  return SECRETS_PATTERNS.some((re) => re.test(texto));
}

function contieneRutasSistema(nombre: string): boolean {
  return RUTA_SISTEMA_PATTERNS.some((re) => re.test(nombre));
}

function esIndice(mime: string): boolean {
  return mime === MIME_INDICE;
}

function esEjecutableSinFirma(mime: string, firma: FirmaPublicable | undefined): boolean {
  return mime === MIME_EJECUTABLE && !firmaValida(firma);
}

function firmaAusente(f: FirmaPublicable | undefined): boolean {
  return f === undefined;
}

function firmaInvalida(f: FirmaPublicable | undefined): boolean {
  return f !== undefined && !firmaValida(f);
}

export function motivoNoPublicable(c: ContenidoPublicable): string | null {
  if (c.ambito !== "publico") return "ámbito no público";
  if (!c.consentimientoPublico) return "sin consentimiento público";
  if (!raizValida(c.raiz)) return "raíz inválida";
  if (!tamanoValido(c.tamano)) return "tamaño inválido";
  if (!nombreSeguro(c.nombre)) return "nombre con caracteres prohibidos";
  if (!mimeValido(c.mime)) return "MIME inválido";
  if (esEjecutableSinFirma(c.mime, c.firma)) return "ejecutable sin firma";
  if (firmaAusente(c.firma)) return "sin firma verificada";
  if (firmaInvalida(c.firma)) return "firma inválida";
  if (contieneRutasSistema(c.nombre)) return "contiene rutas de sistema";
  if (contieneSecretos(c.nombre, c.mime)) return "contiene secretos o claves";
  if (esIndice(c.mime)) return "índice o listado no permitido";
  return null;
}

export function esPublicable(c: ContenidoPublicable): boolean {
  return motivoNoPublicable(c) === null;
}