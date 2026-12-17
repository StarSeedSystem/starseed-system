/**
 * tipos — tipos compartidos del módulo de radios por antena (RAD1216).
 * ═══════════════════════════════════════════════════════════════════════════════
 * Módulo PURO: sin React, sin red, sin `node:*`. Nunca lanza con datos raros: devuelve avisos.
 * Regla de honestidad: lo simulado lleva `origen: "simulada"` y nunca se presenta como medido.
 */

/** Clases de antena que sabe configurar el módulo (las que ya modela el código + las pedidas). */
export type ClaseAntena =
  | "wifi-2g4"
  | "wifi-5g"
  | "wifi-6g"
  | "ble"
  | "lora-subghz"
  | "lora-2g4"
  | "hf"
  | "vhf"
  | "uhf"
  | "celular"
  | "uwb"
  | "nfc"
  | "satelite";

export const CLASES_ANTENA: readonly ClaseAntena[] = [
  "wifi-2g4", "wifi-5g", "wifi-6g", "ble", "lora-subghz", "lora-2g4",
  "hf", "vhf", "uhf", "celular", "uwb", "nfc", "satelite",
];

/** Para qué se usa una antena (tipo de dato). */
export type UsoDato = "voz" | "video" | "archivos" | "control-remoto" | "sincronia" | "mensajes" | "balizas";

export const USOS_DATO: readonly UsoDato[] = [
  "voz", "video", "archivos", "control-remoto", "sincronia", "mensajes", "balizas",
];

/** Capa de la malla: la pública se firma; la privada se cifra de extremo a extremo. */
export type CapaMalla = "publica" | "privada";

/** Quién dio el número. «simulada» solo existe para pruebas y demostración, siempre etiquetada. */
export type OrigenLectura = "medida" | "declarada" | "estimada" | "simulada";

/** Una modulación o capa física que la antena puede usar. */
export interface ModulacionRadio {
  /** Identificador estable (p. ej. "lora-css", "ble-coded-s8", "wifi-he"). */
  id: string;
  etiqueta: string;
  /** Familia de modulación (CSS, GFSK, OFDM, QAM…). */
  familia: string;
  /** Tasa nominal de capa física en kbps (null si depende de otros parámetros). */
  kbpsNominal: number | null;
  fuente: string;
}

/** Un canal concreto (o ranura) de una antena. */
export interface CanalRadio {
  /** Identificador único dentro de la clase y la región (p. ej. "wifi5-36", "lora-slot-19"). */
  id: string;
  /** Número de canal o de ranura; null si no aplica. */
  numero: number | null;
  frecuenciaKhz: number;
  anchoKhz: number;
  /** Potencia máxima (dBm) del canal en la región; null si no hay fuente. */
  potenciaMaxDbm: number | null;
  /** true si exige detección de radar (DFS). */
  dfs?: boolean;
}

/** Una lectura del espectro (de `espectrometro`, de un RNode, de un escaneo…). */
export interface LecturaEspectro {
  frecuenciaKhz: number;
  /** Ancho ocupado (kHz); null si se desconoce (cuenta solo el bin central). */
  anchoKhz: number | null;
  /** Potencia recibida (dBm); null si solo hay ocupación. */
  potenciaDbm: number | null;
  /** Ruido de fondo (dBm), si se midió. */
  ruidoDbm?: number | null;
  /** Ocupación del canal 0..1, si la fuente la da. */
  ocupacion?: number | null;
  /** Quién la vio: «escaneo de Wi-Fi del sistema», «RNode serie», etc. Obligatoria. */
  fuente: string;
  /** epoch ms; null si no hay hora (entonces no se usa para decidir). */
  medidoEn: number | null;
  origen: OrigenLectura;
  /** true si es la señal de nuestro propio enlace (no cuenta como interferencia). */
  propia?: boolean;
}

/** Medida de un enlace propio (para adaptar modulación y potencia). */
export interface MedidaEnlace {
  rssiDbm?: number | null;
  snrDb?: number | null;
  reintentosPct?: number | null;
  /** kbps medidos de verdad (no nominales). */
  kbpsMedidos?: number | null;
  medidoEn: number | null;
  fuente: string;
}

/** Nombres legibles de los usos (interfaz en español). */
export const ETIQUETA_USO: Record<UsoDato, string> = {
  voz: "Voz",
  video: "Vídeo",
  archivos: "Archivos",
  "control-remoto": "Control remoto",
  sincronia: "Sincronía",
  mensajes: "Mensajes",
  balizas: "Balizas",
};

export const ETIQUETA_CLASE: Record<ClaseAntena, string> = {
  "wifi-2g4": "Wi-Fi 2,4 GHz",
  "wifi-5g": "Wi-Fi 5 GHz",
  "wifi-6g": "Wi-Fi 6 GHz",
  ble: "Bluetooth de bajo consumo",
  "lora-subghz": "LoRa sub-GHz",
  "lora-2g4": "LoRa 2,4 GHz",
  hf: "Radioaficionado HF",
  vhf: "Radioaficionado VHF",
  uhf: "Radioaficionado UHF",
  celular: "Celular (LTE / 5G)",
  uwb: "Banda ultraancha (UWB)",
  nfc: "NFC",
  satelite: "Satélite",
};
