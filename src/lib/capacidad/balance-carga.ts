/**
 * balance-carga · reparto de tareas del enjambre de neuronas (BK1002 · capacidad-1002).
 * Módulo puro: sin red, sin disco, sin credenciales. Recibe el estado de cada neurona,
 * calcula su salud global a partir de sus recursos y decide a quién van las tareas nuevas.
 */

/** Estado medido de una neurona del enjambre. */
export interface EstadoNeurona {
  id: string;
  cpu_pct: number;
  memoria_pct: number;
  tareas_en_cola: number;
  latencia_ms: number;
  /** Capacidad máxima de tareas simultáneas; si falta se usa la de por defecto. */
  capacidad_max_tareas?: number;
}

/** Ajustes opables del balanceo. */
export interface OpcionesBalanceo {
  capacidadPorDefecto?: number;
  umbralAsignacion?: number;
  umbralRecuperacion?: number;
  cargaMaximaAsignacion?: number;
  latenciaReferenciaMs?: number;
  umbralSobrecarga?: number;
}

/** Una tarea nueva entregada a una neurona concreta. */
export interface TareaAsignada {
  tarea_id: string;
  neurona_id: string;
}

/** Tareas retiradas de una neurona enferma hacia el pool de recuperación. */
export interface TareasReasignadas {
  neurona_id: string;
  tareas: number;
  motivo: string;
}

/** Neurona cuyos recursos o cola ya están al límite. */
export interface NeuronaSobrecargada {
  id: string;
  carga_tareas_pct: number;
  salud_global: number;
  motivo: string;
}

/** Resultado completo del balanceo. */
export interface ResultadoBalanceo {
  tareas_asignadas: TareaAsignada[];
  tareas_reasignadas: TareasReasignadas[];
  neuronas_sobrecargadas: NeuronaSobrecargada[];
}

export const CAPACIDAD_TAREAS_DEFECTO = 10;
export const UMBRAL_SALUD_ASIGNACION = 70;
export const UMBRAL_SALUD_RECUPERACION = 40;
export const CARGA_MAXIMA_ASIGNACION = 70;
export const LATENCIA_REFERENCIA_MS = 1000;
export const UMBRAL_SOBRECARGA = 90;

function acotar(valor: number, min = 0, max = 100): number {
  if (!Number.isFinite(valor)) return min;
  return Math.min(max, Math.max(min, valor));
}

function redondear(valor: number): number {
  return Math.round(valor * 100) / 100;
}

/** Capacidad de tareas efectiva de una neurona. */
export function capacidadDe(neurona: EstadoNeurona, opciones: OpcionesBalanceo = {}): number {
  const capacidad = neurona.capacidad_max_tareas ?? opciones.capacidadPorDefecto ?? CAPACIDAD_TAREAS_DEFECTO;
  return capacidad > 0 ? capacidad : CAPACIDAD_TAREAS_DEFECTO;
}

/** Porcentaje de la capacidad de tareas ya ocupado (puede superar 100). */
export function calcularCargaTareas(neurona: EstadoNeurona, opciones: OpcionesBalanceo = {}): number {
  return redondear((neurona.tareas_en_cola / capacidadDe(neurona, opciones)) * 100);
}

/** Salud global (0..100): penaliza CPU, memoria, latencia y cola de tareas. */
export function calcularSalud(neurona: EstadoNeurona, opciones: OpcionesBalanceo = {}): number {
  const latenciaRef = opciones.latenciaReferenciaMs ?? LATENCIA_REFERENCIA_MS;
  const carga = calcularCargaTareas(neurona, opciones);
  const latencia = latenciaRef > 0 ? acotar((neurona.latencia_ms / latenciaRef) * 100) : 0;
  const penalizacion =
    acotar(neurona.cpu_pct) * 0.35 +
    acotar(neurona.memoria_pct) * 0.3 +
    latencia * 0.15 +
    acotar(carga) * 0.2;
  return redondear(acotar(100 - penalizacion));
}
