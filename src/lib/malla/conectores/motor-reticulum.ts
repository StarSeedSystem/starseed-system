/**
 * conectores/motor-reticulum — lo que StarSeed necesita de un motor Reticulum (DSM1222 · 2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════════
 * El conector no depende de ninguna librería: habla con esta forma, que es un recorte de la API de
 * Personal RNS (`personal-rns`, MIT o Apache-2.0, reescritura en Rust que corre en Node y, por
 * WebAssembly, en el navegador). El motor se INYECTA: así el OS compila sin la dependencia, se puede
 * cambiar de motor y las pruebas usan uno falso. Solo tipos y utilidades de bytes: sin red ni DOM.
 *
 * NO se usa el código de la referencia en Python (su licencia no es libre): decisión del 08-11.
 */

type Caso<T extends string, D = undefined> = { readonly tag: T; readonly data: D };
/** Resultado de una orden del motor: «Succeeded» con su dato o «Failed» con el motivo. */
export type ResultadoMotor = Caso<"Succeeded", { readonly tag: string; readonly data?: unknown }> | Caso<"Failed", { readonly tag: string }>;

export interface RutaMotor {
  readonly destination: Uint8Array;
  readonly hops: number;
}

export type EventoMotor =
  | Caso<"SingleDelivery", { readonly plaintext: Uint8Array }>
  | Caso<"ResourceAvailable", { readonly resource: { readonly totalBytes: bigint; claim(): { readonly tag: string; readonly data: unknown } } }>
  | Caso<string, unknown>;

export interface MotorReticulum {
  registerSingleDestination(o: { appName: string; aspects: readonly string[]; appData?: Uint8Array }): { readonly tag: string; readonly data?: unknown };
  attachInterface(cfg: { readonly tag: string; readonly data?: unknown }): Promise<ResultadoMotor>;
  announce(destino: Uint8Array): Promise<ResultadoMotor>;
  requestPath(destino: Uint8Array): Promise<ResultadoMotor>;
  sendSinglePacket(destino: Uint8Array, datos: Uint8Array): Promise<ResultadoMotor>;
  establishLink(destino: Uint8Array): Promise<ResultadoMotor>;
  sendResource(enlace: Uint8Array, datos: Uint8Array): Promise<ResultadoMotor>;
  closeLink(enlace: Uint8Array): Promise<ResultadoMotor>;
  setDestinationResourceStrategy(destino: Uint8Array, estrategia: { readonly tag: string; readonly data?: unknown }): Promise<ResultadoMotor>;
  claimEvents(): { readonly tag: string; readonly data: unknown };
  hostSnapshot(): { readonly tag: string; readonly data?: unknown };
  stop(): Promise<unknown>;
}

/** Longitud de la dirección de un destino Reticulum. */
export const LARGO_DESTINO = 16;
/** Lo que cabe en un paquete suelto cifrado (medido con personal-rns 0.3.7: 383 pasa, 384 no). */
export const MAX_PAQUETE = 383;
/** Tipo (1 byte) + dirección de vuelta del que envía. */
export const CABECERA_TRAMA = 1 + LARGO_DESTINO;

export function aHex(b: Uint8Array): string {
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function deHex(h: string): Uint8Array | null {
  if (!/^[0-9a-f]{32}$/i.test(h)) return null;
  return Uint8Array.from(h.match(/../g)!, (x) => parseInt(x, 16));
}

/** Trama de StarSeed dentro de Reticulum: tipo · dirección de vuelta · datos. */
export function envolver(origen: Uint8Array, datos: string | ArrayBuffer): Uint8Array {
  const texto = typeof datos === "string";
  const cuerpo = texto ? new TextEncoder().encode(datos) : new Uint8Array(datos);
  const out = new Uint8Array(CABECERA_TRAMA + cuerpo.length);
  out[0] = texto ? 0 : 1;
  out.set(origen, 1);
  out.set(cuerpo, CABECERA_TRAMA);
  return out;
}

/** null si no es una trama nuestra (otra app de la red, versión futura o datos rotos). */
export function abrirTrama(b: Uint8Array): { origen: string; datos: string | ArrayBuffer } | null {
  if (b.length < CABECERA_TRAMA || b[0] > 1) return null;
  const origen = aHex(b.subarray(1, CABECERA_TRAMA));
  const cuerpo = b.slice(CABECERA_TRAMA);
  if (b[0] === 1) return { origen, datos: cuerpo.buffer };
  try {
    return { origen, datos: new TextDecoder("utf-8", { fatal: true }).decode(cuerpo) };
  } catch {
    return null;
  }
}
