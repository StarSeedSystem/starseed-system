/**
 * voz-pulsada — Lógica pura para voz por pulsación en enlaces lentos (2026-12-22).
 * ═══════════════════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `node:*`): lo importan la interfaz y las pruebas.
 * Contrato: decisión de qué hacer al soltar la pulsación — voz, texto, o nada.
 *
 * · Graba hasta 20 s al mantener pulsado
 * · Al soltar: calcula calidad (según kbps del enlace), tiempo estimado de envío
 * · Si el tiempo estimado pasa de 60 s, ofrece enviarlo como texto
 * · Por LoRa (kbps === null): solo texto, nunca voz
 * · El micrófono y el códec se inyectan (el módulo solo recibe parámetros)
 */

export interface ResultadoPulso {
  /** Whether to send as voice message via the malla transport */
  enviarVoice: boolean;
  /** Whether to offer text alternative */
  ofrecerTexto: boolean;
  /** Estimated transmission time in seconds (0 if cannot calculate) */
  tiempoEstimado: number;
  /** Quality assessment based on link kbps */
  calidad: "alta" | "media" | "baja" | "desconocida";
  /** Whether LoRa is the only option (no voice possible) */
  soloLoRa: boolean;
}

/// Bitrate de grabación asumido: 6 kbps (voz estrecha para enlaces lentos).
const BITRATE_GRABA = 6; // kbps

/**
 * Calcula el resultado de una pulsación sostenida para voz en enlaces lentos.
 * Pure function: no side effects, no network, no DOM, no node:*.
 *
 * @param duracionMs Duración en milisegundos de mantener el pulsador (máx 20000)
 * @param kbps Capacidad del enlace en kbps (null si LoRa o no medible, ej. LoRa)
 * @returns Objeto con la decisión a tomar
 */
export function calcularResultadoPulso(
  duracionMs: number,
  kbps?: number | null
): ResultadoPulso {
  // Clamp duration to max 20 s for recording
  const duracionSeg = Math.min(duracionMs, 20000) / 1000;

  // Minimum duration check: menos de 500 ms no cuenta como pulsación significativa
  if (duracionSeg < 0.5) {
    return {
      enviarVoice: false,
      ofrecerTexto: false,
      tiempoEstimado: 0,
      calidad: "desconocida",
      soloLoRa: false,
    };
  }

  // Si no hay kbps medido (LoRa o enlace sin capacidad medida)
  if (kbps === null || kbps === undefined) {
    // LoRa u otro enlace sin capacidad medida: solo texto, nunca voz
    const ofrecerTexto = duracionSeg >= 1; // ofrecer texto si grabó al menos 1 s
    return {
      enviarVoice: false,
      ofrecerTexto,
      tiempoEstimado: 0,
      calidad: "desconocida",
      soloLoRa: true,
    };
  }

  // Estimar tiempo de transmisión:
  //   archivo = BITRATE_GRABA kbps × duracionSeg → bits
  //   tiempo = archivo_bits / (kbps × 1000) = (BITRATE_GRABA × duracionSeg) / kbps  segundos
  const tiempoEstimado = (BITRATE_GRABA * duracionSeg) / kbps;

  // Calidad percibida según la velocidad del enlace
  const calidad: "alta" | "media" | "baja" = kbps >= 10 ? "alta" : kbps >= 6 ? "media" : "baja";

  // Decisión: si tardaría más de 60 s en enviarse, ofrecer texto en lugar de voz
  let enviarVoice = true;
  let ofrecerTexto = false;

  if (tiempoEstimado > 60) {
    ofrecerTexto = true;
    enviarVoice = false;
  }

  return {
    enviarVoice,
    ofrecerTexto,
    tiempoEstimado: Math.round(tiempoEstimado),
    calidad,
    soloLoRa: false,
  };
}
