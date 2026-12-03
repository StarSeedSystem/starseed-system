// Reparto de capacidad Bonsai (plan-bonsai-astraura-1201, decisión 01-12).
// Módulo puro: sin red, sin disco, sin credenciales, sin node:*.

export type TipoAparato = "servidor" | "computadora" | "telefono" | "tableta" | "web";

export interface ModeloBonsai {
  id: string;
  nombre: string;
  formato: string;
  tamanoGB: number;
  minimoLibreGB: number;
  aparatos: TipoAparato[];
}

export const CATALOGO_BONSAI: readonly ModeloBonsai[] = [
  { id: "bonsai-2.5-27b-q2", nombre: "Ternary Bonsai 2.5 27B Q2_0", formato: "gguf", tamanoGB: 7.67, minimoLibreGB: 10, aparatos: ["servidor"] },
  { id: "bonsai-2-9b-q2", nombre: "Ternary Bonsai 2 9B Q2_0", formato: "gguf", tamanoGB: 2.56, minimoLibreGB: 4, aparatos: ["servidor", "computadora"] },
  { id: "bonsai-2-4b-q2", nombre: "Ternary Bonsai 2 4B Q2_0", formato: "gguf", tamanoGB: 1.21, minimoLibreGB: 2, aparatos: ["computadora"] },
  { id: "bonsai-2-2b-q2", nombre: "Ternary Bonsai 2 2B Q2_0", formato: "gguf", tamanoGB: 0.55, minimoLibreGB: 0.8, aparatos: ["servidor", "computadora", "telefono", "tableta"] },
  { id: "bonsai-1.7b-onnx", nombre: "Ternary Bonsai 1.7B ONNX", formato: "onnx", tamanoGB: 0.5, minimoLibreGB: 0, aparatos: ["web"] },
] as const;

const MODELOS_POR_TIPO: Record<TipoAparato, readonly string[]> = {
  servidor: ["bonsai-2.5-27b-q2", "bonsai-2-9b-q2"],
  computadora: ["bonsai-2-9b-q2", "bonsai-2-4b-q2", "bonsai-2-2b-q2"],
  telefono: ["bonsai-2-2b-q2"],
  tableta: ["bonsai-2-2b-q2"],
  web: ["bonsai-1.7b-onnx"],
} as const;

export function tipoAparatoValido(tipo: string): tipo is TipoAparato {
  return ["servidor", "computadora", "telefono", "tableta", "web"].includes(tipo);
}

function normalizarLibreGB(libreGB: number): number {
  return Number.isFinite(libreGB) && libreGB >= 0 ? libreGB : 0;
}

function mejorLocal(tipo: TipoAparato, libreGB: number): ModeloBonsai | null {
  for (const id of MODELOS_POR_TIPO[tipo]) {
    const m = CATALOGO_BONSAI.find((x) => x.id === id)!;
    if (m.minimoLibreGB <= libreGB) return m;
  }
  return null;
}

function modeloMasPequenoParaTipo(tipo: TipoAparato): ModeloBonsai | null {
  const ids = MODELOS_POR_TIPO[tipo];
  return ids.length ? CATALOGO_BONSAI.find((m) => m.id === ids[ids.length - 1])! : null;
}

export function elegirBonsai(aparato: { tipo: TipoAparato; libreGB: number }): {
  local: ModeloBonsai | null;
  remoto: ModeloBonsai | null;
  motivo: string;
} {
  const libre = normalizarLibreGB(aparato.libreGB);
  const esInvalido = !Number.isFinite(aparato.libreGB) || aparato.libreGB < 0;
  const local = esInvalido ? modeloMasPequenoParaTipo(aparato.tipo) : mejorLocal(aparato.tipo, libre);
  const modelo27b = CATALOGO_BONSAI.find((m) => m.id === "bonsai-2.5-27b-q2")!;

  if (!local) return { local: null, remoto: modelo27b, motivo: `Ningún modelo cabe en ${libre} GB libres; se usa 27B remoto` };
  if (local.id === "bonsai-2.5-27b-q2") return { local, remoto: null, motivo: `27B local (${local.tamanoGB} GB, mínimo ${local.minimoLibreGB} GB libres)` };
  if (aparato.tipo === "web") return { local, remoto: null, motivo: `${local.nombre} local (${local.tamanoGB} GB, mínimo ${local.minimoLibreGB} GB libres)` };
  return { local, remoto: modelo27b, motivo: `${local.nombre} local (${local.tamanoGB} GB, mínimo ${local.minimoLibreGB} GB libres); 27B remoto` };
}

export function sugerirActualizacion(actual: string, aparato: { tipo: TipoAparato; libreGB: number }): string | null {
  const elegido = elegirBonsai(aparato);
  return elegido.local?.id === actual ? null : elegido.local?.id ?? null;
}