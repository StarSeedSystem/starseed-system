// Módulo puro: calcula el modelo Bonsai según capacidad del aparato
// sin efectos laterales, red ni credenciales.
// Tabla de tamaños de modelos Bonsai en GB, por rango de RAM libre
export const TAMANOS_BONSAI = {
  servidor: { minRamLibreGb: 10, modelo: 'Ternary Bonsai 2.5 27B', tamanoGb: 27 },
  computadora: { minRamLibreGb: 4, maxRamLibreGb: 10, modelo: 'Ternary Bonsai 2 9B', tamanoGb: 9 },
  telefonTableta: { minRamLibreGb: 1, maxRamLibreGb: 4, modelo: 'Bonsai 2 2B', tamanoGb: 2 },
  webPwa: { maxRamLibreGb: 1, modelo: 'Bonsai 1.7B ONNX', tamanoGb: 1.7 },
} as const;

// Tipos de aparato admitidos
export type TipoAparato =
  | 'servidor'
  | 'computadora'
  | 'telefono'
  | 'tableta'
  | 'web'
  | 'pwa';

export type CodigoError = 'RAM_NEGATIVA' | 'TIPO_DESCONOCIDO';

export interface ÉxitoReparto {
  éxito: true;
  modeloPredeterminado: string;
  tamanoGb: number;
  sugiereBonsai27B: boolean;
}

export interface ErrorReparto {
  éxito: false;
  codigo: CodigoError;
  mensaje: string;
  tipoAparato?: string;
}

export type ResultadoReparto = ÉxitoReparto | ErrorReparto;

/**
 * Determina el modelo Bonsai según la RAM libre y el tipo de aparato.
 * Pura: solo entradas, sin efectos laterales, sin red, sin disco.
 *
 * @param ramTotalGb - RAM total del aparato en GB
 * @param ramLibreGb - RAM libre del aparato en GB
 * @param tipoAparato - tipo: 'servidor' | 'computadora' | 'telefono' | 'tableta' | 'web' | 'pwa'
 * @returns Modelo sugerido u error tipado
 *
 * @example calcularRepartoBonsai(16, 5, 'computadora') → Ternary Bonsai 2 9B
 * @example calcularRepartoBonsai(4, 0, 'web') → Bonsai 1.7B ONNX
 */
export function calcularRepartoBonsai(
  ramTotalGb: number,
  ramLibreGb: number,
  tipoAparato: string
): ResultadoReparto {
  // Validación: RAM libre negativa
  if (ramLibreGb < 0) {
    return {
      éxito: false,
      codigo: 'RAM_NEGATIVA',
      mensaje: 'La RAM libre no puede ser negativa',
    };
  }

  // Validación: tipo de aparato desconocido
  const tiposValidos: TipoAparato[] = [
    'servidor',
    'computadora',
    'telefono',
    'tableta',
    'web',
    'pwa',
  ];
  const tipoNormalizado = tipoAparato.toLowerCase().trim();
  const tipoEnum = tiposValidos.find((t) => t === tipoNormalizado);

  if (!tipoEnum) {
    return {
      éxito: false,
      codigo: 'TIPO_DESCONOCIDO',
      mensaje: `Tipo de aparato desconocido: ${tipoAparato}`,
      tipoAparato,
    };
  }

  // Determinar modelo según rangos de RAM libre (lógica basada en la tabla capacidad-1002)
  let modeloPredeterminado: string;
  let tamanoGb: number;
  let sugiereBonsai27B: boolean;

  const ramLibre = ramLibreGb;

  if (ramLibre >= 10) {
    // Servidor: ≥10 GB libres → Ternary Bonsai 2.5 27B
    modeloPredeterminado = 'Ternary Bonsai 2.5 27B';
    tamanoGb = 27;
    sugiereBonsai27B = true;
  } else if (ramLibre >= 4) {
    // Computadora: 4–10 GB → Ternary Bonsai 2 9B
    modeloPredeterminado = 'Ternary Bonsai 2 9B';
    tamanoGb = 9;
    sugiereBonsai27B = false;
  } else if (ramLibre >= 1) {
    // Teléfono/Tableta: 1–4 GB → Bonsai 2 2B
    modeloPredeterminado = 'Bonsai 2 2B';
    tamanoGb = 2;
    sugiereBonsai27B = false;
  } else {
    // Web/PWA: <1 GB (incluye 0) → Bonsai 1.7B ONNX
    modeloPredeterminado = 'Bonsai 1.7B ONNX';
    tamanoGb = 1.7;
    sugiereBonsai27B = false;
  }

  return {
    éxito: true,
    modeloPredeterminado,
    tamanoGb,
    sugiereBonsai27B,
  };
}