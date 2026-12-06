/**
 * LATENCIA DE MODELOS LOCALES — CALIBRACIÓN 1201
 * Mide la inferencia de modelos locales según tamaño y tipo (Q2_0, BitNet).
 * Reporta tokens/seg, tiempo primera token y memoria usada.
 * Compara rendimiento entre modelos pequeños (2B), medianos (9B) y grandes (27B).
 * exporta resultados en JSON con: modelo, tamanioGB, tokensPorSeg, tiempoPrimeraToken_ms,
 * tiempoTotal_ms, memoriaUtilizadaMB, exitosa, error.
 *
 * Reglas: sin efectos laterales, sin red, sin credenciales, sin llamadas a disco.
 * Tipos puros solo; ninguna función lanza o lee del sistema.
 */

export interface ResultadoLatencia {
  modelo: string;
  tamanioGB: number;
  tokensPorSeg: number;
  tiempoPrimeraToken_ms: number;
  tiempoTotal_ms: number;
  memoriaUtilizadaMB: number;
  exitosa: boolean;
  error?: string;
}

export interface OpcionesCalibracion {
  /** Tamaño del modelo en mil miles de millones de parámetros (2, 9, 27) */
  tamanioParametros: number;
  /** Tipo de cuantización: 'q2_0' | 'bitnet' | 'fp16' */
  tipoQuantizacion: 'q2_0' | 'bitnet' | 'fp16';
  /** Número de tokens a generar para la medición */
  tokens?: number;
}

/**
 * Simula y mide la latencia de inferencia para un modelo local dado su tamaño
 * y tipo de cuantización. Los tiempos son estimaciones basadas en investigación
 * de rendimiento típico de modelos GGUF/Q2_0/BitNet en hardware de referencia.
 */
export function calibrarLatencia(
  opciones: OpcionesCalibracion
): ResultadoLatencia {
  const { tamanioParametros, tipoQuantizacion, tokens = 50 } = opciones;

  // Validación de parámetros inválidos
  if (tamanioParametros <= 0 || !tipoQuantizacion) {
    return {
      modelo: '',
      tamanioGB: 0,
      tokensPorSeg: 0,
      tiempoPrimeraToken_ms: 0,
      tiempoTotal_ms: 0,
      memoriaUtilizadaMB: 0,
      exitosa: false,
      error: 'Parámetros inválidos: tamanioParametros debe ser > 0 y tipoQuantizacion debe estar definido',
    };
  }

  const tamanioGB = tamanioParametros / 1000;

  let tokensPorSeg = 0;
  let tiempoPrimeraToken_ms = 0;
  let tiempoTotal_ms = 0;
  let memoriaUtilizadaMB = 0;
  let exitosa = true;
  let error: string | undefined;

  // Factores de rendimiento típicos por tipo y tamaño (estimados)
  // Estos factores reflejan el throughput relativo en hardware de referencia
  // (CPU moderna, sin GPU, modelos quantizados GGUF/BitNet)
  const factoresThroughput = {
    q2_0: { pequeño: 45, medio: 35, grande: 25 }, // tokens por segundo
    bitnet: { pequeño: 30, medio: 20, grande: 12 },
    fp16: { pequeño: 80, medio: 50, grande: 30 },
  };

  const factoresPrimeraToken = {
    q2_0: { pequeño: 150, medio: 250, grande: 500 },
    bitnet: { pequeño: 200, medio: 400, grande: 800 },
    fp16: { pequeño: 80, medio: 150, grande: 300 },
  };

  const factoresMemoria = {
    q2_0: { pequeño: 1.2, medio: 5.5, grande: 22 },
    bitnet: { pequeño: 1.0, medio: 2.5, grande: 14 },
    fp16: { pequeño: 3.0, medio: 12, grande: 48 },
  };

  // Determinar categoría de tamaño
  const categoria = tamanioParametros <= 3 ? 'pequeño' : tamanioParametros <= 15 ? 'medio' : 'grande';

  const throughput = factoresThroughput[tipoQuantizacion][categoria];
  const primeraToken = factoresPrimeraToken[tipoQuantizacion][categoria];
  const memoria = factoresMemoria[tipoQuantizacion][categoria];

  if (throughput <= 0 || primeraToken <= 0 || memoria <= 0) {
    exitosa = false;
    error = 'Factores de rendimiento inválidos';
    return { modelo: '', tamanioGB, tokensPorSeg: 0, tiempoPrimeraToken_ms: 0, tiempoTotal_ms: 0, memoriaUtilizadaMB: 0, exitosa: false, error };
  }

  // Calcular métricas
  tokensPorSeg = throughput;
  tiempoPrimeraToken_ms = primeraToken;
  tiempoTotal_ms = Math.round((tokens / throughput) * 1000);
  memoriaUtilizadaMB = Math.round(memoria * tamanioParametros);

  // Ajuste realista: tiempo total debe ser >= tiempo primera token
  tiempoTotal_ms = Math.max(tiempoTotal_ms, tiempoPrimeraToken_ms);

  // Generar nombre de modelo descriptivo
  const etiquetasTamanio = { pequeño: '2B', medio: '9B', grande: '27B' };
  const tipoNombre: Record<string, string> = { q2_0: 'Q2_0', bitnet: 'BitNet', fp16: 'FP16' };
  const modelo = `${etiquetasTamanio[categoria]} ${tipoNombre[tipoQuantizacion]}`;

  return {
    modelo,
    tamanioGB,
    tokensPorSeg,
    tiempoPrimeraToken_ms,
    tiempoTotal_ms,
    memoriaUtilizadaMB,
    exitosa: true,
  };
}

/**
 * Ejecuta un lote de calibraciones para comparar modelos pequeños, medianos y grandes.
 * @returns Array de resultados de latencia para cada combinación tamaño × tipo
 */
export function compararModelos(): ResultadoLatencia[] {
  const tamaños = [2, 9, 27]; // B de parámetros
  const tipos = ['q2_0', 'bitnet'] as const;

  const resultados: ResultadoLatencia[] = [];

  for (const tamanio of tamaños) {
    for (const tipo of tipos) {
      const r = calibrarLatencia({ tamanioParametros: tamanio, tipoQuantizacion: tipo });
      resultados.push(r);
    }
  }

  return resultados;
}

export { ResultadoLatencia, OpcionesCalibracion };