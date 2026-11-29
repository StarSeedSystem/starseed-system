// Aparatos personales por NFC (contrato: architecture/nfc-neuronas.md §10).
// Módulo puro: sin red, disco ni Node. Lee el NDEF de emparejamiento Bluetooth
// (OOB clásico y LE) y decide conexión, alcance y capacidades con preferencias por aparato.

export const TIPOS_OOB = ["application/vnd.bluetooth.ep.oob", "application/vnd.bluetooth.le.oob"] as const;
export type TipoOob = (typeof TIPOS_OOB)[number];

export const TIPOS_APARATO = ["audifonos", "bocina", "wearable", "otro"] as const;
export type TipoAparato = (typeof TIPOS_APARATO)[number];

export const ALCANCES = ["personal", "compartido", "publico"] as const;
export type AlcanceAparato = (typeof ALCANCES)[number];

export const MODOS_CONEXION = ["conectar_solo", "preguntar", "no_conectar"] as const;
export type ModoConexion = (typeof MODOS_CONEXION)[number];

export const PERFILES_AUDIO = ["a2dp", "hfp", "avrcp", "le_audio"] as const;
export type PerfilAudio = (typeof PERFILES_AUDIO)[number];

export type DecisionDueno = "una_vez" | "siempre" | "nunca";

export interface AparatoOob {
  tipoOob: TipoOob;
  direccion: string;
  tipoDireccion: "publica" | "aleatoria";
  tipo: TipoAparato;
  clase?: number;
  apariencia?: number;
  nombre?: string;
}

export type ResultadoOob = { ok: true; aparato: AparatoOob } | { ok: false; motivo: string };

export interface PreferenciasAparato {
  version: 1;
  aparatoId: string;
  nombre?: string;
  tipo: TipoAparato;
  conexion: ModoConexion;
  perfilAudio: PerfilAudio;
  volumenInicial: number;
  alcance: AlcanceAparato;
  capacidadesPermitidas: string[];
}

export interface PreferenciasAparatos {
  version: 1;
  porAparato: Record<string, PreferenciasAparato>;
}

export interface ContextoUso {
  mismaCuenta: boolean;
  esContacto: boolean;
  lugarPublico: boolean;
}

export type DecisionConexion =
  | { accion: "conectar"; automatico: true; perfilAudio: PerfilAudio; volumen: number }
  | { accion: "preguntar"; motivo: "preferencia" }
  | { accion: "no"; motivo: "desactivado" | "alcance" };

export interface EntradaConexion {
  aparato: AparatoOob;
  prefs: PreferenciasAparato;
  contexto: ContextoUso;
}

export interface EntradaAudio {
  aparato: AparatoOob;
  prefs: PreferenciasAparato;
  contexto: ContextoUso;
  suena: boolean;
  privado: boolean;
  permisoDueno?: DecisionDueno;
}

export type DecisionAudio =
  | { accion: "conectar"; destino: "local" | "dueno"; perfilAudio: PerfilAudio; volumen: number }
  | { accion: "pedir_al_dueno"; motivo: "otra_cuenta" }
  | { accion: "preguntar"; motivo: "preferencia" }
  | { accion: "no"; motivo: "sin_sonido" | "privado" | "nunca" | "alcance" | "desactivado" };

export interface CapacidadesWearable {
  concedidas: string[];
  pidenPermiso: string[];
}

const dec = new TextDecoder("utf-8", { fatal: true });
const VOLUMEN_DEFECTO = 0.6;

const esTexto = (x: unknown): x is string => typeof x === "string";
const incluye = <T extends string>(lista: readonly T[], x: unknown): x is T =>
  esTexto(x) && (lista as readonly string[]).includes(x);

/** «aabbccddeeff», «AA-BB-…» y «AA:BB:…» quedan como la misma MAC canónica. */
export function normalizarDireccion(mac: string): string | null {
  const limpio = mac.replace(/[^0-9a-fA-F]/g, "");
  if (limpio.length !== 12) return null;
  return limpio.toUpperCase().match(/.{2}/g)?.join(":") ?? null;
}

function leerMac(b: Uint8Array, inicio: number): string {
  const partes: string[] = [];
  for (let i = 5; i >= 0; i--) partes.push((b[inicio + i] ?? 0).toString(16).padStart(2, "0"));
  return partes.join(":").toUpperCase();
}

const sinTildes = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

function clasificarPorNombre(nombre: string | undefined): TipoAparato | null {
  if (!nombre) return null;
  const n = sinTildes(nombre);
  if (/(audifon|auricular|headphone|earbud|airpod|cascos)/.test(n)) return "audifonos";
  if (/(bocina|altavoz|speaker|parlante)/.test(n)) return "bocina";
  if (/(reloj|watch|pulsera|band|wearable|anillo|ring|gafas|glasses)/.test(n)) return "wearable";
  return null;
}

function clasificarCod(cod: number): TipoAparato {
  const mayor = (cod >> 8) & 0x1f;
  const menor = (cod >> 2) & 0x3f;
  if (mayor === 0x07) return "wearable";
  if (mayor === 0x04) {
    if (menor === 0x01 || menor === 0x02 || menor === 0x06) return "audifonos";
    if (menor === 0x05) return "bocina";
  }
  return "otro";
}

function clasificarApariencia(ap: number): TipoAparato {
  if (ap >= 0x00c0 && ap <= 0x00df) return "wearable";
  if (ap >= 0x0c00 && ap <= 0x0cff) return "wearable";
  if (ap >= 0x0800 && ap <= 0x08ff) return "audifonos";
  return "otro";
}

function clasificar(clase: number | undefined, apariencia: number | undefined, nombre: string | undefined): TipoAparato {
  const porClase = clase === undefined ? "otro" : clasificarCod(clase);
  if (porClase !== "otro") return porClase;
  const porApariencia = apariencia === undefined ? "otro" : clasificarApariencia(apariencia);
  if (porApariencia !== "otro") return porApariencia;
  return clasificarPorNombre(nombre) ?? "otro";
}

interface DatosLe {
  apariencia?: number;
  nombre?: string;
}

/** Recorre las estructuras AD del OOB LE (apariencia 0x19, nombre 0x08/0x09). */
function leerAd(payload: Uint8Array, desde: number): DatosLe | null {
  const datos: DatosLe = {};
  let pos = desde;
  while (pos < payload.length) {
    const largo = payload[pos] ?? 0;
    if (largo === 0) break;
    if (pos + 1 + largo > payload.length) return null;
    const tipo = payload[pos + 1] ?? 0;
    const cuerpo = payload.subarray(pos + 2, pos + 1 + largo);
    if (tipo === 0x19 && cuerpo.length >= 2) datos.apariencia = (cuerpo[0] ?? 0) | ((cuerpo[1] ?? 0) << 8);
    if ((tipo === 0x08 || tipo === 0x09) && cuerpo.length > 0) {
      try {
        datos.nombre = dec.decode(cuerpo);
      } catch {
        return null;
      }
    }
    pos += 1 + largo;
  }
  return datos;
}

function analizarEp(payload: Uint8Array): ResultadoOob {
  if (payload.length < 11) return { ok: false, motivo: "OOB clásico incompleto" };
  const largo = ((payload[0] ?? 0) << 8) | (payload[1] ?? 0);
  if (largo < 11 || largo > payload.length) return { ok: false, motivo: "longitud OOB clásica" };
  const direccion = leerMac(payload, 2);
  const clase = (payload[8] ?? 0) | ((payload[9] ?? 0) << 8) | ((payload[10] ?? 0) << 16);
  return {
    ok: true,
    aparato: { tipoOob: TIPOS_OOB[0], direccion, tipoDireccion: "publica", tipo: clasificar(clase, undefined, undefined), clase },
  };
}

function analizarLe(payload: Uint8Array): ResultadoOob {
  if (payload.length < 7) return { ok: false, motivo: "OOB LE incompleto" };
  const direccion = leerMac(payload, 0);
  const tipoDireccion = payload[6] === 1 ? "aleatoria" : "publica";
  let pos = 7;
  if (pos < payload.length && (payload[pos] ?? 4) <= 3) pos++;
  const datos = leerAd(payload, pos);
  if (datos === null) return { ok: false, motivo: "datos OOB LE ilegibles" };
  return {
    ok: true,
    aparato: {
      tipoOob: TIPOS_OOB[1], direccion, tipoDireccion,
      tipo: clasificar(undefined, datos.apariencia, datos.nombre),
      ...(datos.apariencia === undefined ? {} : { apariencia: datos.apariencia }),
      ...(datos.nombre === undefined ? {} : { nombre: datos.nombre }),
    },
  };
}

/** Analiza el cuerpo de un registro OOB ya separado del NDEF (para pruebas y para el lector). */
export function analizarOob(tipoOob: TipoOob, payload: Uint8Array): ResultadoOob {
  return tipoOob === TIPOS_OOB[0] ? analizarEp(payload) : analizarLe(payload);
}

/** Lee un mensaje NDEF de un solo registro MIME y, si es de emparejamiento, devuelve el aparato. */
export function analizarNdef(bytes: Uint8Array): ResultadoOob {
  if (bytes.length < 4) return { ok: false, motivo: "NDEF incompleto" };
  const flags = bytes[0] ?? 0;
  if ((flags & 0x07) !== 0x02) return { ok: false, motivo: "no es un registro MIME" };
  if ((flags & 0x80) === 0 || (flags & 0x40) === 0) return { ok: false, motivo: "mensaje NDEF con varios registros" };
  const corto = (flags & 0x10) !== 0;
  const conId = (flags & 0x08) !== 0;
  let pos = 1;
  const lenTipo = bytes[pos++] ?? 0;
  let lenCuerpo: number;
  if (corto) {
    if (pos >= bytes.length) return { ok: false, motivo: "NDEF incompleto" };
    lenCuerpo = bytes[pos++] ?? 0;
  } else {
    if (pos + 4 > bytes.length) return { ok: false, motivo: "NDEF incompleto" };
    lenCuerpo = (((bytes[pos] ?? 0) << 24) | ((bytes[pos + 1] ?? 0) << 16) | ((bytes[pos + 2] ?? 0) << 8) | (bytes[pos + 3] ?? 0)) >>> 0;
    pos += 4;
  }
  let lenId = 0;
  if (conId) {
    if (pos >= bytes.length) return { ok: false, motivo: "NDEF incompleto" };
    lenId = bytes[pos++] ?? 0;
  }
  if (pos + lenTipo + lenId + lenCuerpo > bytes.length) return { ok: false, motivo: "longitudes NDEF" };
  let tipo: string;
  try {
    tipo = dec.decode(bytes.subarray(pos, pos + lenTipo));
  } catch {
    return { ok: false, motivo: "tipo NDEF ilegible" };
  }
  if (!incluye(TIPOS_OOB, tipo)) return { ok: false, motivo: "tipo NDEF ajeno" };
  const inicio = pos + lenTipo + lenId;
  return analizarOob(tipo, bytes.subarray(inicio, inicio + lenCuerpo));
}

/** Preferencias seguras de fábrica: preguntar, solo mis neuronas, sin capacidades concedidas. */
export function preferenciasAparatoPorDefecto(aparato: AparatoOob): PreferenciasAparato {
  const direccion = normalizarDireccion(aparato.direccion) ?? aparato.direccion;
  const nombre = aparato.nombre?.trim();
  return {
    version: 1,
    aparatoId: direccion,
    ...(nombre ? { nombre } : {}),
    tipo: aparato.tipo,
    conexion: "preguntar",
    perfilAudio: aparato.tipo === "wearable" ? "le_audio" : "a2dp",
    volumenInicial: VOLUMEN_DEFECTO,
    alcance: "personal",
    capacidadesPermitidas: [],
  };
}

export function preferenciasAparatosPorDefecto(): PreferenciasAparatos {
  return { version: 1, porAparato: {} };
}

/** Deja la preferencia en valores válidos; nunca cambia el aparato al que pertenece. */
export function resolverPreferenciasAparato(p: PreferenciasAparato): PreferenciasAparato {
  const direccion = normalizarDireccion(p.aparatoId) ?? p.aparatoId.trim();
  const nombre = esTexto(p.nombre) ? p.nombre.trim() : "";
  const volumen = Number.isFinite(p.volumenInicial) ? Math.min(1, Math.max(0, p.volumenInicial)) : VOLUMEN_DEFECTO;
  const capacidades = Array.isArray(p.capacidadesPermitidas)
    ? [...new Set(p.capacidadesPermitidas.filter((x) => esTexto(x) && x.trim().length > 0).map((x) => x.trim()))]
    : [];
  return {
    version: 1,
    aparatoId: direccion,
    ...(nombre ? { nombre } : {}),
    tipo: incluye(TIPOS_APARATO, p.tipo) ? p.tipo : "otro",
    conexion: incluye(MODOS_CONEXION, p.conexion) ? p.conexion : "preguntar",
    perfilAudio: incluye(PERFILES_AUDIO, p.perfilAudio) ? p.perfilAudio : "a2dp",
    volumenInicial: volumen,
    alcance: incluye(ALCANCES, p.alcance) ? p.alcance : "personal",
    capacidadesPermitidas: capacidades,
  };
}

export function guardarPreferencia(coleccion: PreferenciasAparatos, p: PreferenciasAparato): PreferenciasAparatos {
  const saneada = resolverPreferenciasAparato(p);
  if (!saneada.aparatoId) return coleccion;
  return { version: 1, porAparato: { ...coleccion.porAparato, [saneada.aparatoId]: saneada } };
}

export function quitarPreferencia(coleccion: PreferenciasAparatos, aparatoId: string): PreferenciasAparatos {
  const clave = normalizarDireccion(aparatoId) ?? aparatoId;
  const { [clave]: _quitada, ...resto } = coleccion.porAparato;
  return { version: 1, porAparato: resto };
}

/** Personal: solo mis neuronas. Compartido: también contactos. Público: además, en un lugar público. */
function alcancePermite(alcance: AlcanceAparato, contexto: ContextoUso): boolean {
  if (contexto.mismaCuenta) return true;
  if (alcance === "personal") return false;
  if (alcance === "compartido") return contexto.esContacto;
  return contexto.esContacto || contexto.lugarPublico;
}

export function decidirConexion(e: EntradaConexion): DecisionConexion {
  const p = resolverPreferenciasAparato(e.prefs);
  if (p.conexion === "no_conectar") return { accion: "no", motivo: "desactivado" };
  if (!alcancePermite(p.alcance, e.contexto)) return { accion: "no", motivo: "alcance" };
  if (p.conexion === "conectar_solo") {
    return { accion: "conectar", automatico: true, perfilAudio: p.perfilAudio, volumen: p.volumenInicial };
  }
  return { accion: "preguntar", motivo: "preferencia" };
}

/** Audífonos que se acercan a una neurona que suena. Lo privado no se ofrece nunca. */
export function decidirAudioCercano(e: EntradaAudio): DecisionAudio {
  const p = resolverPreferenciasAparato(e.prefs);
  if (!e.suena) return { accion: "no", motivo: "sin_sonido" };
  if (e.privado) return { accion: "no", motivo: "privado" };
  if (p.conexion === "no_conectar") return { accion: "no", motivo: "desactivado" };
  if (!alcancePermite(p.alcance, e.contexto)) return { accion: "no", motivo: "alcance" };
  if (p.conexion === "preguntar") return { accion: "preguntar", motivo: "preferencia" };
  if (e.contexto.mismaCuenta) {
    return { accion: "conectar", destino: "local", perfilAudio: p.perfilAudio, volumen: p.volumenInicial };
  }
  if (e.permisoDueno === "nunca") return { accion: "no", motivo: "nunca" };
  if (e.permisoDueno === "siempre" || e.permisoDueno === "una_vez") {
    return { accion: "conectar", destino: "dueno", perfilAudio: p.perfilAudio, volumen: p.volumenInicial };
  }
  return { accion: "pedir_al_dueno", motivo: "otra_cuenta" };
}

/** Un wearable solo entrega lo que la persona ya permitió; lo demás se pide con un toque. */
export function capacidadesWearable(expuestas: readonly string[], prefs: PreferenciasAparato): CapacidadesWearable {
  const permitidas = new Set(resolverPreferenciasAparato(prefs).capacidadesPermitidas);
  const unicas = [...new Set(expuestas.filter((x) => esTexto(x) && x.trim().length > 0).map((x) => x.trim()))];
  return {
    concedidas: unicas.filter((x) => permitidas.has(x)),
    pidenPermiso: unicas.filter((x) => !permitidas.has(x)),
  };
}
