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

/**
 * Reparte nuevas tareas entre las neuronas sanas y descarga a las enfermas.
 * - Solo reciben tareas las neuronas con salud_global > umbralAsignacion y carga < cargaMaxima.
 * - Las neuronas con salud_global < umbralRecuperacion devuelven su cola al pool de recuperación.
 * - Se listan las neuronas cuya carga alcanza el umbral de sobrecarga.
 */
export function asignarTareas(
  neuronas: EstadoNeurona[],
  tareasNuevas: number,
  opciones: OpcionesBalanceo = {},
): ResultadoBalanceo {
  const umbralAsignacion = opciones.umbralAsignacion ?? UMBRAL_SALUD_ASIGNACION;
  const umbralRecuperacion = opciones.umbralRecuperacion ?? UMBRAL_SALUD_RECUPERACION;
  const cargaMaxima = opciones.cargaMaximaAsignacion ?? CARGA_MAXIMA_ASIGNACION;
  const umbralSobrecarga = opciones.umbralSobrecarga ?? UMBRAL_SOBRECARGA;

  const salud = new Map<string, number>();
  const carga = new Map<string, number>();
  const cola = new Map<string, number>();
  const capacidad = new Map<string, number>();
  const sobrecargadas: NeuronaSobrecargada[] = [];
  const reasignadas: TareasReasignadas[] = [];

  for (const neurona of neuronas) {
    const s = calcularSalud(neurona, opciones);
    const c = calcularCargaTareas(neurona, opciones);
    salud.set(neurona.id, s);
    carga.set(neurona.id, c);
    cola.set(neurona.id, neurona.tareas_en_cola);
    capacidad.set(neurona.id, capacidadDe(neurona, opciones));

    if (s < umbralRecuperacion) {
      reasignadas.push({
        neurona_id: neurona.id,
        tareas: neurona.tareas_en_cola,
        motivo: `salud_global ${s} por debajo del umbral de recuperación ${umbralRecuperacion}`,
      });
      cola.set(neurona.id, 0);
    }

    if (c >= umbralSobrecarga) {
      sobrecargadas.push({
        id: neurona.id,
        carga_tareas_pct: c,
        salud_global: s,
        motivo: `carga de tareas ${c}% supera el umbral de sobrecarga ${umbralSobrecarga}%`,
      });
    }
  }

  const asignadas: TareaAsignada[] = [];
  const pendientes = Math.max(0, Math.floor(tareasNuevas));
  for (let i = 0; i < pendientes; i++) {
    let elegida: EstadoNeurona | null = null;
    let menorCarga = Number.POSITIVE_INFINITY;
    for (const neurona of neuronas) {
      if ((salud.get(neurona.id) ?? 0) <= umbralAsignacion) continue;
      const cargaActual = carga.get(neurona.id) ?? 0;
      if (cargaActual >= cargaMaxima) continue;
      if (cargaActual < menorCarga) {
        menorCarga = cargaActual;
        elegida = neurona;
      }
    }
    if (!elegida) break;

    const id = elegida.id;
    const nuevaCola = (cola.get(id) ?? 0) + 1;
    cola.set(id, nuevaCola);
    const nuevaCarga = redondear((nuevaCola / (capacidad.get(id) ?? CAPACIDAD_TAREAS_DEFECTO)) * 100);
    carga.set(id, nuevaCarga);
    asignadas.push({ tarea_id: `tarea-${i + 1}`, neurona_id: id });

    if (nuevaCarga >= umbralSobrecarga && !sobrecargadas.some((sobre) => sobre.id === id)) {
      sobrecargadas.push({
        id,
        carga_tareas_pct: nuevaCarga,
        salud_global: salud.get(id) ?? 0,
        motivo: `carga de tareas ${nuevaCarga}% supera el umbral de sobrecarga ${umbralSobrecarga}%`,
      });
    }
  }

  return {
    tareas_asignadas: asignadas,
    tareas_reasignadas: reasignadas,
    neuronas_sobrecargadas: sobrecargadas,
  };
}
