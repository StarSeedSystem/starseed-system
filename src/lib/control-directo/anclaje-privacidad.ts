/**
 * Anclaje visual: qué captura puede salir de esta neurona y hacia quién (FFS1221-07 · FF-PRV-16, FF-CAP-19).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): el anclaje remoto en
 * claro se rechaza y el modelo externo es el último eslabón, con consentimiento.
 *
 * Falla cerrado: lo que no se sabe (cifrado, dueño de la neurona, contraseñas tapadas) cuenta como «no».
 * Puro: sin red ni efectos al importar.
 */

import { esCampoSeguro } from "./campo-seguro";
import type { Rect } from "./gramatica-tipos";
import { receptoresDe, receptoresSinConsentimiento, type AjustesControlDirecto } from "./perfil";
import { urlPermitida } from "./privacidad";
import { esSecretoDom, type InfoElemento } from "./tabla-elementos";

export type FuenteVision = "vision-local" | "vision-malla" | "externo";

/** Adónde iría la captura. Lo declara cada motor. */
export interface DestinoCaptura {
  fuente: FuenteVision;
  url?: string;
  /** El canal va cifrado de punta a punta (malla). Con `url` remota manda el protocolo. */
  cifrado?: boolean;
  /** La otra neurona es de esta misma cuenta. */
  propia?: boolean;
  /** Receptor externo que la persona acepta (`perfil.ts`). */
  receptor?: "externos-gratis" | "externos-pago";
}

export interface CapturaAnclaje {
  /** URL de datos de la imagen ya codificada. */
  imagen: string;
  /** Píxeles de la imagen: con densidad 2, el doble que el cuadro. */
  ancho: number;
  alto: number;
  contrasenasTapadas: boolean;
  /** Parte del cuadro que cubre la imagen, en píxeles del cuadro; sin ella, el cuadro entero. */
  zona?: Rect;
}

/** La tabla tal como la da `leerTablaDom`. */
export interface TablaAnclaje {
  entradas: readonly { info: InfoElemento; ref?: unknown }[];
  recortada: boolean;
  cuadro: { ancho: number; alto: number };
}

export type MotivoSalida =
  | "destino_no_local" | "destino_en_claro" | "destino_no_permitido" | "solo_local" | "capa_sin_permiso"
  | "neurona_ajena" | "sin_consentimiento" | "contrasenas_sin_tapar" | "captura_entera";

/** `ws(s)` se juzga como `http(s)`: `urlPermitida` solo conoce los segundos. */
const comoHttp = (url: string): string => url.replace(/^ws(s?):/i, "http$1:");

/** Con «solo local», `urlPermitida` deja pasar únicamente esta máquina. */
function esDeEstaMaquina(url: string, a: AjustesControlDirecto): boolean {
  return urlPermitida(comoHttp(url), { ...a, privacidad: { ...a.privacidad, soloLocal: true } });
}

function vaEnClaro(d: DestinoCaptura, a: AjustesControlDirecto): boolean {
  if (d.cifrado === false) return true;
  if (d.url && /^(?:https|wss):/i.test(d.url)) return false;
  // Una dirección de esta máquina puede reenviar: hace falta saber que lo que sigue va cifrado.
  return (d.url !== undefined && !esDeEstaMaquina(d.url, a)) || d.cifrado !== true;
}

/** `null` si la captura puede ir a ese destino; si no, por qué no. */
export function puedeSalir(captura: CapturaAnclaje, d: DestinoCaptura, a: AjustesControlDirecto): MotivoSalida | null {
  if (d.fuente === "vision-local") return d.url === undefined || esDeEstaMaquina(d.url, a) ? null : "destino_no_local";
  if (a.privacidad.soloLocal) return "solo_local";
  if (vaEnClaro(d, a)) return "destino_en_claro";

  const id = d.fuente === "vision-malla" ? "starseed" : d.receptor;
  // El receptor tiene que estar permitido en la capa de anclaje, no solo en el planificador.
  if (!receptoresDe(a).some((r) => r.id === id && r.capas.includes("anclaje"))) return "capa_sin_permiso";
  if (d.fuente === "vision-malla") {
    if (d.propia !== true) return "neurona_ajena";
  } else {
    if (receptoresSinConsentimiento(a).some((r) => r.id === id)) return "sin_consentimiento";
    if (!d.url || !urlPermitida(comoHttp(d.url), a)) return "destino_no_permitido";
  }
  if (captura.contrasenasTapadas !== true) return "contrasenas_sin_tapar";
  if (a.privacidad.compartir === "seccion" && !captura.zona) return "captura_entera";
  return null;
}

/** Píxeles RGBA sin codificar. */
export interface CapturaCruda {
  pixeles: Uint8ClampedArray;
  ancho: number;
  alto: number;
  zona?: Rect;
}

/**
 * Pinta de negro los campos secretos y DESPUÉS codifica (nunca al revés). Sin tabla, o con la tabla
 * recortada, puede faltar algún campo: la captura queda marcada como no tapada y no podrá salir.
 */
export async function codificarTapada(
  cruda: CapturaCruda,
  tabla: TablaAnclaje | null,
  codificar: (pixeles: Uint8ClampedArray, ancho: number, alto: number) => Promise<string>,
): Promise<CapturaAnclaje> {
  const { ancho, alto, zona } = cruda;
  const pixeles = new Uint8ClampedArray(cruda.pixeles);
  const z = zona ?? { x: 0, y: 0, w: tabla?.cuadro.ancho ?? ancho, h: tabla?.cuadro.alto ?? alto };
  const [kx, ky] = [ancho / z.w, alto / z.h];
  for (const { info, ref } of tabla?.entradas ?? []) {
    const enDom = typeof Element !== "undefined" && ref instanceof Element && esSecretoDom(ref);
    if (!enDom && !esCampoSeguro(info)) continue;
    const x1 = Math.max(0, Math.floor((info.x - z.x) * kx));
    const x2 = Math.min(ancho, Math.ceil((info.x + info.w - z.x) * kx));
    const y2 = Math.min(alto, Math.ceil((info.y + info.h - z.y) * ky));
    for (let y = Math.max(0, Math.floor((info.y - z.y) * ky)); y < y2; y++)
      for (let x = x1; x < x2; x++) pixeles.set([0, 0, 0, 255], (y * ancho + x) * 4);
  }
  const imagen = await codificar(pixeles, ancho, alto);
  return { imagen, ancho, alto, contrasenasTapadas: tabla !== null && !tabla.recortada, ...(zona ? { zona } : {}) };
}
