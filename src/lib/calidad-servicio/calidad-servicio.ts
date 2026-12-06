/**
 * Calidad de servicio adaptativa por prioridad de mensajes.
 * Define 4 niveles de prioridad con presupuesto de CPU distinto por nivel.
 */

export type NivelPrioridad = "crítica" | "alta" | "normal" | "baja";

export type Mensaje = {
  id: string;
  prioridad: NivelPrioridad;
  timestamp: number;
  payload: unknown;
};

export type ResultadoPorPrioridad = {
  latencia_p50: number;
  latencia_p99: number;
  procesados: number;
  descartados: number;
};

export type ResultadoCalidadServicio = {
  por_prioridad: Record<NivelPrioridad, ResultadoPorPrioridad>;
  presupuesto_cpu_cumplido: boolean;
};

const PRESUPUESTO_CPU_POR_NIVEL: Record<NivelPrioridad, number> = {
  crítica: 0.4,
  alta: 0.3,
  normal: 0.2,
  baja: 0.1,
};

const LATENCIA_BASE_POR_NIVEL: Record<NivelPrioridad, number> = {
  crítica: 5,
  alta: 15,
  normal: 30,
  baja: 60,
};

function calcularPercentil(valores: number[], percentil: number): number {
  if (valores.length === 0) return 0;
  const ordenados = [...valores].sort((a, b) => a - b);
  const indice = Math.ceil(percentil / 100 * ordenados.length) - 1;
  return ordenados[Math.max(0, indice)];
}

export function calidadServicioAdaptativa(
  mensajes: Mensaje[],
  cargaCpu: number
): ResultadoCalidadServicio {
  const mensajesPorPrioridad: Record<NivelPrioridad, Mensaje[]> = {
    crítica: [],
    alta: [],
    normal: [],
    baja: [],
  };

  for (const mensaje of mensajes) {
    mensajesPorPrioridad[mensaje.prioridad].push(mensaje);
  }

  const latenciasPorPrioridad: Record<NivelPrioridad, number[]> = {
    crítica: [],
    alta: [],
    normal: [],
    baja: [],
  };

  const procesadosPorPrioridad: Record<NivelPrioridad, number> = {
    crítica: 0,
    alta: 0,
    normal: 0,
    baja: 0,
  };

  const descartadosPorPrioridad: Record<NivelPrioridad, number> = {
    crítica: 0,
    alta: 0,
    normal: 0,
    baja: 0,
  };

  const factorCarga = cargaCpu / 100;
  let cpuUsada = 0;

  const prioridadesOrdenadas: NivelPrioridad[] = ["crítica", "alta", "normal", "baja"];

  for (const prioridad of prioridadesOrdenadas) {
    const mensajesNivel = mensajesPorPrioridad[prioridad];
    const presupuesto = PRESUPUESTO_CPU_POR_NIVEL[prioridad];
    const cpuDisponible = presupuesto * (1 - factorCarga) * 1000;
    const latenciaBase = LATENCIA_BASE_POR_NIVEL[prioridad];

    let procesados = 0;
    for (const mensaje of mensajesNivel) {
      const cpuRequerida = latenciaBase * factorCarga;
      if (cpuUsada + cpuRequerida <= cpuDisponible + 100) {
        const latencia = latenciaBase * factorCarga + Math.random() * 10;
        latenciasPorPrioridad[prioridad].push(latencia);
        procesados++;
        cpuUsada += cpuRequerida;
      } else {
        descartadosPorPrioridad[prioridad]++;
      }
    }
    procesadosPorPrioridad[prioridad] = procesados;
  }

  const por_prioridad: Record<NivelPrioridad, ResultadoPorPrioridad> = {
    crítica: {
      latencia_p50: calcularPercentil(latenciasPorPrioridad.crítica, 50),
      latencia_p99: calcularPercentil(latenciasPorPrioridad.crítica, 99),
      procesados: procesadosPorPrioridad.crítica,
      descartados: descartadosPorPrioridad.crítica,
    },
    alta: {
      latencia_p50: calcularPercentil(latenciasPorPrioridad.alta, 50),
      latencia_p99: calcularPercentil(latenciasPorPrioridad.alta, 99),
      procesados: procesadosPorPrioridad.alta,
      descartados: descartadosPorPrioridad.alta,
    },
    normal: {
      latencia_p50: calcularPercentil(latenciasPorPrioridad.normal, 50),
      latencia_p99: calcularPercentil(latenciasPorPrioridad.normal, 99),
      procesados: procesadosPorPrioridad.normal,
      descartados: descartadosPorPrioridad.normal,
    },
    baja: {
      latencia_p50: calcularPercentil(latenciasPorPrioridad.baja, 50),
      latencia_p99: calcularPercentil(latenciasPorPrioridad.baja, 99),
      procesados: procesadosPorPrioridad.baja,
      descartados: descartadosPorPrioridad.baja,
    },
  };

  const presupuesto_cpu_cumplido = cpuUsada <= 1000;

  return { por_prioridad, presupuesto_cpu_cumplido };
}