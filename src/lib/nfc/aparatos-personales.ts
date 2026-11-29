// Aparatos personales: emparejamiento y conexión de audífonos, bocinas y wearables (contrato: architecture/nfc-neuronas.md §10).
// Módulo puro: sin red, disco ni Node. Lee registros NDEF de emparejamiento Bluetooth OOB y decide conexión.

import type { Accion } from "./preferencias";

export const TIPOS_APARATO = ["auriculares", "bocina", "wearable"] as const;
export type TipoAparato = (typeof TIPOS_APARATO)[number];

export type PerfilAudio = "normal" | "high" | "low" | "bass" | "treble" | "custom";

export interface RegistroBluetoothOob {
  /** MAC address o ID del dispositivo (48 bits o 128 bits para LE). */
  direccion: string;
  /** Nombre del dispositivo. */
  nombre: string;
  /** UUID del servicio o clase del dispositivo. */
  uuid?: string;
  /** Puerto o canal para conexiones. */
  puerto?: string;
}

export interface RegistroNdefOob {
  /** Tipo de aparato detectado. */
  tipo: TipoAparato;
  /** Registro OOB Bluetooth (EDR o LE). */
  oob: RegistroBluetoothOob;
  /** Ofertas disponibles en el dispositivo. */
  ofertas: OfertaAparato[];
  /** Capacidades del dispositivo. */
  capacidades: CapacidadesAparato;
}

export type AccionAparato = "conectar_solo" | "preguntar" | "perfil_audio" | "volumen_inicial" | "personal" | "compartido" | "publico";

export interface CapacidadesAparato {
  bluetoothEdr: boolean;
  bluetoothLe: boolean;
  wifiDirect: boolean;
  bateria?: number;
  botones?: boolean;
  pantalla?: boolean;
  mic: boolean;
  altavoces: number;
  tipoPantalla?: "oled" | "lcd" | "amoled";
}

export interface OfertaAparato {
  id: string;
  titulo: string;
  tipo: "audio" | "notificacion" | "control";
  uri?: string;
}

export type PrivacidadAparato = "personal" | "compartido" | "publico";

export interface PreferenciasAparato {
  tipo: TipoAparato;
  /** Conectar solo / preguntar / perfil específico. */
  modoConexion: "solo" | "preguntar" | "perfil";
  /** Perfil de audio por defecto. */
  perfilAudio: PerfilAudio;
  /** Volumen inicial (0-1). */
  volumenInicial: number;
  /** Qué neuronas pueden usarlo. */
  privacidad: PrivacidadAparato;
  /** Acciones automáticas con este aparato. */
  automaticas: Accion[];
}

export type PreferenciasAparatos = Record<string, PreferenciasAparato>;

export const PERFIL_AUDIO_NOMBRES: Record<PerfilAudio, string> = {
  normal: "Normal",
  high: "Alto",
  low: "Bajo",
  bass: "Graves",
  treble: "Aguas",
  custom: "Personalizado",
};

export interface DecisionAparato {
  /** Si se muestra el aparato en «Cerca de ti». */
  mostrar: boolean;
  motivoOculto?: "privacidad" | "sin_capacidades";
  /** El aparato emparejado o conectado. */
  aparato: RegistroNdefOob;
  /** Acciones disponibles. */
  ofrecidas: Accion[];
  /** Acciones que se hacen sin preguntar. */
  automaticas: Accion[];
  /** Perfil de audio recomendado. */
  perfilRecomendado: PerfilAudio;
  /** Volumen recomendado. */
  volumenRecomendado: number;
}

export const ACCIONES_APARATO: readonly AccionAparato[] = [
  "conectar_solo", "preguntar", "perfil_audio", "volumen_inicial", "personal", "compartido", "publico",
];

const ACCIONES_CONEXION: Accion[] = ["anadir_contacto", "mandar_mensaje", "enviar_archivo"];

function detectarTipo(oob: RegistroBluetoothOob): TipoAparato {
  if (oob.direccion.length <= 17) return "auriculares";
  return "bocina";
}

function capacidadesPorTipo(tipo: TipoAparato): CapacidadesAparato {
  switch (tipo) {
    case "auriculares":
      return { bluetoothLe: true, bluetoothEdr: false, wifiDirect: false, mic: true, altavoces: 1 };
    case "bocina":
      return { bluetoothEdr: true, bluetoothLe: true, wifiDirect: false, mic: false, altavoces: 2, bateria: 80 };
    case "wearable":
      return { bluetoothLe: true, bluetoothEdr: false, wifiDirect: false, pantalla: true, altavoces: 1, mic: true };
  }
}

function nombreBluetooth(direccion: string): string {
  const limpio = direccion.replace(/[:-]/g, "").toUpperCase();
  if (limpio.length === 12) return `BT:${limpio.slice(6)}`;
  if (limpio.length === 32) return `BLE:${limpio.slice(16)}`;
  return direccion;
}

function parsearNdefOob(bytes: Uint8Array): { ok: true; registro: RegistroBluetoothOob } | { ok: false; motivo: string } {
  try {
    const texto = new TextDecoder().decode(bytes);
    const json = JSON.parse(texto);
    if (typeof json.direccion !== "string" || typeof json.nombre !== "string") {
      return { ok: false, motivo: "faltan campos OOB" };
    }
    return { ok: true, registro: json as RegistroBluetoothOob };
  } catch {
    return { ok: false, motivo: "JSON inválido" };
  }
}

const MAC_REGEX = /^[0-9A-F:]{17}$/i;
const BLE_ID_REGEX = /^[0-9A-F]{32}$/i;

function validarDireccion(d: string): boolean {
  return MAC_REGEX.test(d) || BLE_ID_REGEX.test(d);
}

export function parsearRegistroNdef(bytes: Uint8Array, via: "nfc" | "ble"): { ok: true; registro: RegistroNdefOob } | { ok: false; motivo: string } {
  if (via !== "nfc") return { ok: false, motivo: "solo NFC" };
  if (bytes.length === 0 || bytes.length > 255) return { ok: false, motivo: "tamaño fuera de rango" };

  const r = parsearNdefOob(bytes);
  if (!r.ok) return r;

  if (!validarDireccion(r.registro.direccion)) {
    return { ok: false, motivo: "dirección Bluetooth inválida" };
  }

  const tipo = detectarTipo(r.registro);
  return {
    ok: true,
    registro: {
      tipo,
      oob: r.registro,
      ofertas: [],
      capacidades: capacidadesPorTipo(tipo),
    },
  };
}

const PREFERENCIAS_DEFECTO: Record<TipoAparato, Partial<PreferenciasAparato>> = {
  auriculares: {
    modoConexion: "preguntar",
    perfilAudio: "normal",
    volumenInicial: 0.7,
    privacidad: "compartido",
    automaticas: [],
  },
  bocina: {
    modoConexion: "preguntar",
    perfilAudio: "normal",
    volumenInicial: 0.8,
    privacidad: "publico",
    automaticas: [],
  },
  wearable: {
    modoConexion: "solo",
    perfilAudio: "normal",
    volumenInicial: 0.6,
    privacidad: "personal",
    automaticas: [],
  },
};

export function preferenciasAparatoPorDefecto(tipo: TipoAparato): PreferenciasAparato {
  const base = PREFERENCIAS_DEFECTO[tipo] ?? {};
  return {
    tipo,
    modoConexion: base.modoConexion ?? "preguntar",
    perfilAudio: base.perfilAudio ?? "normal",
    volumenInicial: base.volumenInicial ?? 0.7,
    privacidad: base.privacidad ?? "compartido",
    automaticas: base.automaticas ?? [],
  };
}

const ACCIONES_EQUIPO_PROPIO: readonly Accion[] = ["control_remoto", "acceso_cerebros"];

export function decisionAparato(
  registro: RegistroNdefOob,
  prefs: PreferenciasAparato,
  esPropiaCuenta: boolean,
): DecisionAparato {
  const esPropio = esPropiaCuenta || prefs.privacidad === "personal";

  const ofrecidas: Accion[] = [];
  const automaticas: Accion[] = [];

  if (esPropio && prefs.modoConexion === "solo") {
    automaticas.push("anadir_contacto");
  } else if (prefs.modoConexion === "preguntar") {
    ofrecidas.push("anadir_contacto", "mandar_mensaje");
  } else {
    ofrecidas.push("anadir_contacto");
  }

  if (esPropio) {
    ofrecidas.push(...ACCIONES_CONEXION);
  }

  if (prefs.automaticas.length > 0 && esPropio) {
    automaticas.push(...prefs.automaticas);
  }

  const mostrar = esPropio || prefs.privacidad !== "publico";

  return {
    mostrar,
    aparato: registro,
    ofrecidas,
    automaticas,
    perfilRecomendado: prefs.perfilAudio,
    volumenRecomendado: prefs.volumenInicial,
  };
}

export function actualizarPreferencias(
  prefs: PreferenciasAparato,
  cambios: Partial<PreferenciasAparato>,
): PreferenciasAparato {
  const nueva = { ...prefs, ...cambios };
  if (cambios.privacidad === "personal") {
    nueva.automaticas = [];
  }
  return nueva;
}

export function aparatosDisponibles(
  encuentros: RegistroNdefOob[],
  prefs: PreferenciasAparatos,
  esPropiaCuenta: boolean,
  filtroTipo?: TipoAparato,
): DecisionAparato[] {
  return encuentros
    .map((r) => {
      const tipo = r.tipo as TipoAparato;
      const tipoPrefs = prefs[r.oob.direccion] ?? preferenciasAparatoPorDefecto(tipo);
      return decisionAparato(r, tipoPrefs, esPropiaCuenta);
    })
    .filter((d) => d.mostrar)
    .filter((d) => !filtroTipo || d.aparato.tipo === filtroTipo);
}