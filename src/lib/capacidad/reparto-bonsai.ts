export interface FilaRepartoBonsai {
  ramMinimaGb: number;
  ramMaximaGb: number | null;
  modelo: string;
  tamanoGb: number;
}

export const REPARTO_BONSAI: readonly FilaRepartoBonsai[] = [
  { ramMinimaGb: 10, ramMaximaGb: null, modelo: "Ternary Bonsai 2.5 27B Q2_0", tamanoGb: 7.67 },
  { ramMinimaGb: 4, ramMaximaGb: 9.99, modelo: "Bonsai 2 9B Q2_0", tamanoGb: 2.56 },
  { ramMinimaGb: 2.5, ramMaximaGb: 3.99, modelo: "Bonsai 2 4B", tamanoGb: 1.95 },
  { ramMinimaGb: 1, ramMaximaGb: 2.49, modelo: "Bonsai 2 2B Q2_0", tamanoGb: 0.55 },
  { ramMinimaGb: 0.5, ramMaximaGb: 0.99, modelo: "Bonsai 1.7B ONNX", tamanoGb: 0.5 },
];

export function modeloParaMemoria(ramLibreGb: number): FilaRepartoBonsai | null {
  if (ramLibreGb < 0) return null;
  for (const fila of REPARTO_BONSAI) {
    const min = fila.ramMinimaGb;
    const max = fila.ramMaximaGb ?? Infinity;
    if (ramLibreGb >= min && ramLibreGb <= max) return fila;
  }
  return null;
}

export function validarReparto(): string[] {
  const problemas: string[] = [];
  for (let i = 0; i < REPARTO_BONSAI.length; i++) {
    const fila = REPARTO_BONSAI[i];
    if (fila.ramMinimaGb < 0) problemas.push(`Fila ${i}: ramMinimaGb negativa`);
    if (fila.tamanoGb > fila.ramMinimaGb) problemas.push(`Fila ${i}: tamanoGb mayor que ramMinimaGb`);
    if (i > 0) {
      const anterior = REPARTO_BONSAI[i - 1];
      const minActual = fila.ramMinimaGb;
      const maxAnterior = anterior.ramMaximaGb ?? Infinity;
      const maxActual = fila.ramMaximaGb ?? Infinity;
      if (minActual > maxAnterior) problemas.push(`Hueco entre fila ${i - 1} y ${i}`);
      if (maxActual > anterior.ramMinimaGb) problemas.push(`Rangos solapados entre fila ${i - 1} y ${i}`);
    }
    if (i > 0 && fila.ramMinimaGb > REPARTO_BONSAI[i - 1].ramMinimaGb) {
      problemas.push(`Filas desordenadas en índice ${i}`);
    }
  }
  return problemas;
}