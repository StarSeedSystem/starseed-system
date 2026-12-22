/**
 * firma-puente — firma de las peticiones del puente local de una neurona (PTE1222A).
 *
 * SOLO DE SERVIDOR (usa `node:crypto`): nunca lo importa un componente de cliente. No lleva
 * `import "server-only"` porque las pruebas de las rutas que lo usen no podrían cargarlo.
 *
 * El puente local y el servidor YA tienen la clave de servicio. Se usa para firmar y nunca
 * viaja: por la red solo van la neurona, el instante y la firma. Este módulo no escribe nada
 * en registros ni devuelve el motivo de un rechazo.
 *
 * Firma = HMAC-SHA256 hexadecimal de `${t}.${ruta}.${neuronId}.${sha256(cuerpo)}`, con `t` en
 * segundos enteros desde 1970 y `ruta` con sus parámetros (`/api/x?y=1`). Dentro de los 300 s
 * la misma petición se puede repetir: quien la reciba debe poder aplicarla dos veces sin daño.
 */
import { createHash, createHmac, timingSafeEqual } from "node:crypto";

export const CABECERA_NEURONA = "x-starseed-neurona";
export const CABECERA_T = "x-starseed-t";
export const CABECERA_FIRMA_PUENTE = "x-starseed-firma";

/** Segundos que vale una firma, hacia el pasado y hacia el futuro. */
export const CADUCIDAD_FIRMA_S = 300;

export interface DatosFirmaPuente {
  neuronId: string;
  /** Ruta de la petición con sus parámetros, sin el dominio. */
  ruta: string;
  /** Cuerpo exacto que viaja; cadena vacía si no hay. */
  cuerpo: string | Uint8Array;
  /** Instante de la firma, en segundos enteros desde 1970. */
  t: number;
}

export interface OpcionesFirmaPeticion {
  /** Por defecto, la clave de servicio del entorno. */
  secreto?: string;
  /** Instante actual en milisegundos; por defecto, ahora. */
  ahoraMs?: number;
}

/** Sin puntos ni espacios: el punto separa los campos y no puede haber dos lecturas del texto. */
const NEURONA_VALIDA = /^[A-Za-z0-9_-]{1,128}$/;
const FIRMA_VALIDA = /^[0-9a-f]{64}$/;
const T_VALIDO = /^\d{1,12}$/;

/** Firma hexadecimal de la petición. Sin secreto devuelve una cadena vacía, que nunca verifica. */
export function firmarPuente({ neuronId, ruta, cuerpo, t }: DatosFirmaPuente, secreto: string): string {
  if (!secreto) return "";
  const huella = createHash("sha256").update(cuerpo).digest("hex");
  return createHmac("sha256", secreto).update(`${t}.${ruta}.${neuronId}.${huella}`).digest("hex");
}

/** Cierto solo si la firma corresponde a los datos y no ha caducado. Nunca lanza. */
export function verificarPuente(
  datos: DatosFirmaPuente,
  firma: string | null | undefined,
  secreto: string | null | undefined,
  ahoraMs: number = Date.now(),
): boolean {
  if (!secreto || !firma || !FIRMA_VALIDA.test(firma)) return false;
  if (!NEURONA_VALIDA.test(datos.neuronId) || !Number.isSafeInteger(datos.t)) return false;
  // Escrito en positivo: si `ahoraMs` no es un número, la comparación es falsa y se rechaza.
  const vigente = Math.abs(Math.floor(ahoraMs / 1000) - datos.t) <= CADUCIDAD_FIRMA_S;
  if (!vigente) return false;
  const esperada = firmarPuente(datos, secreto);
  return timingSafeEqual(Buffer.from(firma, "hex"), Buffer.from(esperada, "hex"));
}

/**
 * Lee las cabeceras de una petición y devuelve la neurona verificada, o `null`.
 * `cuerpo` es el texto tal como llegó (`await req.text()`), no un JSON vuelto a escribir.
 * Dice qué neurona firma; quien llama comprueba después de qué cuenta es.
 */
export function firmaDePeticion(
  req: Pick<Request, "headers" | "url">,
  cuerpo: string | Uint8Array,
  opciones: OpcionesFirmaPeticion = {},
): string | null {
  const neuronId = req.headers.get(CABECERA_NEURONA);
  const t = req.headers.get(CABECERA_T);
  if (!neuronId || !t || !T_VALIDO.test(t)) return null;
  const { pathname, search } = new URL(req.url);
  const secreto = opciones.secreto ?? process.env.SUPABASE_SERVICE_ROLE_KEY;
  const datos = { neuronId, ruta: `${pathname}${search}`, cuerpo, t: Number(t) };
  const firma = req.headers.get(CABECERA_FIRMA_PUENTE);
  return verificarPuente(datos, firma, secreto, opciones.ahoraMs) ? neuronId : null;
}
