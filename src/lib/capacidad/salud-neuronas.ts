/**
 * salud-neuronas · monitoreo de salud del enjambre de neuronas (CX1002 · capacidad-1002).
 * Módulo puro: sin red, sin disco, sin credenciales ni procesos.
 */

export type CategoriaSalud = "óptima" | "saludable" | "advertencia" | "crítica";

export interface EstadoNeuronaSalud {
  id: string;
  salud_global: number;
  cpu_pct: number;
  memoria_pct: number;
  tareas_en_cola: number;
  latencia_ms: number;
}

export interface EstadisticasGenerales {
  total: number;
  porcentaje_criticas: number;
  porcentaje_sanas: number;
  porcentaje_advertencia: number;
  porcentaje_optimas: number;
}

export interface NeuronasPorCategoria {
  óptima: EstadoNeuronaSalud[];
  saludable: EstadoNeuronaSalud[];
  advertencia: EstadoNeuronaSalud[];
  crítica: EstadoNeuronaSalud[];
}

export function clasificarNeurona(neurona: EstadoNeuronaSalud): CategoriaSalud {
  const salud = neurona.salud_global;
  if (salud > 80) return "óptima";
  if (salud > 60) return "saludable";
  if (salud > 40) return "advertencia";
  return "crítica";
}

function redondearDosDecimales(valor: number): number {
  return Math.round(valor * 100) / 100;
}

export function obtenerEstadisticasGenerales(
  neuronas: EstadoNeuronaSalud[],
): EstadisticasGenerales {
  const total = neuronas.length;
  if (total === 0) {
    return {
      total: 0,
      porcentaje_criticas: 0,
      porcentaje_sanas: 0,
      porcentaje_advertencia: 0,
      porcentaje_optimas: 0,
    };
  }

  let criticas = 0;
  let sanas = 0;
  let advertencia = 0;
  let optimas = 0;

  for (const neurona of neuronas) {
    const categoria = clasificarNeurona(neurona);
    switch (categoria) {
      case "crítica":
        criticas++;
        break;
      case "advertencia":
        advertencia++;
        sanas++; // advertencia cuenta como sana (no crítica)
        break;
      case "saludable":
        sanas++;
        break;
      case "óptima":
        optimas++;
        sanas++; // óptima también cuenta como sana
        break;
    }
  }

  return {
    total,
    porcentaje_criticas: redondearDosDecimales((criticas / total) * 100),
    porcentaje_sanas: redondearDosDecimales((sanas / total) * 100),
    porcentaje_advertencia: redondearDosDecimales((advertencia / total) * 100),
    porcentaje_optimas: redondearDosDecimales((optimas / total) * 100),
  };
}

export function obtenerNeuronasPorCategoria(
  neuronas: EstadoNeuronaSalud[],
): NeuronasPorCategoria {
  const resultado: NeuronasPorCategoria = {
    óptima: [],
    saludable: [],
    advertencia: [],
    crítica: [],
  };

  for (const neurona of neuronas) {
    const categoria = clasificarNeurona(neurona);
    resultado[categoria].push(neurona);
  }

  return resultado;
}

export function obtenerNeuronasCriticas(
  neuronas: EstadoNeuronaSalud[],
): EstadoNeuronaSalud[] {
  return neuronas.filter((n) => clasificarNeurona(n) === "crítica");
}