import { BONSAI_MODELS } from "@/ai/astraura/integrations/bonsai";
import type { Medio } from "@/lib/astraura/capas/catalogo";

export interface ResultadoPredeterminado {
  modelo: string;
  capa: "reflejo" | "memoria" | "palabra" | "razon" | "profunda" | "voz" | "adaptador";
  motivo: string;
}

export interface ResultadoInstalado {
  modelo: string;
  familia: "ternary" | "bonsai";
  formatoCarga: "gguf" | "onnx" | "mlx";
}

const IDS_TERNARY = new Set([
  "ternary-27b-vlm",
  "ternary-8b",
  "ternary-4b",
  "ternary-1.7b",
]);

const IDS_BONSAI = new Set(["bonsai-1bit-27b", "bonsai-1bit-8b"]);

const IDS_CATALOGO: Record<string, { familia: "ternary" | "bonsai"; formatoCarga: "gguf" | "onnx" | "mlx"; ramMinMb: number; capa: "palabra" | "razon" | "profunda" } > = {
  "ternary-bonsai2.5-27b": { familia: "ternary", formatoCarga: "gguf", ramMinMb: 8192, capa: "profunda" },
  "ternary-bonsai2-27b": { familia: "ternary", formatoCarga: "gguf", ramMinMb: 16384, capa: "profunda" },
  "ternary-bonsai2-9b": { familia: "ternary", formatoCarga: "gguf", ramMinMb: 4096, capa: "razon" },
  "ternary-bonsai2-4b": { familia: "ternary", formatoCarga: "gguf", ramMinMb: 2560, capa: "palabra" },
  "ternary-bonsai2-2b": { familia: "ternary", formatoCarga: "gguf", ramMinMb: 2048, capa: "palabra" },
  "ternary-bonsai-4b": { familia: "ternary", formatoCarga: "gguf", ramMinMb: 3072, capa: "palabra" },
  "ternary-bonsai-8b": { familia: "ternary", formatoCarga: "gguf", ramMinMb: 6144, capa: "razon" },
  "ternary-bonsai-1.7b": { familia: "ternary", formatoCarga: "gguf", ramMinMb: 2048, capa: "palabra" },
  "ternary-bonsai-1.7b-onnx": { familia: "ternary", formatoCarga: "onnx", ramMinMb: 4096, capa: "palabra" },
  "bonsai-1bit-27b": { familia: "bonsai", formatoCarga: "gguf", ramMinMb: 12288, capa: "profunda" },
  "bonsai-1bit-8b": { familia: "bonsai", formatoCarga: "gguf", ramMinMb: 4096, capa: "razon" },
};

export function tipoModeloBonsai(id: string): "ternary" | "bonsai" | null {
  if (IDS_TERNARY.has(id) || id in IDS_CATALOGO && IDS_CATALOGO[id].familia === "ternary") {
    return "ternary";
  }
  if (IDS_BONSAI.has(id) || id in IDS_CATALOGO && IDS_CATALOGO[id].familia === "bonsai") {
    return "bonsai";
  }
  const modelo = BONSAI_MODELS.find((m) => m.id === id);
  if (modelo) return modelo.family;
  return null;
}

export function ramMinimaRequerida(id: string): number | null {
  if (id in IDS_CATALOGO) {
    return IDS_CATALOGO[id].ramMinMb;
  }
  const modelo = BONSAI_MODELS.find((m) => m.id === id);
  if (!modelo) return null;
  switch (modelo.size) {
    case "27B":
      return 8192;
    case "8B":
      return 6144;
    case "4B":
      return 3072;
    case "1.7B":
      return 2048;
    default:
      return null;
  }
}

const MODELOS_POR_RAM: Array<{ ramMax: number; modelo: string; capa: "palabra" | "razon" | "profunda"; familia: "ternary" | "bonsai"; formatoCarga: "gguf" | "onnx"; esOnnx: boolean }> = [
  { ramMax: 1024, modelo: "ternary-bonsai-1.7b-onnx", capa: "palabra", familia: "ternary", formatoCarga: "onnx", esOnnx: true },
  { ramMax: 2048, modelo: "ternary-bonsai2-2b", capa: "palabra", familia: "ternary", formatoCarga: "gguf", esOnnx: false },
  { ramMax: 3072, modelo: "ternary-bonsai-4b", capa: "palabra", familia: "ternary", formatoCarga: "gguf", esOnnx: false },
  { ramMax: 4096, modelo: "ternary-bonsai-1.7b-onnx", capa: "palabra", familia: "ternary", formatoCarga: "onnx", esOnnx: true },
  { ramMax: 6144, modelo: "ternary-bonsai2-9b", capa: "razon", familia: "ternary", formatoCarga: "gguf", esOnnx: false },
  { ramMax: 8192, modelo: "ternary-bonsai-8b", capa: "razon", familia: "ternary", formatoCarga: "gguf", esOnnx: false },
  { ramMax: 12288, modelo: "ternary-bonsai2.5-27b", capa: "profunda", familia: "ternary", formatoCarga: "gguf", esOnnx: false },
];

export function bonsaiPredeterminado(medio: Medio, ramLibresMb: number): ResultadoPredeterminado {
  if (medio === "web") {
    return {
      modelo: "ternary-bonsai-1.7b-onnx",
      capa: "palabra",
      motivo: "Web/PWA: modelo más ligero disponible.",
    };
  }

  const candidato = MODELOS_POR_RAM.findLast((m) => ramLibresMb >= m.ramMax);

  if (!candidato) {
    return {
      modelo: "ternary-bonsai-1.7b-onnx",
      capa: "palabra",
      motivo: "Recursos limitados: ONNX 1.7B como alternativa.",
    };
  }

  if (candidato.esOnnx) {
    return {
      modelo: candidato.modelo,
      capa: candidato.capa,
      motivo: "Web/PWA: modelo más ligero disponible.",
    };
  }

  if (ramLibresMb >= 12288 && candidato.modelo === "ternary-bonsai2.5-27b") {
    return {
      modelo: "ternary-bonsai2.5-27b",
      capa: "profunda",
      motivo:
        "Servidor con 10+ GB libres: Bonsai 2.5 27B (2026-11-24) como modelo principal.",
    };
  }

  if (ramLibresMb >= 6144 && candidato.modelo === "ternary-bonsai2-9b") {
    return {
      modelo: "ternary-bonsai2-9b",
      capa: "razon",
      motivo:
        "Computadora (4-10 GB): Bonsai 2 9B para razonamiento y palabra.",
    };
  }

  if (ramLibresMb >= 3072 && candidato.modelo === "ternary-bonsai-4b") {
    return {
      modelo: "ternary-bonsai-4b",
      capa: "palabra",
      motivo:
        "Computadora (4-10 GB): Bonsai 2 4B como alternativa ligera local.",
    };
  }

  if (candidato.modelo === "ternary-bonsai2-2b") {
    return {
      modelo: "ternary-bonsai2-2b",
      capa: "palabra",
      motivo:
        "Computadora con RAM limitada: modelo más pequeño disponible (2B).",
    };
  }

  return {
    modelo: candidato.modelo,
    capa: candidato.capa,
    motivo: `Modelo recomendado: ${candidato.modelo} (${candidato.capa})`,
  };
}

const FORMATO_POR_MODELO: Record<string, "gguf" | "onnx" | "mlx"> = {
  "ternary-bonsai2.5-27b": "gguf",
  "ternary-bonsai2-27b": "gguf",
  "ternary-bonsai-8b": "gguf",
  "ternary-bonsai-4b": "gguf",
  "ternary-bonsai-1.7b": "gguf",
  "ternary-bonsai-1.7b-onnx": "onnx",
  "ternary-bonsai2-9b": "gguf",
  "ternary-bonsai2-4b": "gguf",
  "ternary-bonsai2-2b": "gguf",
  "bonsai-1bit-27b": "gguf",
  "bonsai-1bit-8b": "gguf",
};

export function bonsaiInstaladoPredeterminado(medio: Medio, ramLibresMb: number): ResultadoInstalado {
  const pred = bonsaiPredeterminado(medio, ramLibresMb);
  const familia = tipoModeloBonsai(pred.modelo) ?? "ternary";
  const formatoCarga = FORMATO_POR_MODELO[pred.modelo] ?? "gguf";

  return {
    modelo: pred.modelo,
    familia,
    formatoCarga,
  };
}