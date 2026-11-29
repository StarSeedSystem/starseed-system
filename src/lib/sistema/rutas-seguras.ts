/**
 * SEN1128 · Rutas seguras para salir de una página que cayó.
 * ============================================================================
 * La tarjeta de error de (app) ofrecía «Reintentar» e «Ir al panel»; si el panel también caía, la persona se quedaba
 * dando vueltas entre dos pantallas rotas. Aquí se recuerda (por sesión, en este aparato) por dónde pasó y qué rutas
 * cayeron, para ofrecer «Seguir sin esta página» (la última que funcionó) y un destino seguro que no sea una ruta caída.
 * Todo es local, sin red. Puro sobre el almacenamiento que se le pase; nunca lanza.
 */

export const CLAVE_HISTORIAL_RUTAS = "starseed.rutas.historial";
export const CLAVE_RUTAS_FALLIDAS = "starseed.rutas.fallidas";
/** Lo que cayó hace más de esto se vuelve a ofrecer (puede haberse arreglado al recargar). */
export const VIGENCIA_FALLO_MS = 10 * 60_000;
const MAX_HISTORIAL = 12;
/** Destinos de escape en orden de preferencia. */
export const DESTINOS_SEGUROS = ["/dashboard", "/escritorios", "/ajustes", "/"] as const;

export interface AlmacenRutas {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
}

function almacenPorDefecto(): AlmacenRutas | null {
  try {
    return typeof window !== "undefined" ? window.sessionStorage : null;
  } catch {
    return null;
  }
}

function leer<T>(alm: AlmacenRutas | null, clave: string, porDefecto: T): T {
  if (!alm) return porDefecto;
  try {
    const crudo = alm.getItem(clave);
    if (!crudo) return porDefecto;
    const v = JSON.parse(crudo) as unknown;
    return (Array.isArray(v) ? v : porDefecto) as T;
  } catch {
    return porDefecto;
  }
}

function escribir(alm: AlmacenRutas | null, clave: string, valor: unknown): void {
  if (!alm) return;
  try {
    alm.setItem(clave, JSON.stringify(valor));
  } catch {
    /* almacenamiento lleno o bloqueado: no pasa nada */
  }
}

function limpia(ruta: unknown): string | null {
  if (typeof ruta !== "string" || !ruta.startsWith("/")) return null;
  return ruta.split(/[?#]/)[0] || "/";
}

/** Apunta una ruta por la que pasó la persona (la más reciente al final, sin repetir seguidas). */
export function registrarRutaVisitada(ruta: string, alm: AlmacenRutas | null = almacenPorDefecto()): void {
  const r = limpia(ruta);
  if (!r) return;
  const hist = leer<string[]>(alm, CLAVE_HISTORIAL_RUTAS, []).filter((x) => typeof x === "string");
  if (hist[hist.length - 1] === r) return;
  escribir(alm, CLAVE_HISTORIAL_RUTAS, [...hist.filter((x) => x !== r), r].slice(-MAX_HISTORIAL));
}

interface Fallida {
  ruta: string;
  en: number;
}

/** Apunta que esta ruta cayó ahora. */
export function marcarRutaFallida(ruta: string, ahora: number = Date.now(), alm: AlmacenRutas | null = almacenPorDefecto()): void {
  const r = limpia(ruta);
  if (!r) return;
  const vigentes = leer<Fallida[]>(alm, CLAVE_RUTAS_FALLIDAS, []).filter(
    (f) => f && typeof f.ruta === "string" && typeof f.en === "number" && ahora - f.en < VIGENCIA_FALLO_MS && f.ruta !== r,
  );
  escribir(alm, CLAVE_RUTAS_FALLIDAS, [...vigentes, { ruta: r, en: ahora }].slice(-MAX_HISTORIAL));
}

/** Las rutas que cayeron hace poco. */
export function rutasFallidas(ahora: number = Date.now(), alm: AlmacenRutas | null = almacenPorDefecto()): Set<string> {
  return new Set(
    leer<Fallida[]>(alm, CLAVE_RUTAS_FALLIDAS, [])
      .filter((f) => f && typeof f.ruta === "string" && typeof f.en === "number" && ahora - f.en < VIGENCIA_FALLO_MS)
      .map((f) => f.ruta),
  );
}

/** La última ruta por la que pasó que no es esta ni cayó hace poco (null si no hay). */
export function ultimaRutaBuena(actual: string, ahora: number = Date.now(), alm: AlmacenRutas | null = almacenPorDefecto()): string | null {
  const a = limpia(actual);
  const caidas = rutasFallidas(ahora, alm);
  const hist = leer<string[]>(alm, CLAVE_HISTORIAL_RUTAS, []);
  for (let i = hist.length - 1; i >= 0; i--) {
    const r = limpia(hist[i]);
    if (r && r !== a && !caidas.has(r)) return r;
  }
  return null;
}

/** Un destino de escape que no sea esta ruta ni una que cayó hace poco (si todo cayó, la raíz). */
export function destinoSeguro(actual: string, ahora: number = Date.now(), alm: AlmacenRutas | null = almacenPorDefecto()): string {
  const a = limpia(actual);
  const caidas = rutasFallidas(ahora, alm);
  for (const d of DESTINOS_SEGUROS) if (d !== a && !caidas.has(d)) return d;
  return "/";
}
