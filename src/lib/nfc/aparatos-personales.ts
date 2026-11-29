// Aparatos personales por NFC (contrato: architecture/nfc-neuronas.md §10).
// Módulo puro: sin red, disco ni Node. Analiza los registros NDEF de emparejamiento
// Bluetooth (OOB) y decide, con las preferencias por aparato, si se conecta solo, se
// pregunta o no se hace nada. También resuelve los audífonos que se acercan a una
// neurona que suena y las capacidades que ofrece un wearable con permiso explícito.

export const TIPO_MIME_OOB_EP = "application/vnd.bluetooth.ep.oob";
export const TIPO_MIME_OOB_LE = "application/vnd.bluetooth.le.oob";
export const VOLUMEN_INICIAL = 0.6;

export const TIPOS_APARATO = ["audifonos", "bocina", "wearable", "otro"] as const;
export type TipoAparato = (typeof TIPOS_APARATO)[number];

export const ALCANCES = ["personal", "compartido", "publico"] as const;
export type AlcanceAparato = (typeof ALCANCES)[number];

export const PERFILES_AUDIO = ["musica", "llamadas", "ambos"] as const;
export type PerfilAudio = (typeof PERFILES_AUDIO)[number];

export const POLITICAS_CONEXION = ["conectar_solo", "preguntar"] as const;
export type PoliticaConexion = (typeof POLITICAS_CONEXION)[number];

export const CAPACIDADES_WEARABLE = ["pulso", "pasos", "oxigeno", "sueno", "botones"] as const;
export type CapacidadWearable = (typeof CAPACIDADES_WEARABLE)[number];
export type PermisoWearable = "pedir" | "concedido" | "denegado";

export interface AparatoEmparejado {
  direccion: string;
  nombre?: string;
  tipo: TipoAparato;
  conexion: PoliticaConexion;
  perfilAudio: PerfilAudio;
  /** Volumen inicial entre 0 y 1. */
  volumen: number;
  alcance: AlcanceAparato;
  vistoEn?: number;
}

export interface PreferenciasAparatos {
  version: 1;
  aparatos: Record<string, AparatoEmparejado>;
}

export type TipoOob = "ep" | "le";

export interface DatosOob {
  tipo: TipoOob;
  direccion: string;
  /** Clase de dispositivo Bluetooth clásico (3 bytes, little endian). */
  clase?: number;
  /** Rol LE declarado por el aparato. */
  rolLe?: number;
}

export type ResultadoOob = { ok: true; oob: DatosOob } | { ok: false; motivo: string };

const hex2 = (n: number) => n.toString(16).padStart(2, "0").toUpperCase();
const ascii = (b: Uint8Array) => Array.from(b, (x) => String.fromCharCode(x)).join("");

/** Normaliza una dirección Bluetooth a «AA:BB:CC:DD:EE:FF» o devuelve null. */
export function normalizarDireccion(direccion: string): string | null {
  const limpia = direccion.trim().replace(/-/g, ":").toUpperCase();
  return /^([0-9A-F]{2}:){5}[0-9A-F]{2}$/.test(limpia) ? limpia : null;
}

/** Tipo probable de aparato a partir de la clase Bluetooth (mayor y menor). */
export function tipoAparatoSegunClase(clase?: number): TipoAparato {
  if (typeof clase !== "number" || !Number.isInteger(clase) || clase < 0) return "otro";
  const mayor = (clase >> 8) & 0x1f;
  const menor = (clase >> 2) & 0x3f;
  if (mayor === 0x07) return "wearable";
  if (mayor !== 0x04) return "otro";
  if (menor === 0x01 || menor === 0x02 || menor === 0x06) return "audifonos";
  if (menor === 0x07 || menor === 0x08 || menor === 0x0b || menor === 0x0c) return "bocina";
  return "otro";
}

/** Cuerpo OOB (ya sin la cabecera NDEF): longitud, dirección (6 bytes al revés) y extras. */
export function analizarOob(tipo: TipoOob, cuerpo: Uint8Array): ResultadoOob {
  if (cuerpo.length < 8) return { ok: false, motivo: "OOB incompleto" };
  const largo = cuerpo[0] | (cuerpo[1] << 8);
  if (largo < 8 || largo > cuerpo.length) return { ok: false, motivo: "longitud OOB" };
  const dir = cuerpo.subarray(2, 8);
  if (dir.every((x) => x === 0x00) || dir.every((x) => x === 0xff)) return { ok: false, motivo: "dirección vacía" };
  const oob: DatosOob = { tipo, direccion: [...dir].reverse().map(hex2).join(":") };
  if (tipo === "ep" && largo >= 11) oob.clase = cuerpo[8] | (cuerpo[9] << 8) | (cuerpo[10] << 16);
  if (tipo === "le" && largo >= 9) oob.rolLe = cuerpo[8];
  return { ok: true, oob };
}

/** Registro NDEF MIME único con un OOB de emparejamiento Bluetooth. */
export function analizarNdefEmparejamiento(bytes: Uint8Array): ResultadoOob {
  if (bytes.length < 3) return { ok: false, motivo: "NDEF incompleto" };
  const flags = bytes[0];
  if ((flags & 0x07) !== 0x02) return { ok: false, motivo: "no es un registro MIME" };
  if ((flags & 0xc0) !== 0xc0) return { ok: false, motivo: "no es un registro único" };
  const corto = (flags & 0x10) !== 0;
  const conId = (flags & 0x08) !== 0;
  const lenTipo = bytes[1];
  let p = 2;
  let lenCuerpo: number;
  if (corto) {
    if (p >= bytes.length) return { ok: false, motivo: "NDEF incompleto" };
    lenCuerpo = bytes[p];
    p += 1;
  } else {
    if (p + 4 > bytes.length) return { ok: false, motivo: "NDEF incompleto" };
    lenCuerpo = ((bytes[p] << 24) | (bytes[p + 1] << 16) | (bytes[p + 2] << 8) | bytes[p + 3]) >>> 0;
    p += 4;
  }
  let lenId = 0;
  if (conId) {
    if (p >= bytes.length) return { ok: false, motivo: "NDEF incompleto" };
    lenId = bytes[p];
    p += 1;
  }
  if (p + lenTipo + lenId + lenCuerpo !== bytes.length) return { ok: false, motivo: "longitudes NDEF" };
  const tipo = ascii(bytes.subarray(p, p + lenTipo));
  const inicio = p + lenTipo + lenId;
  const cuerpo = bytes.subarray(inicio, inicio + lenCuerpo);
  if (tipo === TIPO_MIME_OOB_EP) return analizarOob("ep", cuerpo);
  if (tipo === TIPO_MIME_OOB_LE) return analizarOob("le", cuerpo);
  return { ok: false, motivo: "tipo OOB ajeno" };
}

const acotarVolumen = (v: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : VOLUMEN_INICIAL);

/** Preferencia segura de fábrica: preguntar siempre, privada y con perfil completo. */
export function aparatoPorDefecto(direccion: string, tipo: TipoAparato = "otro"): AparatoEmparejado {
  return { direccion, tipo, conexion: "preguntar", perfilAudio: "ambos", volumen: VOLUMEN_INICIAL, alcance: "personal" };
}

export function preferenciasAparatosPorDefecto(): PreferenciasAparatos {
  return { version: 1, aparatos: {} };
}

/** Añade o actualiza un aparato; la dirección se normaliza y el volumen se acota. */
export function registrarAparato(prefs: PreferenciasAparatos, aparato: AparatoEmparejado): PreferenciasAparatos {
  const direccion = normalizarDireccion(aparato.direccion);
  if (!direccion) return prefs;
  const previo = prefs.aparatos[direccion];
  const nuevo: AparatoEmparejado = {
    ...aparato,
    direccion,
    nombre: aparato.nombre ?? previo?.nombre,
    volumen: acotarVolumen(aparato.volumen),
  };
  return { ...prefs, aparatos: { ...prefs.aparatos, [direccion]: nuevo } };
}

/** Cambia solo los campos indicados de un aparato ya registrado. */
export function actualizarAparato(
  prefs: PreferenciasAparatos,
  direccion: string,
  cambios: Partial<AparatoEmparejado>,
): PreferenciasAparatos {
  const clave = normalizarDireccion(direccion);
  const previo = clave ? prefs.aparatos[clave] : undefined;
  if (!clave || !previo) return prefs;
  const nuevo: AparatoEmparejado = {
    ...previo,
    ...cambios,
    direccion: clave,
    volumen: acotarVolumen(cambios.volumen ?? previo.volumen),
  };
  return { ...prefs, aparatos: { ...prefs.aparatos, [clave]: nuevo } };
}

export function quitarAparato(prefs: PreferenciasAparatos, direccion: string): PreferenciasAparatos {
  const clave = normalizarDireccion(direccion);
  if (!clave || !prefs.aparatos[clave]) return prefs;
  const { [clave]: _fuera, ...resto } = prefs.aparatos;
  return { ...prefs, aparatos: resto };
}

function normalizarAparato(x: unknown, clave: string): AparatoEmparejado | null {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const o = x as Record<string, unknown>;
  const direccion = normalizarDireccion(typeof o.direccion === "string" ? o.direccion : clave);
  if (!direccion) return null;
  const tipo = TIPOS_APARATO.includes(o.tipo as TipoAparato) ? (o.tipo as TipoAparato) : "otro";
  const conexion = POLITICAS_CONEXION.includes(o.conexion as PoliticaConexion) ? (o.conexion as PoliticaConexion) : "preguntar";
  const perfilAudio = PERFILES_AUDIO.includes(o.perfilAudio as PerfilAudio) ? (o.perfilAudio as PerfilAudio) : "ambos";
  const alcance = ALCANCES.includes(o.alcance as AlcanceAparato) ? (o.alcance as AlcanceAparato) : "personal";
  return {
    direccion,
    nombre: typeof o.nombre === "string" && o.nombre.trim() !== "" ? o.nombre.trim() : undefined,
    tipo,
    conexion,
    perfilAudio,
    volumen: typeof o.volumen === "number" ? acotarVolumen(o.volumen) : VOLUMEN_INICIAL,
    alcance,
    vistoEn: typeof o.vistoEn === "number" && Number.isFinite(o.vistoEn) ? o.vistoEn : undefined,
  };
}

/** Lee lo guardado; cualquier cosa rara cae a las preferencias de fábrica, nunca lanza. */
export function leerPreferenciasAparatos(raw: string | null): PreferenciasAparatos {
  const vacio = preferenciasAparatosPorDefecto();
  if (!raw) return vacio;
  try {
    const x: unknown = JSON.parse(raw);
    if (!x || typeof x !== "object" || Array.isArray(x) || (x as { version?: unknown }).version !== 1) return vacio;
    const bruto = (x as { aparatos?: unknown }).aparatos;
    if (!bruto || typeof bruto !== "object" || Array.isArray(bruto)) return vacio;
    const aparatos: Record<string, AparatoEmparejado> = {};
    for (const [clave, valor] of Object.entries(bruto as Record<string, unknown>)) {
      const aparato = normalizarAparato(valor, clave);
      if (aparato) aparatos[aparato.direccion] = aparato;
    }
    return { version: 1, aparatos };
  } catch {
    return vacio;
  }
}

export interface EntradaConexion {
  mismaCuenta: boolean;
  esContacto: boolean;
  /** El aparato está a mano y la neurona puede hablar con él. */
  disponible: boolean;
}

export type DecisionConexion =
  | { accion: "conectar"; perfilAudio: PerfilAudio; volumen: number }
  | { accion: "preguntar"; motivo: "preferencia" | "otra_cuenta" }
  | { accion: "nada"; motivo: "no_disponible" | "privado" };

/** Conectar solo, preguntar o nada, según quién toca y el alcance del aparato. */
export function decidirConexion(aparato: AparatoEmparejado, e: EntradaConexion): DecisionConexion {
  if (!e.disponible) return { accion: "nada", motivo: "no_disponible" };
  const conectar = (): DecisionConexion => ({ accion: "conectar", perfilAudio: aparato.perfilAudio, volumen: aparato.volumen });
  if (e.mismaCuenta) return aparato.conexion === "conectar_solo" ? conectar() : { accion: "preguntar", motivo: "preferencia" };
  if (aparato.alcance === "personal") return { accion: "nada", motivo: "privado" };
  if (aparato.alcance === "compartido" && !e.esContacto) return { accion: "nada", motivo: "privado" };
  if (aparato.alcance === "publico" || aparato.conexion === "conectar_solo") return conectar();
  return { accion: "preguntar", motivo: "otra_cuenta" };
}

export interface OfertaWearable {
  capacidades: CapacidadWearable[];
  permiso: PermisoWearable;
}

export interface CapacidadesConcedidas {
  capacidades: CapacidadWearable[];
  pedirPermiso: boolean;
}

/** Un wearable solo entrega lo que expone si el permiso está concedido; si falta, se pide. */
export function capacidadesWearable(aparato: AparatoEmparejado, oferta: OfertaWearable): CapacidadesConcedidas {
  const validas = CAPACIDADES_WEARABLE.filter((c) => oferta.capacidades.includes(c));
  if (aparato.tipo !== "wearable" || oferta.permiso === "denegado") return { capacidades: [], pedirPermiso: false };
  if (oferta.permiso === "pedir") return { capacidades: [], pedirPermiso: validas.length > 0 };
  return { capacidades: validas, pedirPermiso: false };
}

export type RespuestaDueno = "una_vez" | "siempre" | "nunca";

export interface EstadoAudifonos {
  mismaCuenta: boolean;
  suena: boolean;
  privado: boolean;
  /** El dueño marcó lo que suena como compartible aunque sea privado. */
  compartible: boolean;
  mallaDisponible: boolean;
  btDirecto: boolean;
  respuestaPrevia?: RespuestaDueno;
}

export type DecisionAudifonos =
  | { accion: "conectar"; via: "bt_directo" | "malla" }
  | { accion: "solicitar"; motivo: "otra_cuenta" }
  | { accion: "nada"; motivo: "no_suena" | "privado" | "nunca" | "sin_via" };

function elegirVia(e: EstadoAudifonos): "bt_directo" | "malla" | null {
  if (e.mismaCuenta) {
    if (e.btDirecto) return "bt_directo";
    return e.mallaDisponible ? "malla" : null;
  }
  if (e.mallaDisponible) return "malla";
  return e.btDirecto ? "bt_directo" : null;
}

/** Audífonos que se acercan a lo que suena: propia se conecta; ajena pide permiso una vez, siempre o nunca. */
export function decidirAudifonos(e: EstadoAudifonos): DecisionAudifonos {
  if (!e.suena) return { accion: "nada", motivo: "no_suena" };
  if (!e.mismaCuenta && e.privado && !e.compartible) return { accion: "nada", motivo: "privado" };
  const via = elegirVia(e);
  if (!via) return { accion: "nada", motivo: "sin_via" };
  if (e.mismaCuenta) return { accion: "conectar", via };
  if (e.respuestaPrevia === "nunca") return { accion: "nada", motivo: "nunca" };
  if (e.respuestaPrevia === "siempre" || e.respuestaPrevia === "una_vez") return { accion: "conectar", via };
  return { accion: "solicitar", motivo: "otra_cuenta" };
}
