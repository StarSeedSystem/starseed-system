// Aparatos personales: tocar para emparejar audífonos, bocinas y wearables, y audífonos que se
// acercan a lo que suena (contrato: architecture/nfc-neuronas.md §10). Módulo puro: sin red,
// disco ni Node. Lee el registro NDEF de emparejamiento Bluetooth (OOB EP/LE) y decide con las
// preferencias de cada aparato; los wearables solo ofrecen sus capacidades con permiso explícito.

export const MIME_OOB_EP = "application/vnd.bluetooth.ep.oob";
export const MIME_OOB_LE = "application/vnd.bluetooth.le.oob";

export const TIPOS_APARATO = ["audifonos", "bocina", "wearable", "otro"] as const;
export type TipoAparato = (typeof TIPOS_APARATO)[number];

export const VISIBILIDADES = ["personal", "compartido", "publico"] as const;
export type VisibilidadAparato = (typeof VISIBILIDADES)[number];

export const MODOS_CONEXION = ["conectar_solo", "preguntar", "no_conectar"] as const;
export type ModoConexion = (typeof MODOS_CONEXION)[number];

export const PERFILES_AUDIO = ["manos_libres", "musica", "ambos"] as const;
export type PerfilAudio = (typeof PERFILES_AUDIO)[number];

export const CAPACIDADES_WEARABLE = ["pulso", "pasos", "botones", "sueno", "ubicacion"] as const;
export type CapacidadWearable = (typeof CAPACIDADES_WEARABLE)[number];

export const RESPUESTAS_DUENO = ["una_vez", "siempre", "nunca"] as const;
export type RespuestaDueno = (typeof RESPUESTAS_DUENO)[number];

export type RolLe = "solo_periferico" | "solo_central" | "ambos" | "ninguno";

export interface AparatoBluetooth {
  tipo: "ep" | "le";
  direccion: string;
  nombre?: string;
  claseDispositivo?: number;
  rolLe?: RolLe;
  tieneConfirmacion: boolean;
  tieneRandomizador: boolean;
}

export type ResultadoOob = { ok: true; aparato: AparatoBluetooth } | { ok: false; motivo: string };

export interface PreferenciasAparato {
  version: 1;
  id: string;
  nombre: string;
  tipo: TipoAparato;
  visibilidad: VisibilidadAparato;
  conexion: ModoConexion;
  perfilAudio: PerfilAudio;
  volumen: number;
  compartidoCon: string[];
  capacidades: CapacidadWearable[];
  permisos: Partial<Record<CapacidadWearable, boolean>>;
}

export interface PreferenciasAparatos {
  version: 1;
  porAparato: Record<string, PreferenciasAparato>;
}

export interface CapacidadOfrecida {
  capacidad: CapacidadWearable;
  ofrecida: boolean;
  permiso: "concedido" | "pedir" | "no";
}

export type DecisionEmparejar =
  | { accion: "conectar"; perfilAudio: PerfilAudio; volumen: number }
  | { accion: "preguntar"; motivo: "preferencia" }
  | { accion: "no_conectar"; motivo: "preferencia" | "aparato_ajeno" };

export interface EntradaEmparejar {
  prefs: PreferenciasAparato;
  mismaCuenta: boolean;
  esContacto: boolean;
}

export type DecisionAudifonos =
  | { accion: "conectar"; via: "directo" | "malla" }
  | { accion: "solicitar"; neuronaId: string; opciones: readonly RespuestaDueno[] }
  | { accion: "no_ofrecer"; motivo: "privado" | "nunca" | "aparato_ajeno" | "preferencia" };

export interface EntradaAudifonos {
  aparato: PreferenciasAparato;
  mismaCuenta: boolean;
  esContacto: boolean;
  audioCompartible: boolean;
  neuronaQueSuena: string;
  respuestaGuardada?: RespuestaDueno;
}

export type RespuestasDueno = Record<string, RespuestaDueno>;

const dec = new TextDecoder();
const incluye = <T extends string>(lista: readonly T[], x: unknown): x is T =>
  typeof x === "string" && (lista as readonly string[]).includes(x);

const hex2 = (b: number) => b.toString(16).toUpperCase().padStart(2, "0");

function direccionDe(bytes: Uint8Array): string | null {
  if (bytes.length < 6) return null;
  const seis = bytes.subarray(0, 6);
  if (seis.every((x) => x === 0x00) || seis.every((x) => x === 0xff)) return null;
  return Array.from(seis, hex2).join(":");
}

function longitudValida(declarada: number, resto: number, total: number): boolean {
  return declarada === 0 || declarada === resto || declarada === total;
}

const ROLES_LE: readonly RolLe[] = ["solo_periferico", "solo_central", "ambos", "ninguno"];
const rolLeDe = (v: number): RolLe => ROLES_LE[v] ?? "ninguno";

function analizarEp(cuerpo: Uint8Array): ResultadoOob {
  if (cuerpo.length < 11) return { ok: false, motivo: "OOB clásico incompleto" };
  const declarada = cuerpo[0] | (cuerpo[1] << 8);
  if (!longitudValida(declarada, cuerpo.length - 2, cuerpo.length)) return { ok: false, motivo: "longitud OOB clásico incoherente" };
  const direccion = direccionDe(cuerpo.subarray(2, 8));
  if (!direccion) return { ok: false, motivo: "dirección Bluetooth inválida" };
  const claseDispositivo = cuerpo[8] | (cuerpo[9] << 8) | (cuerpo[10] << 16);
  const tieneConfirmacion = cuerpo.length >= 11 + 16;
  const tieneRandomizador = cuerpo.length >= 11 + 32;
  return { ok: true, aparato: { tipo: "ep", direccion, claseDispositivo, tieneConfirmacion, tieneRandomizador } };
}

function analizarLe(cuerpo: Uint8Array): ResultadoOob {
  if (cuerpo.length < 9) return { ok: false, motivo: "OOB de baja energía incompleto" };
  const declarada = cuerpo[1] | (cuerpo[2] << 8);
  if (!longitudValida(declarada, cuerpo.length - 3, cuerpo.length)) return { ok: false, motivo: "longitud OOB LE incoherente" };
  const direccion = direccionDe(cuerpo.subarray(3, 9));
  if (!direccion) return { ok: false, motivo: "dirección Bluetooth inválida" };
  const tieneConfirmacion = cuerpo.length >= 9 + 16;
  const tieneRandomizador = cuerpo.length >= 9 + 32;
  return {
    ok: true,
    aparato: { tipo: "le", direccion, rolLe: rolLeDe(cuerpo[0]), tieneConfirmacion, tieneRandomizador },
  };
}

/** Analiza el cuerpo de un registro MIME de emparejamiento Bluetooth (EP o LE). */
export function analizarOob(mime: string, cuerpo: Uint8Array): ResultadoOob {
  if (mime === MIME_OOB_EP) return analizarEp(cuerpo);
  if (mime === MIME_OOB_LE) return analizarLe(cuerpo);
  return { ok: false, motivo: "el registro no es de emparejamiento Bluetooth" };
}

/** Recorre un mensaje NDEF y devuelve el primer aparato Bluetooth que encuentre. */
export function analizarNdef(bytes: Uint8Array): ResultadoOob {
  let i = 0;
  while (i + 2 <= bytes.length) {
    const flags = bytes[i];
    const tnf = flags & 0x07;
    const corto = (flags & 0x10) !== 0;
    const conId = (flags & 0x08) !== 0;
    const troceado = (flags & 0x20) !== 0;
    const lenTipo = bytes[i + 1];
    let j = i + 2;
    let lenCarga: number;
    if (corto) {
      if (j >= bytes.length) return { ok: false, motivo: "NDEF incompleto" };
      lenCarga = bytes[j];
      j += 1;
    } else {
      if (j + 4 > bytes.length) return { ok: false, motivo: "NDEF incompleto" };
      lenCarga = ((bytes[j] << 24) | (bytes[j + 1] << 16) | (bytes[j + 2] << 8) | bytes[j + 3]) >>> 0;
      j += 4;
    }
    let lenId = 0;
    if (conId) {
      if (j >= bytes.length) return { ok: false, motivo: "NDEF incompleto" };
      lenId = bytes[j];
      j += 1;
    }
    const finTipo = j + lenTipo;
    const finCarga = finTipo + lenCarga + lenId;
    if (finCarga > bytes.length) return { ok: false, motivo: "NDEF incompleto" };
    if (troceado) return { ok: false, motivo: "registro NDEF troceado no soportado" };
    const tipo = dec.decode(bytes.subarray(j, finTipo));
    if (tnf === 0x02 && (tipo === MIME_OOB_EP || tipo === MIME_OOB_LE)) {
      return analizarOob(tipo, bytes.subarray(finTipo + lenId, finCarga));
    }
    if ((flags & 0x40) !== 0) break;
    i = finCarga;
  }
  return { ok: false, motivo: "sin registro de emparejamiento Bluetooth" };
}

export function idAparato(a: Pick<AparatoBluetooth, "direccion">): string {
  return `bluetooth:${a.direccion.toUpperCase()}`;
}

const NOMBRE_TIPO: Record<TipoAparato, string> = {
  audifonos: "Audífonos",
  bocina: "Bocina",
  wearable: "Wearable",
  otro: "Aparato Bluetooth",
};

const unicos = (lista: readonly string[]): string[] => [...new Set(lista.map((x) => x.trim()).filter(Boolean))];

export function aparatoPorDefecto(a: AparatoBluetooth, tipo: TipoAparato = "audifonos"): PreferenciasAparato {
  const tipoSeguro = incluye(TIPOS_APARATO, tipo) ? tipo : "otro";
  return {
    version: 1,
    id: idAparato(a),
    nombre: a.nombre?.trim() || NOMBRE_TIPO[tipoSeguro],
    tipo: tipoSeguro,
    visibilidad: "personal",
    conexion: "preguntar",
    perfilAudio: "ambos",
    volumen: 0.5,
    compartidoCon: [],
    capacidades: tipoSeguro === "wearable" ? [...CAPACIDADES_WEARABLE] : [],
    permisos: {},
  };
}

export function preferenciasAparatosPorDefecto(): PreferenciasAparatos {
  return { version: 1, porAparato: {} };
}

/** Aplica los límites de seguridad: lo personal no se hace público y el volumen queda entre 0 y 1. */
export function sanearAparato(p: PreferenciasAparato): PreferenciasAparato {
  const tipo = incluye(TIPOS_APARATO, p.tipo) ? p.tipo : "otro";
  const conexion = incluye(MODOS_CONEXION, p.conexion) ? p.conexion : "preguntar";
  const perfilAudio = incluye(PERFILES_AUDIO, p.perfilAudio) ? p.perfilAudio : "ambos";
  const volumen = typeof p.volumen === "number" && Number.isFinite(p.volumen) ? Math.min(1, Math.max(0, p.volumen)) : 0.5;
  const compartidoCon = unicos(p.compartidoCon ?? []);
  let visibilidad = incluye(VISIBILIDADES, p.visibilidad) ? p.visibilidad : "personal";
  if (visibilidad === "publico" && tipo !== "bocina") visibilidad = "personal";
  if (visibilidad === "compartido" && compartidoCon.length === 0) visibilidad = "personal";

  const capacidades = tipo === "wearable" ? CAPACIDADES_WEARABLE.filter((c) => (p.capacidades ?? []).includes(c)) : [];
  const permisos: Partial<Record<CapacidadWearable, boolean>> = {};
  for (const c of capacidades) {
    if (p.permisos?.[c] !== undefined) permisos[c] = p.permisos[c];
  }
  return { version: 1, id: p.id, nombre: p.nombre.trim() || NOMBRE_TIPO[tipo], tipo, visibilidad, conexion, perfilAudio, volumen, compartidoCon, capacidades, permisos };
}

export function establecerAparato(prefs: PreferenciasAparatos, aparato: PreferenciasAparato): PreferenciasAparatos {
  const saneado = sanearAparato(aparato);
  return { ...prefs, porAparato: { ...prefs.porAparato, [saneado.id]: saneado } };
}

export function quitarAparato(prefs: PreferenciasAparatos, id: string): PreferenciasAparatos {
  const { [id]: _quitado, ...resto } = prefs.porAparato;
  return { ...prefs, porAparato: resto };
}

export function resolverAparato(prefs: PreferenciasAparatos, id: string): PreferenciasAparato | undefined {
  return prefs.porAparato[id];
}

const puedeAcceder = (p: PreferenciasAparato, mismaCuenta: boolean, esContacto: boolean): boolean =>
  mismaCuenta || p.visibilidad === "publico" || (p.visibilidad === "compartido" && esContacto);

export function decidirEmparejar(e: EntradaEmparejar): DecisionEmparejar {
  const p = e.prefs;
  if (!puedeAcceder(p, e.mismaCuenta, e.esContacto)) return { accion: "no_conectar", motivo: "aparato_ajeno" };
  if (p.conexion === "no_conectar") return { accion: "no_conectar", motivo: "preferencia" };
  if (p.conexion === "conectar_solo") return { accion: "conectar", perfilAudio: p.perfilAudio, volumen: p.volumen };
  return { accion: "preguntar", motivo: "preferencia" };
}

export function capacidadesOfrecidas(p: PreferenciasAparato): CapacidadOfrecida[] {
  if (p.tipo !== "wearable") return [];
  return p.capacidades.map((capacidad) => {
    const permiso = p.permisos[capacidad];
    return {
      capacidad,
      ofrecida: permiso === true,
      permiso: permiso === true ? "concedido" : permiso === false ? "no" : "pedir",
    };
  });
}

export function concederPermiso(p: PreferenciasAparato, capacidad: CapacidadWearable, concedido: boolean): PreferenciasAparato {
  if (!p.capacidades.includes(capacidad)) return p;
  return { ...p, permisos: { ...p.permisos, [capacidad]: concedido } };
}

export function decidirAudifonos(e: EntradaAudifonos): DecisionAudifonos {
  const p = e.aparato;
  if (!e.mismaCuenta && !e.audioCompartible) return { accion: "no_ofrecer", motivo: "privado" };
  if (e.respuestaGuardada === "nunca") return { accion: "no_ofrecer", motivo: "nunca" };
  if (p.conexion === "no_conectar") return { accion: "no_ofrecer", motivo: "preferencia" };
  if (e.mismaCuenta) return { accion: "conectar", via: "directo" };
  if (e.respuestaGuardada === "siempre" || e.respuestaGuardada === "una_vez") return { accion: "conectar", via: "malla" };
  return { accion: "solicitar", neuronaId: e.neuronaQueSuena, opciones: [...RESPUESTAS_DUENO] };
}

export function aplicarRespuesta(r: RespuestasDueno, neuronaId: string, respuesta: RespuestaDueno): RespuestasDueno {
  if (respuesta === "una_vez") {
    const { [neuronaId]: _omitida, ...resto } = r;
    return resto;
  }
  return { ...r, [neuronaId]: respuesta };
}
