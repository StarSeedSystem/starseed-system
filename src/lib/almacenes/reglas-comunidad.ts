/**
 * Reglas democráticas de cupo y reparto de capacidades (PoliGenesis)
 *
 * Modelo puro TypeScript para las reglas que vota la asamblea de una comunidad
 * sobre almacenamiento, internet y procesamiento compartidos.
 * Usa src/lib/governance para propuestas y membresía.
 * Sin React, sin Supabase, sin "use client".
 */

import type { Proposal, DecisionParams, ProposalOption } from "@/lib/governance/types";
import type { ProposalDraft } from "@/lib/governance/propuestas";

/** Tipos de regla que puede votar una comunidad. */
export const TipoReglaComunidad = {
  CUOTA_ALMACENAMIENTO: "cuota-almacenamiento" as const,
  CUOTA_INTERNET: "cuota-internet" as const,
  CUOTA_PROCESAMIENTO: "cuota-procesamiento" as const,
  RECIPROCIDAD: "reciprocidad" as const,
  DIVERSIDAD: "diversidad" as const,
  REPARACION: "reparacion" as const,
} as const;

export type TipoReglaComunidad = (typeof TipoReglaComunidad)[keyof typeof TipoReglaComunidad];

/** Recursos que se pueden compartir y regular. */
export const RecursoCompartido = {
  ALMACENAMIENTO: "almacenamiento" as const,
  INTERNET: "internet" as const,
  PROCESAMIENTO: "procesamiento" as const,
} as const;

export type RecursoCompartido = (typeof RecursoCompartido)[keyof typeof RecursoCompartido];

/** Estados de una regla comunitaria. */
export const EstadoReglaComunidad = {
  BORRADOR: "borrador" as const,
  EN_VOTACION: "en_votacion" as const,
  VIGENTE: "vigente" as const,
  EXPIRADA: "expirada" as const,
  REVOCADA: "revocada" as const,
} as const;

export type EstadoReglaComunidad = (typeof EstadoReglaComunidad)[keyof typeof EstadoReglaComunidad];

/** Parámetros base para reglas de cuota. */
export interface ParametrosCuotaBase {
  /** Factor de reciprocidad: cuánto se multiplica la contribución (>= 0). */
  factorReciprocidad: number;
  /** Tope máximo opcional. */
  cuotaMaximaGb?: number;
  anchoBandaMaximaMbps?: number;
  nucleosMaximos?: number;
}

/** Parámetros específicos de cuota de almacenamiento. */
export interface ParametrosCuotaAlmacenamiento extends ParametrosCuotaBase {
  /** Cuota base en GB que tiene todo miembro (>= 0). */
  cuotaBaseGb: number;
}

/** Parámetros específicos de cuota de internet. */
export interface ParametrosCuotaInternet extends ParametrosCuotaBase {
  /** Ancho de banda base en Mbps (>= 0). */
  anchoBandaBaseMbps: number;
}

/** Parámetros específicos de cuota de procesamiento. */
export interface ParametrosCuotaProcesamiento extends ParametrosCuotaBase {
  /** Núcleos base (>= 0). */
  nucleosBase: number;
}

/** Parámetros de regla de reciprocidad. */
export interface ParametrosReciprocidad {
  /** Mínimo % de contribución respecto al consumo (0-100). */
  minimoContribucionPorcentaje: number;
}

/** Parámetros de regla de diversidad. */
export interface ParametrosDiversidad {
  /** Mínimo de personas distintas requeridas. */
  minPersonasDistintas: number;
  /** Mínimo de redes distintas requeridas. */
  minRedesDistintas: number;
  /** Mínimo de dispositivos distintos requeridos. */
  minDispositivosDistintos: number;
}

/** Parámetros de regla de reparación. */
export interface ParametrosReparacion {
  /** Tiempo máximo en ms para iniciar reparación tras caída. */
  tiempoMaximoReparacionMs: number;
  /** Factor de redundancia objetivo (n/k). */
  factorRedundancia: number;
}

/** Unión de todos los parámetros posibles. */
export type ParametrosRegla =
  | ParametrosCuotaAlmacenamiento
  | ParametrosCuotaInternet
  | ParametrosCuotaProcesamiento
  | ParametrosReciprocidad
  | ParametrosDiversidad
  | ParametrosReparacion;

/** Propuesta de regla comunitaria (antes de votar). */
export interface PropuestaReglaComunidad {
  id: string;
  comunidadSlug: string;
  autorId: string;
  tipo: TipoReglaComunidad;
  recurso: RecursoCompartido;
  titulo: string;
  descripcion: string;
  parametros: ParametrosRegla;
  estado: EstadoReglaComunidad;
  fechaCreacion: string;
  fechaVotacionInicio?: string;
  fechaVotacionFin?: string;
  propuestaGovernanceId?: string; // ID en el motor de gobernanza
}

/** Regla comunitaria aprobada y vigente. */
export interface ReglaComunidad {
  id: string;
  comunidadSlug: string;
  tipo: TipoReglaComunidad;
  recurso: RecursoCompartido;
  parametros: ParametrosRegla;
  estado: EstadoReglaComunidad;
  fechaCreacion: string;
  fechaVigencia: string;
  fechaExpiracion?: string;
  propuestaId: string;
  votosAFavor: number;
  votosEnContra: number;
  votosAbstencion: number;
}

/** Estructura de votación para una regla. */
export interface VotacionReglaComunidad {
  propuestaId: string;
  comunidadSlug: string;
  opciones: Array<{ id: string; label: string; votos: number }>;
  umbralAprobacion: number; // porcentaje
  quorumMinimo: number; // conteo mínimo de participantes
  estado: "abierta" | "cerrada" | "aprobada" | "rechazada";
  fechaInicio: string;
  fechaFin: string;
}

/** Entrada para calcular cuota efectiva de almacenamiento. */
export interface EntradaCuotaAlmacenamiento {
  contribucionGb: number;
}

/** Entrada para calcular cuota efectiva de internet. */
export interface EntradaCuotaInternet {
  contribucionMbps: number;
}

/** Entrada para calcular cuota efectiva de procesamiento. */
export interface EntradaCuotaProcesamiento {
  contribucionNucleos: number;
}

/** Entrada para verificar reciprocidad. */
export interface EntradaReciprocidad {
  contribucionGb: number;
  consumoGb: number;
}

/** Resultado de calcular cuota efectiva. */
export interface ResultadoCuotaEfectiva {
  cuotaEfectivaGb: number;
  reglaAplicada: string | null;
}

/** Resultado de aplicar regla de internet. */
export interface ResultadoCuotaInternet {
  anchoBandaEfectivoMbps: number;
  reglaAplicada: string | null;
}

/** Resultado de aplicar regla de procesamiento. */
export interface ResultadoCuotaProcesamiento {
  nucleosEfectivos: number;
  reglaAplicada: string | null;
}

/** Resultado de verificar reciprocidad. */
export interface ResultadoReciprocidad {
  cumple: boolean;
  porcentaje: number; // contribucion/consumo * 100
}

/** Resultado de validar una propuesta. */
export interface ResultadoValidacionPropuesta {
  valida: boolean;
  errores: string[];
}

/** Genera un ID único simple. */
function generarId(prefijo = "regla"): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return `${prefijo}_${crypto.randomUUID()}`;
    }
  } catch {
    /* */
  }
  return `${prefijo}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

/** Etiqueta legible para un recurso compartido. */
export function tipoRecursoLabel(recurso: RecursoCompartido): string {
  switch (recurso) {
    case RecursoCompartido.ALMACENAMIENTO:
      return "Almacenamiento";
    case RecursoCompartido.INTERNET:
      return "Internet compartido";
    case RecursoCompartido.PROCESAMIENTO:
      return "Procesamiento";
    default:
      return recurso;
  }
}

/**
 * Crea una propuesta de regla comunitaria lista para someter a votación
 * (vía governance/propuestas.ts → motor de gobernanza).
 */
export function crearPropuestaRegla(params: {
  comunidadSlug: string;
  autorId: string;
  tipo: TipoReglaComunidad;
  recurso: RecursoCompartido;
  parametros: ParametrosRegla;
  titulo?: string;
  descripcion?: string;
}): PropuestaReglaComunidad {
  const ahora = new Date().toISOString();
  const id = generarId("prop");

  const titulo = params.titulo ?? `Regla de ${tipoRecursoLabel(params.recurso).toLowerCase()}: ${params.tipo}`;
  const descripcion = params.descripcion ?? `Propuesta para regular ${tipoRecursoLabel(params.recurso).toLowerCase()} en la comunidad.`;

  return {
    id,
    comunidadSlug: params.comunidadSlug,
    autorId: params.autorId,
    tipo: params.tipo,
    recurso: params.recurso,
    titulo,
    descripcion,
    parametros: params.parametros,
    estado: EstadoReglaComunidad.BORRADOR,
    fechaCreacion: ahora,
  };
}

/**
 * Valida una propuesta de regla comunitaria.
 * Reglas: comunidadSlug y autorId no vacíos; parámetros numéricos >= 0;
 * factorReciprocidad >= 0; porcentajes 0-100.
 */
export function validarPropuestaRegla(propuesta: PropuestaReglaComunidad): ResultadoValidacionPropuesta {
  const errores: string[] = [];

  if (!propuesta.comunidadSlug?.trim()) {
    errores.push("comunidadSlug es obligatorio");
  }
  if (!propuesta.autorId?.trim()) {
    errores.push("autorId es obligatorio");
  }
  if (!Object.values(TipoReglaComunidad).includes(propuesta.tipo)) {
    errores.push(`Tipo de regla inválido: ${propuesta.tipo}`);
  }
  if (!Object.values(RecursoCompartido).includes(propuesta.recurso)) {
    errores.push(`Recurso compartido inválido: ${propuesta.recurso}`);
  }

  const p = propuesta.parametros;

  // Validaciones comunes
  if ("factorReciprocidad" in p && typeof p.factorReciprocidad === "number") {
    if (p.factorReciprocidad < 0) {
      errores.push("factorReciprocidad debe ser >= 0");
    }
  }

  // Validaciones por tipo de recurso/regla
  switch (propuesta.tipo) {
    case TipoReglaComunidad.CUOTA_ALMACENAMIENTO: {
      const pa = p as ParametrosCuotaAlmacenamiento;
      if (typeof pa.cuotaBaseGb !== "number" || pa.cuotaBaseGb < 0) {
        errores.push("cuotaBaseGb debe ser un número >= 0");
      }
      if (typeof pa.cuotaMaximaGb === "number" && pa.cuotaMaximaGb < 0) {
        errores.push("cuotaMaximaGb debe ser >= 0");
      }
      break;
    }
    case TipoReglaComunidad.CUOTA_INTERNET: {
      const pi = p as ParametrosCuotaInternet;
      if (typeof pi.anchoBandaBaseMbps !== "number" || pi.anchoBandaBaseMbps < 0) {
        errores.push("anchoBandaBaseMbps debe ser un número >= 0");
      }
      if (typeof pi.anchoBandaMaximaMbps === "number" && pi.anchoBandaMaximaMbps < 0) {
        errores.push("anchoBandaMaximaMbps debe ser >= 0");
      }
      break;
    }
    case TipoReglaComunidad.CUOTA_PROCESAMIENTO: {
      const pp = p as ParametrosCuotaProcesamiento;
      if (typeof pp.nucleosBase !== "number" || pp.nucleosBase < 0) {
        errores.push("nucleosBase debe ser un número >= 0");
      }
      if (typeof pp.nucleosMaximos === "number" && pp.nucleosMaximos < 0) {
        errores.push("nucleosMaximos debe ser >= 0");
      }
      break;
    }
    case TipoReglaComunidad.RECIPROCIDAD: {
      const pr = p as ParametrosReciprocidad;
      if (typeof pr.minimoContribucionPorcentaje !== "number" || pr.minimoContribucionPorcentaje < 0 || pr.minimoContribucionPorcentaje > 100) {
        errores.push("minimoContribucionPorcentaje debe ser un número entre 0 y 100");
      }
      break;
    }
    case TipoReglaComunidad.DIVERSIDAD: {
      const pd = p as ParametrosDiversidad;
      for (const [campo, valor] of Object.entries(pd)) {
        if (typeof valor !== "number" || valor < 0) {
          errores.push(`${campo} debe ser un número >= 0`);
        }
      }
      break;
    }
    case TipoReglaComunidad.REPARACION: {
      const pr = p as ParametrosReparacion;
      if (typeof pr.tiempoMaximoReparacionMs !== "number" || pr.tiempoMaximoReparacionMs < 0) {
        errores.push("tiempoMaximoReparacionMs debe ser un número >= 0");
      }
      if (typeof pr.factorRedundancia !== "number" || pr.factorRedundancia <= 0) {
        errores.push("factorRedundancia debe ser un número > 0");
      }
      break;
    }
  }

  return {
    valida: errores.length === 0,
    errores,
  };
}

/**
 * Convierte una PropuestaReglaComunidad en un ProposalDraft para el motor de gobernanza.
 * Usa governance/propuestas.ts::proposalForChange con kind "set_config" simulado.
 */
export function propuestaReglaADraft(propuesta: PropuestaReglaComunidad): ProposalDraft {
  const payload: Record<string, string> = {
    scope: "community",
    scope_ref: propuesta.comunidadSlug,
    tipoRegla: propuesta.tipo,
    recurso: propuesta.recurso,
    parametros: JSON.stringify(propuesta.parametros),
  };

  return {
    command: {
      type: "set_config",
      payload,
    },
    title: propuesta.titulo,
    description: propuesta.descripcion,
    payload,
  };
}

/**
 * Calcula la cuota efectiva para un nodo según la regla vigente.
 * Soporta almacenamiento (GB), internet (Mbps) y procesamiento (núcleos).
 * Fórmula: base + contribucion * factorReciprocidad (con tope opcional).
 */
export function calcularCuotaEfectiva(
  regla: ReglaComunidad,
  entrada: EntradaCuotaAlmacenamiento | EntradaCuotaInternet | EntradaCuotaProcesamiento
): number {
  if (!esReglaVigente(regla)) return 0;

  const params = regla.parametros as ParametrosCuotaAlmacenamiento | ParametrosCuotaInternet | ParametrosCuotaProcesamiento;
  const factor = params.factorReciprocidad ?? 1.0;

  let base = 0;
  let contribucion = 0;
  let tope: number | undefined;

  switch (regla.tipo) {
    case TipoReglaComunidad.CUOTA_ALMACENAMIENTO: {
      if (regla.recurso !== RecursoCompartido.ALMACENAMIENTO) return 0;
      const p = params as ParametrosCuotaAlmacenamiento;
      base = p.cuotaBaseGb ?? 0;
      contribucion = Math.max(0, (entrada as EntradaCuotaAlmacenamiento).contribucionGb);
      tope = p.cuotaMaximaGb;
      break;
    }
    case TipoReglaComunidad.CUOTA_INTERNET: {
      if (regla.recurso !== RecursoCompartido.INTERNET) return 0;
      const p = params as ParametrosCuotaInternet;
      base = p.anchoBandaBaseMbps ?? 0;
      contribucion = Math.max(0, (entrada as EntradaCuotaInternet).contribucionMbps);
      tope = p.anchoBandaMaximaMbps;
      break;
    }
    case TipoReglaComunidad.CUOTA_PROCESAMIENTO: {
      if (regla.recurso !== RecursoCompartido.PROCESAMIENTO) return 0;
      const p = params as ParametrosCuotaProcesamiento;
      base = p.nucleosBase ?? 0;
      contribucion = Math.max(0, (entrada as EntradaCuotaProcesamiento).contribucionNucleos);
      tope = p.nucleosMaximos;
      break;
    }
    default:
      return 0;
  }

  let cuota = base + contribucion * factor;

  if (typeof tope === "number" && tope > 0) {
    cuota = Math.min(cuota, tope);
  }

  return Math.round(cuota * 100) / 100;
}

/**
 * Verifica si un nodo cumple la regla de reciprocidad.
 * Devuelve true si (contribucion / consumo) * 100 >= minimoContribucionPorcentaje.
 * Si consumo es 0, se considera que cumple (no hay demanda).
 */
export function verificarReciprocidadNodo(
  regla: ReglaComunidad,
  entrada: EntradaReciprocidad
): ResultadoReciprocidad {
  if (!esReglaVigente(regla)) return { cumple: false, porcentaje: 0 };
  if (regla.tipo !== TipoReglaComunidad.RECIPROCIDAD) return { cumple: false, porcentaje: 0 };

  const params = regla.parametros as ParametrosReciprocidad;
  const minimo = params.minimoContribucionPorcentaje ?? 50;

  const contribucion = Math.max(0, entrada.contribucionGb);
  const consumo = Math.max(0, entrada.consumoGb);

  if (consumo === 0) {
    return { cumple: true, porcentaje: 100 };
  }

  const porcentaje = (contribucion / consumo) * 100;
  return {
    cumple: porcentaje >= minimo,
    porcentaje: Math.round(porcentaje * 100) / 100,
  };
}

/**
 * Aplica la regla de almacenamiento vigente para una comunidad.
 * Devuelve la cuota efectiva y el ID de la regla aplicada.
 */
export function aplicarReglaAlmacenamiento(
  reglas: ReglaComunidad[],
  comunidadSlug: string,
  entrada: EntradaCuotaAlmacenamiento
): ResultadoCuotaEfectiva {
  const vigentes = obtenerReglasVigentes(reglas, comunidadSlug).filter(
    (r) => r.tipo === TipoReglaComunidad.CUOTA_ALMACENAMIENTO && r.recurso === RecursoCompartido.ALMACENAMIENTO
  );

  if (vigentes.length === 0) {
    return { cuotaEfectivaGb: 0, reglaAplicada: null };
  }

  // Usar la primera regla vigente (orden por fecha de vigencia descendente)
  const regla = vigentes.sort((a, b) => b.fechaVigencia.localeCompare(a.fechaVigencia))[0];
  const cuota = calcularCuotaEfectiva(regla, entrada);

  return { cuotaEfectivaGb: cuota, reglaAplicada: regla.id };
}

/**
 * Aplica la regla de internet vigente para una comunidad.
 */
export function aplicarReglaInternet(
  reglas: ReglaComunidad[],
  comunidadSlug: string,
  entrada: EntradaCuotaInternet
): ResultadoCuotaInternet {
  const vigentes = obtenerReglasVigentes(reglas, comunidadSlug).filter(
    (r) => r.tipo === TipoReglaComunidad.CUOTA_INTERNET && r.recurso === RecursoCompartido.INTERNET
  );

  if (vigentes.length === 0) {
    return { anchoBandaEfectivoMbps: 0, reglaAplicada: null };
  }

  const regla = vigentes.sort((a, b) => b.fechaVigencia.localeCompare(a.fechaVigencia))[0];
  const params = regla.parametros as ParametrosCuotaInternet;
  const base = params.anchoBandaBaseMbps ?? 0;
  const factor = params.factorReciprocidad ?? 1.0;
  const contribucion = Math.max(0, entrada.contribucionMbps);

  let anchoBanda = base + contribucion * factor;
  if (typeof params.anchoBandaMaximaMbps === "number" && params.anchoBandaMaximaMbps > 0) {
    anchoBanda = Math.min(anchoBanda, params.anchoBandaMaximaMbps);
  }

  return { anchoBandaEfectivoMbps: Math.round(anchoBanda * 100) / 100, reglaAplicada: regla.id };
}

/**
 * Aplica la regla de procesamiento vigente para una comunidad.
 */
export function aplicarReglaProcesamiento(
  reglas: ReglaComunidad[],
  comunidadSlug: string,
  entrada: EntradaCuotaProcesamiento
): ResultadoCuotaProcesamiento {
  const vigentes = obtenerReglasVigentes(reglas, comunidadSlug).filter(
    (r) => r.tipo === TipoReglaComunidad.CUOTA_PROCESAMIENTO && r.recurso === RecursoCompartido.PROCESAMIENTO
  );

  if (vigentes.length === 0) {
    return { nucleosEfectivos: 0, reglaAplicada: null };
  }

  const regla = vigentes.sort((a, b) => b.fechaVigencia.localeCompare(a.fechaVigencia))[0];
  const params = regla.parametros as ParametrosCuotaProcesamiento;
  const base = params.nucleosBase ?? 0;
  const factor = params.factorReciprocidad ?? 1.0;
  const contribucion = Math.max(0, entrada.contribucionNucleos);

  let nucleos = base + contribucion * factor;
  if (typeof params.nucleosMaximos === "number" && params.nucleosMaximos > 0) {
    nucleos = Math.min(nucleos, params.nucleosMaximos);
  }

  return { nucleosEfectivos: Math.round(nucleos * 100) / 100, reglaAplicada: regla.id };
}

/**
 * Verifica si una regla está en estado VIGENTE.
 */
export function esReglaVigente(regla: ReglaComunidad): boolean {
  return regla.estado === EstadoReglaComunidad.VIGENTE;
}

/**
 * Obtiene todas las reglas vigentes de una comunidad.
 */
export function obtenerReglasVigentes(reglas: ReglaComunidad[], comunidadSlug: string): ReglaComunidad[] {
  return reglas.filter(
    (r) => r.comunidadSlug === comunidadSlug && esReglaVigente(r)
  );
}

/**
 * Construye una ReglaComunidad a partir de una propuesta aprobada.
 * Para usar tras cerrar la votación en el motor de gobernanza.
 */
export function crearReglaDesdePropuestaAprobada(
  propuesta: PropuestaReglaComunidad,
  votos: { aFavor: number; enContra: number; abstencion: number }
): ReglaComunidad {
  const ahora = new Date().toISOString();
  return {
    id: generarId("regla"),
    comunidadSlug: propuesta.comunidadSlug,
    tipo: propuesta.tipo,
    recurso: propuesta.recurso,
    parametros: propuesta.parametros,
    estado: EstadoReglaComunidad.VIGENTE,
    fechaCreacion: propuesta.fechaCreacion,
    fechaVigencia: ahora,
    propuestaId: propuesta.id,
    votosAFavor: votos.aFavor,
    votosEnContra: votos.enContra,
    votosAbstencion: votos.abstencion,
  };
}

/**
 * Revoca una regla vigente (cambia estado a REVOCADA).
 */
export function revocarRegla(regla: ReglaComunidad): ReglaComunidad {
  return {
    ...regla,
    estado: EstadoReglaComunidad.REVOCADA,
  };
}

/**
 * Marca una regla como expirada.
 */
export function expirarRegla(regla: ReglaComunidad): ReglaComunidad {
  return {
    ...regla,
    estado: EstadoReglaComunidad.EXPIRADA,
    fechaExpiracion: new Date().toISOString(),
  };
}