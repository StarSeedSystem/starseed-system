export type Aparato = 'servidor' | 'computadora' | 'movil' | 'web';

export interface Censo {
  ramTotalGb: number;
  ramLibreGb: number;
  tipo: Aparato;
}

export interface CapaModelo {
  modelo: string;
  minimoLibreGb: number;
  tipos: Aparato[];
}

export const TABLA_CAPAS: CapaModelo[] = [
  { modelo: 'Ternary Bonsai 2.5 27B', minimoLibreGb: 10, tipos: ['servidor', 'computadora'] },
  { modelo: 'Ternary Bonsai 2 9B', minimoLibreGb: 3, tipos: ['servidor'] },
  { modelo: 'Ternary Bonsai 2 4B', minimoLibreGb: 2, tipos: ['computadora'] },
  { modelo: 'Ternary Bonsai 2 2B', minimoLibreGb: 0.5, tipos: ['movil', 'computadora'] },
  { modelo: 'Ternary Bonsai 1.7B ONNX', minimoLibreGb: 0.3, tipos: ['web'] }
];

export function repartirModelo(censo: Censo): { modelo: string; local: boolean; motivo: string } {
  if (
    typeof censo.ramTotalGb !== 'number' ||
    typeof censo.ramLibreGb !== 'number' ||
    !Number.isFinite(censo.ramTotalGb) ||
    !Number.isFinite(censo.ramLibreGb) ||
    censo.ramTotalGb < 0 ||
    censo.ramLibreGb < 0 ||
    !['servidor', 'computadora', 'movil', 'web'].includes(censo.tipo)
  ) {
    return { modelo: 'remoto', local: false, motivo: 'censo inválido' };
  }

  for (const capa of TABLA_CAPAS) {
    if (capa.tipos.includes(censo.tipo) && censo.ramLibreGb >= capa.minimoLibreGb) {
      if ((censo.tipo === 'movil' || censo.tipo === 'web') && capa.minimoLibreGb > censo.ramTotalGb * 0.6) {
        return { modelo: 'remoto', local: false, motivo: 'modelo excede el 60% de la RAM total del aparato' };
      }
      return { modelo: capa.modelo, local: true, motivo: 'memoria suficiente para modelo local' };
    }
  }

  return { modelo: 'remoto', local: false, motivo: 'sin memoria suficiente para modelo local' };
}
