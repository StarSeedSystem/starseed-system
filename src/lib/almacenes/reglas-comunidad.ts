/**
 * Reglas democráticas de cupo y reciprocidad de un grupo o comunidad — Módulo puro.
 *
 * PoliGenesis (ALC1125L): el almacenamiento, la internet y el procesamiento que una
 * comunidad comparte se rigen por reglas que SU ASAMBLEA vota (motor de gobernanza
 * de src/lib/governance: propuestas y membresía). Este módulo es el modelo puro de
 * esas reglas y de su aplicación; la ejecución (E/S, red, cifrado real) vive en
 * src/lib/storage, src/lib/brains y en los demás módulos de src/lib/almacenes.
 *
 * Guardas innegociables del contrato (se imponen al normalizar, venga la entrada
 * de una propuesta aprobada o de cualquier origen manipulado):
 *   1. Cifrado en la neurona del dueño antes de salir de ella.
 *   2. Nunca el disco del sistema como almacén de la comunidad.
 *   3. Nada se borra sin confirmación local del dueño.
 *   4. Los conflictos nunca pisan: se guardan como variaciones.
 */

import { proposalForChange, type ProposalDraft } from "@/lib/governance/propuestas";
import type { DecisionParams } from "@/lib/governance/types";

/* ── Vocabulario ─────────────────────────────────────────────────────────── */

export type RecursoCompartido = "almacenamiento" | "internet" | "procesamiento";
export type AmbitoComunidad = "group" | "community" | "page";

/** Unidades humanas en que la asamblea vota cada recurso. */
export const UNIDAD_RECURSO: Record<RecursoCompartido, string> = {
  almacenamiento: "GB",
  internet: "Mbps",
  procesamiento: "cores",
};

export const ETIQUETA_RECURSO: Record<RecursoCompartido, string> = {
  almacenamiento: "Almacenamiento",
  internet: "Internet",
  procesamiento: "Procesamiento",
};

export interface ReglasRecurso {
  cupoBase: number;
  maxPorMiembro: number;
  exigirReciprocidad: boolean;
  proporcionReciproca: number;
}

export interface GuardasComunidad {
  cifradoObligatorio: boolean;
  nuncaDiscoSistema: boolean;
  borradoConConfirmacionLocal: boolean;
  conflictosComoVariaciones: boolean;
}

export interface ReglasComunidad {
  version: number;
  entidadId: string;
  recursos: Record<RecursoCompartido, ReglasRecurso>;
  guardas: GuardasComunidad;
}

export interface UsoMiembro {
  miembroId: string;
  consumo: Record<RecursoCompartido, number>;
  aporte: Record<RecursoCompartido, number>;
}

export interface VeredictoCupo {
  recurso: RecursoCompartido;
  permitido: boolean;
  cupo: number;
  consumo: number;
  exceso: number;
  motivo: string;
}

export const RECURSOS: readonly RecursoCompartido[] = ["almacenamiento", "internet", "procesamiento"];

/** Clave raíz en la configuración de gobernanza (`governance_configs.params.config`). */
export const CLAVE_CONFIG_REGLAS = "almacenes.reglas-comunidad";
export const VERSION_REGLAS_COMUNIDAD = 1;
export const CAMPOS_RECURSO = ["cupoBase", "maxPorMiembro", "exigirReciprocidad", "proporcionReciproca"] as const;
export type CampoReglasRecurso = (typeof CAMPOS_RECURSO)[number];

export const ETIQUETA_CAMPO: Record<CampoReglasRecurso, string> = {
  cupoBase: "Cupo base",
  maxPorMiembro: "Techo por miembro",
  exigirReciprocidad: "Exigir reciprocidad",
  proporcionReciproca: "Proporción recíproca",
};

const MAX_ID = 80;
const MAX_CUPO = 1_000_000_000;

/** Cantidades en la unidad humana de cada recurso (UNIDAD_RECURSO): GB, Mbps o cores. */
const REGLAS_RECURSO_DEFECTO: Record<RecursoCompartido, ReglasRecurso> = {
  almacenamiento: { cupoBase: 10, maxPorMiembro: 50, exigirReciprocidad: true, proporcionReciproca: 0.5 },
  internet: { cupoBase: 10, maxPorMiembro: 100, exigirReciprocidad: true, proporcionReciproca: 0.5 },
  procesamiento: { cupoBase: 1, maxPorMiembro: 8, exigirReciprocidad: true, proporcionReciproca: 0.5 },
};

const GUARDAS_DEFECTO: GuardasComunidad = {
  cifradoObligatorio: true,
  nuncaDiscoSistema: true,
  borradoConConfirmacionLocal: true,
  conflictosComoVariaciones: true,
};

/** Reglas de partida: democráticas, con reciprocidad y guardas del contrato puestas. */
export function reglasComunidadPorDefecto(entidadId: string): ReglasComunidad {
  const recursos = {} as Record<RecursoCompartido, ReglasRecurso>;
  for (const r of RECURSOS) recursos[r] = { ...REGLAS_RECURSO_DEFECTO[r] };
  return {
    version: VERSION_REGLAS_COMUNIDAD,
    entidadId,
    recursos,
    guardas: { ...GUARDAS_DEFECTO },
  };
}

/* ── Saneado (lo que viene de una propuesta aprobada se trata con desconfianza) ── */

const esObjeto = (x: unknown): x is Record<string, unknown> =>
  !!x && typeof x === "object" && !Array.isArray(x);
const numero = (x: unknown, min: number, max: number): number | undefined =>
  typeof x === "number" && Number.isFinite(x) && x >= min && x <= max ? x : undefined;
const bool = (x: unknown): boolean | undefined => (typeof x === "boolean" ? x : undefined);

function sanearRecurso(x: unknown, base: ReglasRecurso): ReglasRecurso {
  if (!esObjeto(x)) return { ...base };
  const cupoBase = numero(x.cupoBase, 0, MAX_CUPO) ?? base.cupoBase;
  const maxPorMiembro = numero(x.maxPorMiembro, 0, MAX_CUPO) ?? base.maxPorMiembro;
  return {
    cupoBase,
    // El techo nunca queda por debajo del cupo base.
    maxPorMiembro: Math.max(maxPorMiembro, cupoBase),
    exigirReciprocidad: bool(x.exigirReciprocidad) ?? base.exigirReciprocidad,
    proporcionReciproca: numero(x.proporcionReciproca, 0, 1) ?? base.proporcionReciproca,
  };
}

/**
 * Lee unas reglas de lo que haya guardado (texto JSON u objeto) sobre unas de base.
 * Nunca lanza: lo que no vale se descarta y se queda lo de base. Las guardas del
 * contrato SE IMPONEN aquí aunque el JSON venga de una propuesta aprobada o manipulada.
 */
export function normalizarReglasComunidad(
  crudo: unknown,
  base: ReglasComunidad = reglasComunidadPorDefecto("")
): ReglasComunidad {
  let x: unknown = crudo;
  if (typeof x === "string") {
    try {
      x = JSON.parse(x);
    } catch {
      return base;
    }
  }
  if (!esObjeto(x)) return base;
  const recursosCrudos = esObjeto(x.recursos) ? x.recursos : {};
  const recursos = {} as Record<RecursoCompartido, ReglasRecurso>;
  for (const r of RECURSOS) recursos[r] = sanearRecurso(recursosCrudos[r], base.recursos[r]);
  return {
    version: VERSION_REGLAS_COMUNIDAD,
    entidadId:
      typeof x.entidadId === "string" && x.entidadId.trim() !== ""
        ? x.entidadId.trim().slice(0, MAX_ID)
        : base.entidadId,
    recursos,
    // Guardas innegociables: siempre puestas, jamás se leen del exterior.
    guardas: { ...GUARDAS_DEFECTO },
  };
}

/** Texto JSON estable (lo que viaja en la configuración de la entidad y en la propuesta). */
export function serializarReglasComunidad(r: ReglasComunidad): string {
  return JSON.stringify(normalizarReglasComunidad(r, r));
}

/** Reglas guardadas como objeto entero bajo la clave raíz; sin él, la base. */
export function reglasDesdeConfig(
  params: Record<string, unknown>,
  base: ReglasComunidad
): ReglasComunidad {
  const crudo = params[CLAVE_CONFIG_REGLAS];
  if (crudo === undefined || crudo === null) return base;
  return normalizarReglasComunidad(crudo, base);
}

/** Convierte el valor crudo de una clave de configuración según el campo. */
function coaccionar(campo: CampoReglasRecurso, x: unknown): unknown {
  if (campo === "exigirReciprocidad") {
    if (x === true || x === "true") return true;
    if (x === false || x === "false") return false;
    return undefined;
  }
  if (typeof x === "number") return x;
  if (typeof x === "string" && x.trim() !== "" && Number.isFinite(Number(x))) return Number(x);
  return undefined;
}

/**
 * Aplica las claves individuales que deja cada propuesta aprobada
 * (`almacenes.reglas-comunidad.<recurso>.<campo>`) sobre unas reglas de base.
 * Los valores que no valen se descartan y la base conserva su campo.
 */
export function aplicarClavesConfig(
  params: Record<string, unknown>,
  base: ReglasComunidad
): ReglasComunidad {
  const recursosCrudos: Record<string, Record<string, unknown>> = {};
  for (const recurso of RECURSOS) {
    const entrada: Record<string, unknown> = {};
    for (const campo of CAMPOS_RECURSO) {
      const clave = `${CLAVE_CONFIG_REGLAS}.${recurso}.${campo}`;
      if (!(clave in params)) continue;
      const valor = coaccionar(campo, params[clave]);
      if (valor !== undefined) entrada[campo] = valor;
    }
    if (Object.keys(entrada).length > 0) recursosCrudos[recurso] = entrada;
  }
  if (Object.keys(recursosCrudos).length === 0) return base;
  return normalizarReglasComunidad({ recursos: recursosCrudos }, base);
}

/* ── Aplicación: cupo de cada miembro según lo que aporta ────────────────── */

/**
 * Cupo de un miembro en un recurso. Quien aporta gana cupo (reciprocidad);
 * si la asamblea no exige reciprocidad, todos comparten hasta el techo.
 */
export function cupoDeMiembro(
  reglas: ReglasComunidad,
  recurso: RecursoCompartido,
  aporte: number
): number {
  const r = reglas.recursos[recurso];
  if (!r.exigirReciprocidad) return r.maxPorMiembro;
  const extra = Math.max(0, aporte) * r.proporcionReciproca;
  return Math.min(r.maxPorMiembro, r.cupoBase + extra);
}

/** Evalúa el uso de un miembro contra las reglas, recurso a recurso. Nunca lanza. */
export function evaluarUsoMiembro(reglas: ReglasComunidad, uso: UsoMiembro): VeredictoCupo[] {
  return RECURSOS.map((recurso) => {
    const r = reglas.recursos[recurso];
    const consumo = Math.max(0, uso.consumo[recurso] ?? 0);
    const aporte = Math.max(0, uso.aporte[recurso] ?? 0);
    const cupo = cupoDeMiembro(reglas, recurso, aporte);
    const exceso = Math.max(0, consumo - cupo);
    const permitido = exceso === 0;
    let motivo = "Dentro del cupo.";
    if (!permitido) {
      motivo =
        r.exigirReciprocidad && aporte === 0
          ? "Consumo por encima del cupo base sin aportar: la reciprocidad exigida pide contribuir primero."
          : "Consumo por encima del cupo asignado: reduce el uso o pide más cupo a la asamblea.";
    }
    return { recurso, permitido, cupo, consumo, exceso, motivo };
  });
}

/** ¿El uso de un miembro cabe entero en las reglas? */
export function usoPermitido(reglas: ReglasComunidad, uso: UsoMiembro): boolean {
  return evaluarUsoMiembro(reglas, uso).every((v) => v.permitido);
}

/* ── Asamblea: quórum de la membresía para votar las reglas ──────────────── */

/**
 * Comprueba el quórum de una votación de reglas con los parámetros de la decisión
 * (`minParticipants`, `minPercent`) y el censo de la membresía (una persona, una voz).
 */
export function cumpleQuorum(
  params: Pick<DecisionParams, "minParticipants" | "minPercent">,
  participantes: number,
  censo: number
): { cumple: boolean; motivo: string } {
  const minimo = Math.max(1, Math.floor(params.minParticipants));
  if (participantes < minimo) {
    return { cumple: false, motivo: `Faltan participantes: ${participantes} de ${minimo} mínimos.` };
  }
  if (censo > 0 && params.minPercent > 0) {
    const porcentaje = (participantes / censo) * 100;
    if (porcentaje < params.minPercent) {
      return {
        cumple: false,
        motivo: `Participación ${Math.round(porcentaje)} % por debajo del ${params.minPercent} % mínimo.`,
      };
    }
  }
  return { cumple: true, motivo: "Quórum alcanzado." };
}

/* ── Propuestas para la asamblea (motor de gobernanza) ───────────────────── */

export interface CambioReglas {
  recurso: RecursoCompartido;
  campo: CampoReglasRecurso;
  valor: number | boolean;
}

/** Clave de configuración estable de un cambio: la que la propuesta escribe al aprobarse. */
export function claveConfigDeCambio(cambio: CambioReglas): string {
  return `${CLAVE_CONFIG_REGLAS}.${cambio.recurso}.${cambio.campo}`;
}

const NOTA_ASAMBLEA =
  "Las reglas de cupo y reciprocidad de esta comunidad las decide su asamblea: este cambio entra en votación.";

/**
 * Construye el borrador de propuesta (modo democrático) para UN cambio de reglas.
 * El comando es `set_config` con la clave estable; al aprobarse, `aplicarClavesConfig`
 * lo incorpora a las reglas vigentes.
 */
export function proponerCambioReglas(
  scope: AmbitoComunidad,
  scopeRef: string,
  cambio: CambioReglas
): ProposalDraft {
  const etiqueta =
    `${ETIQUETA_CAMPO[cambio.campo]} de ${ETIQUETA_RECURSO[cambio.recurso].toLowerCase()}`;
  return proposalForChange(scope, scopeRef, {
    kind: "set_config",
    key: claveConfigDeCambio(cambio),
    value: String(cambio.valor),
    label: etiqueta,
    note: NOTA_ASAMBLEA,
  });
}

/**
 * Propuesta con el objeto de reglas ENTERO (para reformas de conjunto).
 * Al aprobarse, `reglasDesdeConfig` lo lee de la clave raíz.
 */
export function proponerReglasCompletas(
  scope: AmbitoComunidad,
  scopeRef: string,
  reglas: ReglasComunidad
): ProposalDraft {
  return proposalForChange(scope, scopeRef, {
    kind: "set_config",
    key: CLAVE_CONFIG_REGLAS,
    value: serializarReglasComunidad(reglas),
    label: "las reglas de cupo y reciprocidad de la comunidad",
    note: NOTA_ASAMBLEA,
  });
}

/** Lo que cambia entre dos reglas, una línea por cambio y en lenguaje claro. */
export function describirCambiosReglas(antes: ReglasComunidad, despues: ReglasComunidad): string[] {
  const out: string[] = [];
  for (const recurso of RECURSOS) {
    const a = antes.recursos[recurso];
    const d = despues.recursos[recurso];
    const unidad = UNIDAD_RECURSO[recurso];
    if (a.cupoBase !== d.cupoBase) {
      out.push(`${ETIQUETA_RECURSO[recurso]}: cupo base ${a.cupoBase} → ${d.cupoBase} ${unidad}.`);
    }
    if (a.maxPorMiembro !== d.maxPorMiembro) {
      out.push(`${ETIQUETA_RECURSO[recurso]}: techo por miembro ${a.maxPorMiembro} → ${d.maxPorMiembro} ${unidad}.`);
    }
    if (a.exigirReciprocidad !== d.exigirReciprocidad) {
      out.push(
        `${ETIQUETA_RECURSO[recurso]}: reciprocidad ${a.exigirReciprocidad ? "exigida" : "no exigida"} → ` +
          `${d.exigirReciprocidad ? "exigida" : "no exigida"}.`
      );
    }
    if (a.proporcionReciproca !== d.proporcionReciproca) {
      out.push(`${ETIQUETA_RECURSO[recurso]}: proporción recíproca ${a.proporcionReciproca} → ${d.proporcionReciproca}.`);
    }
  }
  return out;
}
