/**
 * internet-gratuito/ajustes — términos aceptados y límites de ESTE aparato (INT1222).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §1. Los límites y los permisos de datos son de este aparato y no
 * se copian a otros. Aceptar los ajustes automáticos sí es de la cuenta: `eleccion-cuenta.ts`.
 */

import type { AjustesPuerta, AjustePublico } from "@/lib/malla/puerta/politica";
import { CUENTAS } from "./datos-moviles";
import { ANTENAS, type Antena, type PermisoLimitada } from "./limites-antena";

export const CLAVE_INTERNET_GRATUITO = "starseed.internet-gratuito.v1";
/** Subir este número vuelve a pedir la aceptación. */
export const VERSION_TERMINOS = 2;

export const TERMINOS: readonly string[] = [
  "Mientras esté encendido, este aparato es router de la malla pública: por sus antenas pasan datos cifrados de otras personas.",
  "En cada antena, lo que usas de la malla y lo que ofreces tienen el mismo límite por segundo. Se ajusta solo a la capacidad y a la batería, y puedes bajarlo.",
  "Si tu conexión no tiene límite de datos, se comparte con la malla. Los datos móviles limitados no se comparten, salvo que escribas tú una velocidad y un tope de datos.",
  "Se une sin preguntar a las neuronas de otras cuentas y al Wi-Fi gratuito de StarSeed que tenga cerca. Esa unión solo lleva internet: no ven quién eres ni tus archivos.",
  "Otras personas saldrán a internet por tu conexión. Tu red local y tus aparatos no quedan a su alcance. Comprueba que tu operador permite compartirla.",
  "Puedes apagarlo cuando quieras: dejas de ofrecer y de usar la malla pública a la vez.",
];

export interface AjustesGratuito {
  v: 1;
  terminos: { version: number; en: number } | null;
  /** Límite a mano por antena, en kb/s y en cada sentido. Ausente = automático. */
  manualKbps: Partial<Record<Antena, number>>;
  /** Permiso escrito a mano para prestar una conexión limitada. `null` = nunca. */
  limitada: PermisoLimitada | null;
  /** Avisar cuando este aparato empiece a usar datos móviles. */
  avisarMoviles: boolean;
  /** Capa pública que había antes de encender, para devolverla al apagar. */
  anterior: AjustePublico | null;
}

export const GRATUITO_APAGADO: AjustesGratuito = { v: 1, terminos: null, manualKbps: {}, limitada: null, avisarMoviles: true, anterior: null };

const positivo = (x: unknown, max: number): number | null =>
  typeof x === "number" && Number.isFinite(x) && x > 0 ? Math.min(max, Math.round(x)) : null;

/** Cualquier cosa guardada → ajustes válidos. Lo dudoso queda apagado. */
export function sanearGratuito(crudo: unknown): AjustesGratuito {
  if (!crudo || typeof crudo !== "object") return { ...GRATUITO_APAGADO };
  const o = crudo as Record<string, unknown>;
  const t = o.terminos as { version?: unknown; en?: unknown } | null | undefined;
  const manual = (o.manualKbps && typeof o.manualKbps === "object" ? o.manualKbps : {}) as Record<string, unknown>;
  const manualKbps: AjustesGratuito["manualKbps"] = {};
  for (const a of ANTENAS) {
    const n = positivo(manual[a], 1_000_000);
    if (n !== null) manualKbps[a] = n;
  }
  // `mbDia`: así se guardaba cuando el tope solo podía ser al día (hasta INT1222-Z).
  const l = o.limitada as { [K in keyof PermisoLimitada | "mbDia"]?: unknown } | null | undefined;
  const kbps = positivo(l?.kbps, 1_000_000);
  const mb = positivo(l?.mb ?? l?.mbDia, 1_000_000);
  const ant = o.anterior as AjustePublico | null | undefined;
  return {
    v: 1,
    terminos: t && t.version === VERSION_TERMINOS && typeof t.en === "number" ? { version: VERSION_TERMINOS, en: t.en } : null,
    manualKbps,
    limitada: kbps !== null && mb !== null
      ? { kbps, mb, cada: l?.cada === "mes" ? "mes" : "dia", cuenta: CUENTAS.find((c) => c === l?.cuenta) ?? "compartido", alLlegar: l?.alLlegar === "apagar" ? "apagar" : "parar" }
      : null,
    avisarMoviles: o.avisarMoviles !== false,
    anterior: ant && typeof ant === "object" && ant.topes && typeof ant.ofrecer === "boolean" && typeof ant.usar === "boolean" ? ant : null,
  };
}

export const gratuitoActivo = (g: AjustesGratuito): boolean => g.terminos !== null;

/** Con el límite por segundo puesto, el tope diario público solo es una red de seguridad. */
const TOPES_ACTIVO = { bytesDia: 20 * 1024 ** 3, bateriaMin: 0.3, permitirRedMedida: false, maxTuneles: 40 };

/** Aceptar los términos enciende ofrecer Y usar. */
export function encender(g: AjustesGratuito, puerta: AjustesPuerta, ahora: number): { gratuito: AjustesGratuito; puerta: AjustesPuerta } {
  return {
    gratuito: { ...g, terminos: { version: VERSION_TERMINOS, en: ahora }, anterior: gratuitoActivo(g) ? g.anterior : puerta.publica },
    puerta: { ...puerta, publica: { ofrecer: true, usar: true, topes: { ...TOPES_ACTIVO } } },
  };
}

/** Apagar deja la capa pública como estaba antes de encender. Los límites escritos a mano se conservan. */
export function apagar(g: AjustesGratuito, puerta: AjustesPuerta): { gratuito: AjustesGratuito; puerta: AjustesPuerta } {
  return {
    gratuito: { ...g, terminos: null, anterior: null },
    puerta: { ...puerta, publica: g.anterior ?? { ...puerta.publica, ofrecer: false, usar: false } },
  };
}

type Almacen = Pick<Storage, "getItem" | "setItem">;
const almacenLocal = (): Almacen | null => {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
};

export function leerGratuito(almacen: Almacen | null = almacenLocal()): AjustesGratuito {
  try {
    return sanearGratuito(JSON.parse(almacen?.getItem(CLAVE_INTERNET_GRATUITO) ?? "null"));
  } catch {
    return { ...GRATUITO_APAGADO };
  }
}

export function guardarGratuito(g: AjustesGratuito, almacen: Almacen | null = almacenLocal()): boolean {
  try {
    if (!almacen) return false;
    almacen.setItem(CLAVE_INTERNET_GRATUITO, JSON.stringify(g));
    return true;
  } catch {
    return false;
  }
}
