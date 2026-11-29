/**
 * Cerebro portátil — un cerebro entero o una parte en un medio cualquiera,
 * abrible en cualquier neurona (contrato architecture/almacenes-cerebros.md §2).
 *
 * La estructura es portable y CIFRADA en la neurona del dueño: aquí se modela
 * el sobre (metadatos + carga AES-GCM-256 ya cifrada por `fragmentos.ts`).
 * La llave nunca viaja en claro; solo su huella sirve para reconocer al dueño.
 * Sin llave la estructura se abre en SOLO LECTURA: nunca se descifra ni se pisa.
 *
 * Módulo puro: sin disco, sin red y sin WebCrypto. Las decisiones (quién
 * desbloquea, dónde se puede importar) se calculan con datos de entrada.
 */

export const VERSION_PORTABLE = 1 as const;

/** Un cerebro entero o solo una parte (carpetas o capas concretas). */
export type ModalidadPortable = "cerebro-completo" | "parte";

/** Huella de la llave del dueño. Nunca la llave en claro. */
export interface LlavePortable {
  huella: string;
  algoritmo: "SHA-256";
}

/** Carga ya cifrada por la neurona del dueño (AES-GCM-256). */
export interface CargaCifrada {
  algoritmo: "AES-GCM-256";
  iv: string;
  authTag: string;
  datos: string;
  hash: string;
}

/** Sobre portable escrito junto al cerebro o a la parte. */
export interface EstructuraPortable {
  versionFormato: number;
  cerebroId: string;
  dueño: string;
  modalidad: ModalidadPortable;
  /** Rutas incluidas cuando la modalidad es «parte». */
  partes: string[];
  cifrado: true;
  llave: LlavePortable;
  carga: CargaCifrada;
  origenNeurona: string;
  fechaExportacion: string;
}

export interface ValidacionPortable {
  valido: boolean;
  errores: string[];
}

export interface EntradaExportacion {
  cerebroId: string;
  dueño: string;
  origenNeurona: string;
  llave: LlavePortable;
  carga: CargaCifrada;
  partes?: string[];
  fechaExportacion?: string;
}

export type ModoAcceso = "completo" | "solo-lectura";

export interface ContextoDesbloqueo {
  dueñoActual: string;
  huellaLlavePresentada?: string;
}

export type AccionImportacion =
  | "importar"
  | "importar-como-variacion"
  | "pedir-confirmacion"
  | "solo-lectura"
  | "rechazar";

export interface ContextoImportacion extends ContextoDesbloqueo {
  esDiscoSistema: boolean;
  hayConflicto: boolean;
  borrariaDatos: boolean;
  confirmacionLocal: boolean;
}

export interface ResultadoImportacion {
  accion: AccionImportacion;
  modo: ModoAcceso;
  motivo: string;
}

export interface PartePortable {
  ruta: string;
  enLinea: boolean;
}

export interface ResultadoParseo {
  ok: boolean;
  estructura?: EstructuraPortable;
  error?: string;
}

const CAMPOS_PROHIBIDOS = [
  "clave",
  "clavePrivada",
  "claveSecreta",
  "secretKey",
  "privateKey",
  "token",
  "contraseña",
  "password",
  "passphrase",
  "apiKey",
  "apiSecret",
  "refreshToken",
  "accessToken",
  "secret",
] as const;

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor);
}

function textoNoVacio(valor: unknown): valor is string {
  return typeof valor === "string" && valor.trim() !== "";
}

function crearEstructura(
  entrada: EntradaExportacion,
  modalidad: ModalidadPortable,
  partes: string[],
): EstructuraPortable {
  const estructura: EstructuraPortable = {
    versionFormato: VERSION_PORTABLE,
    cerebroId: entrada.cerebroId,
    dueño: entrada.dueño,
    modalidad,
    partes,
    cifrado: true,
    llave: { ...entrada.llave },
    carga: { ...entrada.carga },
    origenNeurona: entrada.origenNeurona,
    fechaExportacion: entrada.fechaExportacion ?? new Date().toISOString(),
  };
  const validacion = validarEstructuraPortable(estructura);
  if (!validacion.valido) {
    throw new Error(`Estructura portable inválida: ${validacion.errores.join("; ")}`);
  }
  return estructura;
}

export function exportarCerebroCompleto(entrada: EntradaExportacion): EstructuraPortable {
  return crearEstructura(entrada, "cerebro-completo", []);
}

export function exportarParte(entrada: EntradaExportacion): EstructuraPortable {
  const partes = entrada.partes ?? [];
  if (partes.length === 0) {
    throw new Error("Una parte del cerebro debe declarar al menos una ruta");
  }
  return crearEstructura(entrada, "parte", [...partes]);
}

export function validarEstructuraPortable(obj: unknown): ValidacionPortable {
  if (!esObjeto(obj)) {
    return { valido: false, errores: ["La estructura debe ser un objeto"] };
  }
  const errores: string[] = [];

  if (obj.versionFormato !== VERSION_PORTABLE) {
    errores.push(`versión de formato no soportada: ${String(obj.versionFormato)}`);
  }
  for (const campo of ["cerebroId", "dueño", "origenNeurona", "fechaExportacion"] as const) {
    if (!textoNoVacio(obj[campo])) {
      errores.push(`Campo ${campo} debe ser una cadena no vacía`);
    }
  }

  if (obj.modalidad !== "cerebro-completo" && obj.modalidad !== "parte") {
    errores.push("modalidad inválida");
  } else if (!Array.isArray(obj.partes) || !obj.partes.every(textoNoVacio)) {
    errores.push("partes debe ser un array de rutas no vacías");
  } else if (obj.modalidad === "parte" && obj.partes.length === 0) {
    errores.push("una parte debe declarar al menos una ruta");
  } else if (obj.modalidad === "cerebro-completo" && obj.partes.length > 0) {
    errores.push("un cerebro completo no declara partes");
  }

  if (obj.cifrado !== true) {
    errores.push("la estructura portable debe estar cifrada");
  }

  const llave = obj.llave;
  if (!esObjeto(llave) || !textoNoVacio(llave.huella) || llave.algoritmo !== "SHA-256") {
    errores.push("llave inválida: falta la huella SHA-256");
  }

  const carga = obj.carga;
  if (!esObjeto(carga)) {
    errores.push("carga cifrada inválida");
  } else {
    if (carga.algoritmo !== "AES-GCM-256") {
      errores.push("la carga debe usar AES-GCM-256");
    }
    for (const campo of ["iv", "authTag", "datos", "hash"] as const) {
      if (!textoNoVacio(carga[campo])) {
        errores.push(`carga.${campo} debe ser una cadena no vacía`);
      }
    }
  }

  for (const campo of CAMPOS_PROHIBIDOS) {
    if (campo in obj) {
      errores.push(`campo prohibido (contiene secreto): ${campo}`);
    }
  }

  return { valido: errores.length === 0, errores };
}

/**
 * Desbloqueo del dueño al conectar en otra neurona: solo el dueño con la huella
 * de su llave entra completo. Cualquier otro caso (sin llave, llave distinta,
 * otra cuenta) se queda en solo lectura.
 */
export function decidirAcceso(e: EstructuraPortable, c: ContextoDesbloqueo): ModoAcceso {
  if (c.dueñoActual !== e.dueño) return "solo-lectura";
  if (textoNoVacio(c.huellaLlavePresentada) && c.huellaLlavePresentada === e.llave.huella) {
    return "completo";
  }
  return "solo-lectura";
}

export function puedeEscribir(modo: ModoAcceso): boolean {
  return modo === "completo";
}

/**
 * Decide qué hacer al conectar el medio en una neurona. Guardas del contrato:
 * nunca el disco del sistema, nada se borra sin confirmación local y los
 * conflictos nunca pisan (se guardan las dos versiones como variaciones).
 */
export function planificarImportacion(
  e: EstructuraPortable,
  c: ContextoImportacion,
): ResultadoImportacion {
  const validacion = validarEstructuraPortable(e);
  if (!validacion.valido) {
    return {
      accion: "rechazar",
      modo: "solo-lectura",
      motivo: `Estructura inválida: ${validacion.errores.join("; ")}`,
    };
  }
  if (c.esDiscoSistema) {
    return {
      accion: "rechazar",
      modo: "solo-lectura",
      motivo: "Nunca se escribe en el disco del sistema",
    };
  }

  const modo = decidirAcceso(e, c);
  if (c.borrariaDatos && !c.confirmacionLocal) {
    return {
      accion: "pedir-confirmacion",
      modo,
      motivo: "Borrar datos exige confirmación local del dueño en esta neurona",
    };
  }
  if (c.hayConflicto) {
    return {
      accion: "importar-como-variacion",
      modo,
      motivo: "Los conflictos nunca pisan: se guardan ambas versiones",
    };
  }
  if (modo === "solo-lectura") {
    return {
      accion: "solo-lectura",
      modo,
      motivo: "Sin la llave del dueño solo se monta en lectura",
    };
  }
  return { accion: "importar", modo, motivo: "Importación completa con la llave del dueño" };
}

/** Las partes fuera de línea se muestran fuera de línea; nunca desaparecen. */
export function estadoPartes(e: EstructuraPortable, enLinea: readonly string[]): PartePortable[] {
  const vivas = new Set(enLinea);
  return e.partes.map((ruta) => ({ ruta, enLinea: vivas.has(ruta) }));
}

export function serializarEstructura(e: EstructuraPortable): string {
  return JSON.stringify(e, null, 2);
}

export function parsearEstructura(json: string): ResultadoParseo {
  try {
    const obj: unknown = JSON.parse(json);
    const validacion = validarEstructuraPortable(obj);
    if (!validacion.valido) {
      return {
        ok: false,
        error: `Estructura portable inválida: ${validacion.errores.join("; ")}`,
      };
    }
    return { ok: true, estructura: obj as EstructuraPortable };
  } catch (err) {
    return {
      ok: false,
      error: `JSON inválido: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}
