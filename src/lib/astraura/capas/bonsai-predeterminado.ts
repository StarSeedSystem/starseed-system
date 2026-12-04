export interface ModeloBonsaiPredeterminado {
  id: string;
  ramMinMb: number;
  discoMb: number;
  familia: "ternary" | "bonsai";
  formato: "gguf" | "onnx";
  tipoInstalacion: "instalado" | "sugerido";
}

export interface TipoNodoBonsai {
  tipo: "servidor" | "computadora" | "maggabox" | "web";
  modeloId: string;
  ramMinMb: number;
  discoMb: number;
}

const TS_27B = 5930;
const TS_9B = 1997;
const TS_4B = 949;
const TS_2B = 429;
const TS_1P7B = 370;

export const BONSAI_PREDeterminado: ModeloBonsaiPredeterminado[] = [
  { id: "ternary-bonsai2.5-27b", ramMinMb: 8192, discoMb: TS_27B, familia: "ternary", formato: "gguf", tipoInstalacion: "sugerido" },
  { id: "ternary-bonsai2-27b", ramMinMb: 16384, discoMb: TS_27B, familia: "ternary", formato: "gguf", tipoInstalacion: "instalado" },
  { id: "ternary-bonsai2-9b", ramMinMb: 4096, discoMb: TS_9B, familia: "ternary", formato: "gguf", tipoInstalacion: "instalado" },
  { id: "ternary-bonsai2-4b", ramMinMb: 2560, discoMb: TS_4B, familia: "ternary", formato: "gguf", tipoInstalacion: "instalado" },
  { id: "ternary-bonsai2-2b", ramMinMb: 2048, discoMb: TS_2B, familia: "ternary", formato: "gguf", tipoInstalacion: "instalado" },
  { id: "ternary-bonsai-4b", ramMinMb: 3072, discoMb: 860, familia: "ternary", formato: "gguf", tipoInstalacion: "instalado" },
  { id: "ternary-bonsai-1.7b", ramMinMb: 2048, discoMb: TS_1P7B, familia: "ternary", formato: "gguf", tipoInstalacion: "instalado" },
  { id: "ternary-bonsai-1.7b-onnx", ramMinMb: 4096, discoMb: TS_1P7B, familia: "ternary", formato: "onnx", tipoInstalacion: "instalado" },
];

export type TipoNodo = "servidor" | "computadora" | "maggabox" | "web";
export type MedioPlan = "nativo" | "web" | "pwa" | "servidor";

export function tipoNodoParaRam(ramMb: number): TipoNodo {
  if (ramMb >= 10240) return "servidor";
  if (ramMb > 3072) return "computadora";
  return "maggabox";
}

export function modeloBonsaiPredeterminado(ramMb: number, medio?: MedioPlan): string {
  if (medio === "web" || medio === "pwa") {
    return "ternary-bonsai-1.7b-onnx";
  }

  if (ramMb >= 10240) {
    return "ternary-bonsai2.5-27b";
  }

  if (ramMb >= 4096) {
    return "ternary-bonsai2-9b";
  }

  if (ramMb >= 3072) {
    return "ternary-bonsai2-4b";
  }

  return "ternary-bonsai2-2b";
}

export function tipoPredeterminado(ramMb: number, medio?: MedioPlan): "instalado" | "sugerido" {
  if (medio === "web" || medio === "pwa") {
    return "instalado";
  }

  if (ramMb >= 12000) {
    return "sugerido";
  }

  return "instalado";
}

export function requiereInstalacion(modeloId: string, ramMb: number): boolean {
  const modelo = BONSAI_PREDeterminado.find(m => m.id === modeloId);
  if (!modelo) return false;
  return ramMb >= modelo.ramMinMb;
}

export function infoModeloBonsai(modeloId: string): ModeloBonsaiPredeterminado | undefined {
  return BONSAI_PREDeterminado.find(m => m.id === modeloId);
}