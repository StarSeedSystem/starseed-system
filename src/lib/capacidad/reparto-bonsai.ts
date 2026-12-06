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

export type TipoAparato = "servidor" | "computadora" | "telefono" | "tableta" | "web" | "pwa";

export interface ErrorReparto {
  tipo: "error";
  mensaje: string;
}

export interface ResultadoReparto {
  modeloPredeterminado: string;
  tamanoGb: number;
  sugiereBonsai27B: boolean;
}

export const REPARTO_POR_APARATO: readonly {
  tipo: TipoAparato;
  filas: readonly number[];
}[] = [
  { tipo: "servidor", filas: [0] },
  { tipo: "computadora", filas: [1, 2] },
  { tipo: "telefono", filas: [3] },
  { tipo: "tableta", filas: [4] },
  { tipo: "web", filas: [4] },
  { tipo: "pwa", filas: [4] },
];

export function calcularPorAparato(
  ramTotalGb: number,
  ramLibreGb: number,
  tipoAparato: TipoAparato
): ResultadoReparto | ErrorReparto {
  if (ramLibreGb < 0) return { tipo: "error", mensaje: "RAM libre negativa" };
  const config = REPARTO_POR_APARATO.find((c) => c.tipo === tipoAparato);
  if (!config) return { tipo: "error", mensaje: `Tipo ${tipoAparato} desconocido` };
  for (const idx of config.filas) {
    const fila = REPARTO_BONSAI[idx];
    if (!fila) continue;
    const min = fila.ramMinimaGb;
    const max = fila.ramMaximaGb ?? Infinity;
    if (ramLibreGb >= min && ramLibreGb <= max) {
      const sugiere27B = tipoAparato === "servidor" && ramLibreGb >= 10;
      return {
        modeloPredeterminado: fila.modelo,
        tamanoGb: fila.tamanoGb,
        sugiereBonsai27B: sugiere27B,
      };
    }
  }
  return { tipo: "error", mensaje: `RAM ${ramLibreGb} GB fuera de rango para ${tipoAparato}` };
}