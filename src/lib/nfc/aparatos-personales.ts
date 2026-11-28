// Aparatos personales por NFC: emparejamiento Bluetooth OOB y audífonos que se unen a lo que suena.
// Módulo puro: sin red, disco ni Node. Contrato: architecture/nfc-neuronas.md §10.

export const TIPO_MIME_BLUETOOTH_OOB = "application/vnd.bluetooth.ep.oob";
export const TIPO_MIME_BLUETOOTH_LE_OOB = "application/vnd.bluetooth.le.oob";

export type TipoMimeOob = typeof TIPO_MIME_BLUETOOTH_OOB | typeof TIPO_MIME_BLUETOOTH_LE_OOB;

export type RolBluetooth = "central" | "periferico";
export type TipoDireccionLe = "publica" | "aleatoria";
export type TipoAparato = "audifonos" | "bocina" | "wearable";
export type AccesoAparato = "personal" | "compartido" | "publico";
export type ModoConectar = "conectar" | "preguntar";
export type PerfilAudio = "a2dp" | "hfp" | "le_audio";

export interface RegistroOobBluetooth {
  tipoMime: typeof TIPO_MIME_BLUETOOTH_OOB;
  direccion: string;
  rol: RolBluetooth;
  tk?: Uint8Array;
}

export interface RegistroOobBluetoothLe {
  tipoMime: typeof TIPO_MIME_BLUETOOTH_LE_OOB;
  direccion: string;
  rol: RolBluetooth;
  tipoDireccion: TipoDireccionLe;
  tk?: Uint8Array;
  flags?: number;
}

export type RegistroOob = RegistroOobBluetooth | RegistroOobBluetoothLe;

export interface PreferenciasAparato {
  tipo: TipoAparato;
  acceso: AccesoAparato;
  conectar: ModoConectar;
  perfilAudio: PerfilAudio;
  volumenInicial: number;
}

export type AccionAparato =
  | "conectar"
  | "conectar_a_reproduccion"
  | "pedir"
  | "pedir_al_dueno"
  | "denegar"
  | "ofrecer_capacidades";

export interface DecisionAparato {
  accion: AccionAparato;
  motivo?: string;
  detalle?: string;
  capacidades?: string[];
  perfilAudio?: PerfilAudio;
  volumenInicial?: number;
}

export interface EntradaAparato {
  oob: RegistroOob;
  tipoAparato: TipoAparato;
  prefsAparato: PreferenciasAparato;
  relacion: "misma_cuenta" | "cuenta_reconocida" | "cuenta_nueva" | "nodo_propio" | "nodo_publico" | "etiqueta";
  neuronaSuena: boolean;
  audioPrivado: boolean;
}

export function tipoOobValido(t: string): t is TipoMimeOob {
  return t === TIPO_MIME_BLUETOOTH_OOB || t === TIPO_MIME_BLUETOOTH_LE_OOB;
}

export function tipoAparatoValido(t: string): t is TipoAparato {
  return t === "audifonos" || t === "bocina" || t === "wearable";
}

export function accesoValido(a: string): a is AccesoAparato {
  return a === "personal" || a === "compartido" || a === "publico";
}

export function parsearOobBluetooth(bytes: Uint8Array): { ok: true; direccion: string; rol: RolBluetooth; tk?: Uint8Array } | { ok: false; motivo: string } {
  if (bytes.length < 7) return { ok: false, motivo: "datos OOB clásicos demasiado cortos" };
  const direccion = Array.from(bytes.slice(0, 6)).map((b) => b.toString(16).padStart(2, "0")).join(":");
  const rol: RolBluetooth = bytes[6] === 0x00 ? "periferico" : "central";
  let tk: Uint8Array | undefined;
  if (bytes.length >= 23) {
    tk = bytes.slice(7, 23);
  }
  return { ok: true, direccion, rol, tk };
}

export function parsearOobBluetoothLe(bytes: Uint8Array): { ok: true; direccion: string; rol: RolBluetooth; tipoDireccion: TipoDireccionLe; tk?: Uint8Array; flags?: number } | { ok: false; motivo: string } {
  if (bytes.length < 8) return { ok: false, motivo: "datos OOB LE demasiado cortos" };
  const direccion = Array.from(bytes.slice(0, 6)).map((b) => b.toString(16).padStart(2, "0")).join(":");
  const rol: RolBluetooth = bytes[6] === 0x00 ? "periferico" : "central";
  const tipoDireccion: TipoDireccionLe = bytes[7] === 0x00 ? "publica" : "aleatoria";
  let tk: Uint8Array | undefined;
  let flags: number | undefined;
  if (bytes.length >= 24) {
    tk = bytes.slice(8, 24);
    if (bytes.length >= 25) flags = bytes[24];
  }
  return { ok: true, direccion, rol, tipoDireccion, tk, flags };
}

export function resolverAcceso(acceso: AccesoAparato, relacion: EntradaAparato["relacion"]): boolean {
  switch (acceso) {
    case "personal":
      return relacion === "misma_cuenta" || relacion === "nodo_propio";
    case "compartido":
      return relacion === "misma_cuenta" || relacion === "nodo_propio" || relacion === "cuenta_reconocida";
    case "publico":
      return true;
  }
}

export function decidirAparato(e: EntradaAparato): DecisionAparato {
  const { oob, tipoAparato, prefsAparato, relacion, neuronaSuena, audioPrivado } = e;

  // Caso especial: audífonos que se acercan a una neurona que suena (§10)
  if (neuronaSuena && (tipoAparato === "audifonos" || tipoAparato === "bocina")) {
    if (audioPrivado) {
      return { accion: "denegar", motivo: "audio_privado" };
    }
    if (relacion === "misma_cuenta" || relacion === "nodo_propio") {
      return {
        accion: "conectar_a_reproduccion",
        detalle: "Conectar a la reproducción actual de esta neurona",
        perfilAudio: prefsAparato.perfilAudio,
        volumenInicial: prefsAparato.volumenInicial,
      };
    }
    // Cuenta ajena: el dueño de la neurona que suena decide
    return { accion: "pedir_al_dueno", detalle: "El dueño de la neurona debe autorizar la conexión" };
  }

  // Para etiquetas pasivas (dispositivos Bluetooth), el acceso "personal/compartido/publico"
  // se refiere a qué neuronas pueden USAR este dispositivo.
  // Si la relación es "etiqueta" (tag pasivo), no hay cuenta ajena: saltamos la comprobación de acceso.
  const esEtiquetaPasiva = relacion === "etiqueta";
  if (!esEtiquetaPasiva && !resolverAcceso(prefsAparato.acceso, relacion)) {
    return { accion: "denegar", motivo: "acceso_personal_cuenta_ajena" };
  }

  // Wearables: ofrecen capacidades con permiso explícito (§10)
  if (tipoAparato === "wearable") {
    return {
      accion: "ofrecer_capacidades",
      capacidades: ["pulso", "pasos", "botones"],
      detalle: "El wearable ofrece sus sensores como capacidades con permiso explícito",
    };
  }

  // Audífonos/bocinas: según preferencia de conexión
  if (prefsAparato.conectar === "preguntar") {
    return { accion: "pedir", motivo: "preferencia_preguntar" };
  }

  return {
    accion: "conectar",
    perfilAudio: prefsAparato.perfilAudio,
    volumenInicial: prefsAparato.volumenInicial,
  };
}