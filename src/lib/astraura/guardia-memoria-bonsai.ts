// Tipo de aparato disponible en StarSeed OS
export type TipoAparato = "servidor" | "computadora" | "telefono" | "tableta" | "web";

// Modelo de IA Bonsai
export type ModeloBonsai = {
  id: string;
  nombre: string;
  tamanoGb: number;
  ramMinimaLibreGb: number;
};

// Catálogo de modelos, ordenados de mayor a menor tamaño
export const CATALOGO_BONSAI: readonly ModeloBonsai[] = [
  { id: "bonsai-27b-q2", nombre: "Ternary Bonsai 2.5 27B Q2_0", tamanoGb: 7.67, ramMinimaLibreGb: 10 },
  { id: "bonsai-9b-q2", nombre: "Ternary Bonsai 2 9B Q2_0", tamanoGb: 2.56, ramMinimaLibreGb: 4 },
  { id: "bonsai-4b-q2", nombre: "Ternary Bonsai 2 4B Q2_0", tamanoGb: 1.21, ramMinimaLibreGb: 2 },
  { id: "bonsai-2b-q2", nombre: "Ternary Bonsai 2 2B Q2_0", tamanoGb: 0.55, ramMinimaLibreGb: 1 },
  { id: "bonsai-1.7b-onnx", nombre: "Ternary Bonsai 1.7B ONNX", tamanoGb: 0.5, ramMinimaLibreGb: 0 },
];

// Función para elegir el modelo Bonsai adecuado
export function elegirBonsai(entrada: {
  aparato: TipoAparato;
  ramLibreGb: number;
  margenGb?: number;
}): { local: ModeloBonsai | null; remoto: ModeloBonsai | null; motivo: string } {
  const ramLibre = (isNaN(entrada.ramLibreGb) || entrada.ramLibreGb < 0) ? 0 : entrada.ramLibreGb;
  const margen = entrada.margenGb ?? 1;
  const ramUsable = Math.max(0, ramLibre - margen);

  if (entrada.aparato === "web") {
    const modelo = CATALOGO_BONSAI.find((m) => m.id === "bonsai-1.7b-onnx")!;
    return { local: modelo, remoto: null, motivo: `RAM utilizable: ${ramUsable.toFixed(1).replace(".", ",")} GB.` };
  }

  let local: ModeloBonsai | null = null;
  const modelosFiltrados = CATALOGO_BONSAI.filter((m) => {
    if (m.id === "bonsai-1.7b-onnx") return false;
    if (entrada.aparato === "telefono" || entrada.aparato === "tableta") return m.ramMinimaLibreGb <= 1;
    if (entrada.aparato === "computadora") return m.ramMinimaLibreGb <= 4;
    if (entrada.aparato === "servidor") return true;
    return true;
  });

  local = modelosFiltrados.find((m) => ramUsable >= m.ramMinimaLibreGb) || null;

  const remoto = local?.id === "bonsai-27b-q2" ? null : CATALOGO_BONSAI.find((m) => m.id === "bonsai-27b-q2")!;

  return {
    local,
    remoto,
    motivo: `RAM utilizable: ${ramUsable.toFixed(1).replace(".", ",")} GB.`,
  };
}
