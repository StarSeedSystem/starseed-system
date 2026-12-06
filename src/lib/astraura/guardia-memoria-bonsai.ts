export type TipoAparato = "servidor" | "computadora" | "telefono" | "tableta" | "web";

export type ModeloBonsai = {
  id: string;
  nombre: string;
  tamanoGb: number;
  ramMinimaLibreGb: number;
};

export const CATALOGO_BONSAI: readonly ModeloBonsai[] = [
  { id: "ternary-bonsai2-5-27b-q2_0", nombre: "Ternary Bonsai 2.5 27B Q2_0", tamanoGb: 7.67, ramMinimaLibreGb: 10 },
  { id: "ternary-bonsai2-2-b9", nombre: "Ternary Bonsai 2 9B Q2_0", tamanoGb: 2.56, ramMinimaLibreGb: 4 },
  { id: "ternary-bonsai2-2-4b", nombre: "Ternary Bonsai 2 4B Q2_0", tamanoGb: 1.21, ramMinimaLibreGb: 2 },
  { id: "ternary-bonsai2-2-2b", nombre: "Ternary Bonsai 2 2B Q2_0", tamanoGb: 0.55, ramMinimaLibreGb: 1 },
  { id: "ternary-bonsai1-7b-onnx", nombre: "Ternary Bonsai 1.7B ONNX", tamanoGb: 0.5, ramMinimaLibreGb: 0 },
] as const;

export interface ElegirBonsaiEntrada {
  aparato: TipoAparato;
  ramLibreGb: number;
  margenGb?: number;
}

export interface ElegirBonsaiResultado {
  local: ModeloBonsai | null;
  remoto: ModeloBonsai | null;
  motivo: string;
}

export function elegirBonsai(entrada: ElegirBonsaiEntrada): ElegirBonsaiResultado {
  const margen = entrada.margenGb ?? 1;
  let ramUtil = entrada.ramLibreGb - margen;
  if (ramUtil < 0 || !Number.isFinite(ramUtil)) {
    ramUtil = 0;
  }

  const m27b = CATALOGO_BONSAI[0];
  const m9b = CATALOGO_BONSAI[1];
  const m4b = CATALOGO_BONSAI[2];
  const m2b = CATALOGO_BONSAI[3];
  const mOnnx = CATALOGO_BONSAI[4];

  if (entrada.aparato === "web") {
    return { local: mOnnx, remoto: null, motivo: `web: ${formatoGb(ramUtil)} GB usables → ${mOnnx.nombre}` };
  }

  const local = elegirLocal(entrada.aparato, ramUtil);
  const remoto = eligeRemoto(entrada.aparato, local);
  const motivo = construirMotivo(entrada.aparato, ramUtil, local, remoto);

  return { local, remoto, motivo };
}

function elegirLocal(aparato: TipoAparato, ramUtil: number): ModeloBonsai | null {
  if (aparato === "servidor") {
    if (ramUtil >= m27b.ramMinimaLibreGb) return m27b;
    if (ramUtil >= m9b.ramMinimaLibreGb) return m9b;
  }

  if (aparato === "computadora") {
    if (ramUtil >= m9b.ramMinimaLibreGb) return m9b;
    if (ramUtil >= m4b.ramMinimaLibreGb) return m4b;
  }

  if (aparato === "telefono" || aparato === "tableta") {
    if (ramUtil >= m2b.ramMinimaLibreGb) return m2b;
  }

  if (ramUtil >= m2b.ramMinimaLibreGb) return m2b;

  return null;
}

function eligeRemoto(aparato: TipoAparato, local: ModeloBonsai | null): ModeloBonsai | null {
  if (!local) return null;
  if (local.id === CATALOGO_BONSAI[0].id) return null;
  if (aparato !== "servidor") return null;
  return CATALOGO_BONSAI[0];
}

function construirMotivo(aparato: TipoAparato, ramUtil: number, local: ModeloBonsai | null, remoto: ModeloBonsai | null): string {
  if (!local) {
    return `RAM insuficiente: ${formatoGb(ramUtil)} GB`;
  }

  const base = `${aparato}: ${formatoGb(ramUtil)} GB usables → ${local.nombre}`;
  if (remoto) {
    return `${base}, ${remoto.nombre} remoto`;
  }
  return base;
}

function formatoGb(gb: number): string {
  return `${gb.toFixed(1)}`.replace(".", ",");
}

const m27b = CATALOGO_BONSAI[0];
const m9b = CATALOGO_BONSAI[1];
const m4b = CATALOGO_BONSAI[2];
const m2b = CATALOGO_BONSAI[3];
const mOnnx = CATALOGO_BONSAI[4];