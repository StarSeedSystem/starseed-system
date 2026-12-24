/**
 * puerta/prueba-internet — piezas de la prueba de internet compartido por una puerta (LAB1220D · 2026-12-21).
 *
 *  · Lista CERRADA de URLs de prueba propias (el OS desplegado): la orden de prueba nunca trae una URL libre, así la
 *    prueba no se convierte en un proxy abierto. Los tamaños conocidos son los de `public/` (lo comprueba la prueba).
 *  · `motivoDePuerta`: el motivo crudo de la puerta, del relevo o del túnel → el de la prueba (`politica-denegada`,
 *    `cupo-agotado` o el mismo, saneado).
 *  · Sesión de prueba: fija la ruta (puerta, relevo, carril) SOLO para la petición que lleva su token (LAB1221), al host
 *    de prueba y con caducidad; `puente-local` la consulta al abrir el túnel y anota en ella la ruta real o el motivo del
 *    fallo. El resto del tráfico (también el real al mismo host) no se toca.
 *
 * Puro: sin `node:*`, sin red ni disco (lo importan la app y el banco de llamadas, que van al navegador).
 */

import type { Carril } from "@/lib/malla/puerta/politica";

export const ORIGEN_PRUEBA_INTERNET = "https://starseed-os.vercel.app";
export const HOST_PRUEBA = "starseed-os.vercel.app";

export interface RecursoPruebaInternet {
  ruta: string;
  /** Tamaño conocido en bytes; `null` = variable (se mide, no se compara). */
  bytes: number | null;
}

export const RECURSOS_PRUEBA_INTERNET: readonly RecursoPruebaInternet[] = [
  { ruta: "/version.json", bytes: null },
  { ruta: "/favicon-48.png", bytes: 3581 },
  { ruta: "/starseed-symbol-192.png", bytes: 19288 },
  { ruta: "/icon.png", bytes: 160418 },
];

export const urlDeRecurso = (r: RecursoPruebaInternet): string => `${ORIGEN_PRUEBA_INTERNET}${r.ruta}`;

export const URLS_PRUEBA_INTERNET: readonly string[] = RECURSOS_PRUEBA_INTERNET.map(urlDeRecurso);

/** El recurso de esa URL EXACTA de la lista, o null. */
export function recursoPorUrl(url: unknown): RecursoPruebaInternet | null {
  if (typeof url !== "string") return null;
  return RECURSOS_PRUEBA_INTERNET.find((r) => urlDeRecurso(r) === url) ?? null;
}

/** El recurso de tamaño conocido más pequeño con al menos `bytes`; null si ninguno llega. */
export function recursoPorBytes(bytes: number): RecursoPruebaInternet | null {
  const conocidos = RECURSOS_PRUEBA_INTERNET.filter((r) => r.bytes !== null && r.bytes >= bytes).sort((a, b) => (a.bytes as number) - (b.bytes as number));
  return conocidos[0] ?? null;
}

/** Recurso por defecto de la orden (sin `bytes` ni `url`): el más ligero, `/version.json`. */
export const RECURSO_PRUEBA_DEFECTO: RecursoPruebaInternet = RECURSOS_PRUEBA_INTERNET[0];

/** Mayor tamaño conocido de la lista (tope del campo `bytes` de la orden). */
export const BYTES_MAX_PRUEBA_INTERNET = Math.max(...RECURSOS_PRUEBA_INTERNET.map((r) => r.bytes ?? 0));

/* ── Motivos ── */

/** Lo que niega una política (de la puerta, del relevo o la propia de quien pide). */
const MOTIVOS_POLITICA = new Set(["apagada", "revocada", "otra-cuenta", "rele-no-permitido", "puerto-no-permitido", "desactivado", "uso-desactivado", "red-medida", "host-no-permitido"]);
/** Lo que agota un cupo: cuota diaria del ámbito, tope de datos móviles o ración del modo banco. */
const MOTIVOS_CUPO = new Set(["cuota", "tope-movil", "banco"]);

export function motivoDePuerta(crudo: string): string {
  const m = String(crudo ?? "").toLowerCase().trim();
  if (MOTIVOS_POLITICA.has(m)) return "politica-denegada";
  if (MOTIVOS_CUPO.has(m)) return "cupo-agotado";
  const limpio = m.replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "").slice(0, 40);
  return limpio || "fallo";
}

/** Carril de la puerta para el carril de la orden (`auto` = sin fijar). */
export function carrilDeVia(via: string | undefined): Carril | null {
  if (!via || via === "auto") return null;
  if (via.startsWith("ble-")) return "bluetooth";
  if (via.startsWith("wifi-")) return "wifiP2p";
  if (via === "lan-tcp") return "redLocal";
  return null;
}

/**
 * LAB1221 · la vía que se informa a partir del carril REAL del túnel, sin modo inventado: «lan-tcp» (red local),
 * «bluetooth» o «wifiP2p» (la familia, el túnel no sabe el modo) o «sin-medir».
 */
export function viaMedidaDeCarril(c: Carril | null): string {
  if (c === "redLocal") return "lan-tcp";
  return c ?? "sin-medir";
}

/** LAB1221 · la familia de carril de una vía medida (o de una vía de la orden); null si no se midió. */
export function carrilDeViaMedida(via: string | undefined): Carril | null {
  if (via === "bluetooth" || via === "wifiP2p" || via === "redLocal") return via;
  return carrilDeVia(via);
}

/* ── Sesión de prueba (una a la vez: el banco ejecuta las órdenes de una en una) ── */

export interface SesionPruebaInternet {
  /** LAB1221 · token propio de esta ejecución: viaja en SU petición y solo esa toma la ruta fijada. */
  token: string;
  host: string;
  puerta: string;
  relevo: string | null;
  carril: Carril | null;
  hasta: number;
  /** Ruta real del túnel abierto (la anota `puente-local`). */
  apertura: { puerta: string; vecino: string; enlace: string; saltos: number } | null;
  /** Motivo de la puerta si el túnel no abrió. */
  error: string | null;
  /** Motivo con el que se cerró el túnel (p. ej. «cuota» a media descarga). */
  cierre: string | null;
}

let sesion: SesionPruebaInternet | null = null;

function tokenNuevo(): string {
  const b = new Uint8Array(18);
  globalThis.crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function abrirSesionPruebaInternet(p: { host: string; puerta: string; relevo: string | null; carril: Carril | null; hasta: number }): SesionPruebaInternet {
  if (p.host.toLowerCase() !== HOST_PRUEBA) throw new Error("host-no-de-prueba");
  sesion = { token: tokenNuevo(), host: HOST_PRUEBA, puerta: p.puerta, relevo: p.relevo, carril: p.carril, hasta: p.hasta, apertura: null, error: null, cierre: null };
  return sesion;
}

export function cerrarSesionPruebaInternet(s: SesionPruebaInternet): void {
  if (sesion === s) sesion = null;
}

/**
 * La sesión vigente para ESA petición: mismo host y el token de la sesión (el que la página mandó con su petición). Sin
 * token, con otro (una ejecución anterior) o caducada → null: el tráfico real a ese host sigue su ruta de siempre.
 */
export function sesionPruebaPara(host: string, token: unknown, ahora: number = Date.now()): SesionPruebaInternet | null {
  const s = sesion;
  if (!s || typeof token !== "string" || token !== s.token || s.host !== String(host).toLowerCase() || ahora > s.hasta) return null;
  return s;
}

/* ── PSP1224A · sesión de descarga: un archivo grande por varias neuronas ── */

/** El archivo grande de la prueba (lo publica el OS; la prueba comprueba tamaño y huella contra `public/`). */
export const ARCHIVO_GRANDE_PRUEBA = {
  ruta: "/otros-sistemas/python.sqsh",
  bytes: 8_585_216,
  sha256: "7a0437528b2b7f5172ddadb7c8368cf25c07a3a8390b8549a10c6cbf74a47b4a",
} as const;

export interface SesionDescarga {
  token: string;
  host: string;
  hasta: number;
  /** Neuronas que esta descarga ya no puede usar. */
  excluir: Set<string>;
  /** Túneles abiertos ahora, por neurona de salida. */
  abiertos: Set<{ puerta: string; cerrar: () => void }>;
  /** Bytes que trajo cada neurona de salida. */
  usadas: Map<string, number>;
  error: string | null;
}

let descarga: SesionDescarga | null = null;

/** Una a la vez, como la otra: el banco ejecuta las pruebas de una en una. */
export function abrirSesionDescarga(hasta: number): SesionDescarga {
  descarga = { token: tokenNuevo(), host: HOST_PRUEBA, hasta, excluir: new Set(), abiertos: new Set(), usadas: new Map(), error: null };
  return descarga;
}

export function cerrarSesionDescarga(s: SesionDescarga): void {
  if (descarga === s) descarga = null;
}

export function sesionDescargaPara(host: string, token: unknown, ahora: number = Date.now()): SesionDescarga | null {
  const s = descarga;
  return s && token === s.token && s.host === String(host).toLowerCase() && ahora <= s.hasta ? s : null;
}

/** Quita una neurona de esta descarga: cierra sus túneles y no la vuelve a usar. No la toca para nada más. */
export function quitarDeDescarga(s: SesionDescarga, puerta: string): void {
  s.excluir.add(puerta);
  for (const t of [...s.abiertos]) if (t.puerta === puerta) t.cerrar();
}

/** Opciones de `abrirTunel` que fija una sesión. */
export function rutaDeSesion(s: SesionPruebaInternet): { soloPuerta: string; soloVecino: string; soloCarril?: Carril } {
  return { soloPuerta: s.puerta, soloVecino: s.relevo ?? s.puerta, ...(s.carril ? { soloCarril: s.carril } : {}) };
}
