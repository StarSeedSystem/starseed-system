import type { Medio } from "@/lib/astraura/capas/catalogo";

export interface ModeloBonsaiPredeterminado {
  modelo: string;
  tamanioRamGb: number;
  formato: "gguf" | "mlx" | "onnx";
  ubicacion: "local" | "malla" | "web";
  usaMalla: boolean;
  instalado: boolean;
  nota: string;
  preferencia?: "mlx" | "cuda";
}

export interface ObtenerModeloPredeterminadoArgs {
  medio: Medio;
  ramLibreMb: number;
  preferencia?: "mlx" | "cuda";
  requerirInstalado?: boolean;
}

const MODELO_DEFAULTS: Record<string, Omit<ModeloBonsaiPredeterminado, "modelo" | "tamanioRamGb">> = {
  "ten-2.5-27b-ptq1": {
    formato: "gguf",
    ubicacion: "local",
    usaMalla: false,
    instalado: false,
    nota: "Sugerido: Q2_0 7,67 GB en CPU / PTQ1_0 5,99 GB en Metal-CUDA (requiere ≥10 GB libres)",
  },
  "ten-2.5-27b-mlx": {
    formato: "mlx",
    ubicacion: "local",
    usaMalla: false,
    instalado: false,
    nota: "Sugerido: variante MLX 2-bit para el servidor con ≥10 GB libres",
  },
  "ten-2-9b": {
    formato: "gguf",
    ubicacion: "local",
    usaMalla: false,
    instalado: false,
    nota: "Computadora (8-12 GB libres)",
  },
  "ten-2-4b": {
    formato: "gguf",
    ubicacion: "local",
    usaMalla: false,
    instalado: false,
    nota: "Computadora (4-8 GB libres)",
  },
  "ten-2-2b": {
    formato: "gguf",
    ubicacion: "local",
    usaMalla: false,
    instalado: false,
    nota: "Maggabox o tablet (~3 GB libres)",
  },
  "ten-1.7b-onnx": {
    formato: "onnx",
    ubicacion: "web",
    usaMalla: false,
    instalado: true,
    nota: "Web/PWA, respuesta rápida",
  },
  "malla-27b-mlx": {
    formato: "mlx",
    ubicacion: "malla",
    usaMalla: true,
    instalado: false,
    nota: "27B a distancia por la malla (RAM insuficiente)",
  },
};

const LIMITE_SERVIDOR_GB = 10;
const LIMITE_COMPUTADORA_MEDIA_GB = 8;
const LIMITE_COMPUTADORA_BAJA_GB = 4;
const LIMITE_MOVIL_GB = 3;

function crearResultado(
  modelo: string,
  tamanioRamGb: number,
  defaultsKey: string,
): ModeloBonsaiPredeterminado {
  const d = MODELO_DEFAULTS[defaultsKey];
  return {
    modelo,
    tamanioRamGb,
    formato: d.formato,
    ubicacion: d.ubicacion,
    usaMalla: d.usaMalla,
    instalado: d.instalado,
    nota: d.nota,
  };
}

const LANZA_MALLA = {
  modelo: "ternary-bonsai2.5-27b-mlx",
  tamanioRamGb: 8,
  formato: "mlx" as const,
  ubicacion: "malla" as const,
  usaMalla: true,
  instalado: false,
  nota: "27B a distancia por la malla (RAM insuficiente)",
};

export function obtenerModeloPredeterminadoBonsai(
  args: ObtenerModeloPredeterminadoArgs,
): ModeloBonsaiPredeterminado {
  const { medio, ramLibreMb, preferencia, requerirInstalado } = args;
  const ramLibreGb = ramLibreMb / 1024;

  let resultado: ModeloBonsaiPredeterminado;

  if (medio === "servidor") {
    if (ramLibreGb >= LIMITE_SERVIDOR_GB) {
      if (preferencia === "mlx") {
        resultado = crearResultado("ternary-bonsai2.5-27b-mlx", 8, "ten-2.5-27b-mlx");
      } else {
        resultado = crearResultado("ternary-bonsai2.5-27b-ptq1", 8, "ten-2.5-27b-ptq1");
      }
    } else if (ramLibreGb >= LIMITE_COMPUTADORA_BAJA_GB) {
      resultado = crearResultado("ternary-bonsai2-4b", 5, "ten-2-4b");
    } else {
      resultado = { ...LANZA_MALLA, tamanioRamGb: 8 };
    }
  } else if (medio === "web") {
    resultado = crearResultado("ternary-bonsai-1.7b-onnx", 0.37, "ten-1.7b-onnx");
  } else {
    if (ramLibreGb >= LIMITE_MOVIL_GB && ramLibreGb < LIMITE_COMPUTADORA_BAJA_GB) {
      resultado = crearResultado("ternary-bonsai2-2b", 3, "ten-2-2b");
    } else if (ramLibreGb >= 4 && ramLibreGb < 6) {
      resultado = { ...LANZA_MALLA };
    } else if (ramLibreGb >= LIMITE_COMPUTADORA_BAJA_GB) {
      if (ramLibreGb >= LIMITE_COMPUTADORA_MEDIA_GB) {
        resultado = crearResultado("ternary-bonsai2-9b", 6, "ten-2-9b");
      } else {
        resultado = crearResultado("ternary-bonsai2-4b", 5, "ten-2-4b");
      }
    } else {
      throw new Error("RAM insuficiente para modelo Bonsai 2.5 27B");
    }
  }

  if (requerirInstalado) {
    return { ...resultado, instalado: false };
  }

  return resultado;
}