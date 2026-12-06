export type TipoNeurona =
  | "servidor"
  | "computadora"
  | "telefono"
  | "tableta"
  | "web";

export interface ModeloBonsai {
  id: string;
  nombre: string;
  tamanoGB: number;
  formato: "Q2_0" | "PTQ1_0" | "mlx-2bit" | "ONNX";
  local: boolean;
}

export const MODELOS_BONSAI: readonly ModeloBonsai[] = [
  {
    id: "bonsai2-9b-q2_0",
    nombre: "Bonsai 2 9B Q2_0",
    tamanoGB: 2.56,
    formato: "Q2_0",
    local: true,
  },
  {
    id: "ternary-bonsai2-5-27b-q2_0",
    nombre: "Ternary Bonsai 2.5 27B Q2_0",
    tamanoGB: 7.67,
    formato: "Q2_0",
    local: true,
  },
  {
    id: "bonsai2-4b-q2_0",
    nombre: "Bonsai 2 4B Q2_0",
    tamanoGB: 1.21,
    formato: "Q2_0",
    local: true,
  },
  {
    id: "bonsai2-2b-q2_0",
    nombre: "Bonsai 2 2B Q2_0",
    tamanoGB: 0.55,
    formato: "Q2_0",
    local: true,
  },
  {
    id: "bonsai1-7b-onnx",
    nombre: "Bonsai 1.7B ONNX",
    tamanoGB: 0.5,
    formato: "ONNX",
    local: true,
  },
] as const;

export interface EntradaBonsai {
  tipo: TipoNeurona;
  ramLibreGB: number;
}

export interface ResultadoBonsai {
  predeterminado: ModeloBonsai;
  sugerencia: ModeloBonsai | null;
  motivo: string;
}

function obtenerModelo(id: string): ModeloBonsai {
  const m = MODELOS_BONSAI.find((x) => x.id === id);
  if (!m) throw new Error(`Modelo no encontrado: ${id}`);
  return m;
}

export function elegirBonsai(entrada: EntradaBonsai): ResultadoBonsai {
  const { tipo, ramLibreGB } = entrada;

  if (typeof ramLibreGB !== "number" || !Number.isFinite(ramLibreGB) || ramLibreGB < 0) {
    throw new Error("ramLibreGB debe ser un número finito no negativo");
  }

  const m9b = obtenerModelo("bonsai2-9b-q2_0");
  const m27b = obtenerModelo("ternary-bonsai2-5-27b-q2_0");
  const m4b = obtenerModelo("bonsai2-4b-q2_0");
  const m2b = obtenerModelo("bonsai2-2b-q2_0");
  const mOnnx = obtenerModelo("bonsai1-7b-onnx");

  switch (tipo) {
    case "servidor": {
      if (ramLibreGB >= 10) {
        return {
          predeterminado: m9b,
          sugerencia: m27b,
          motivo: "Servidor con 10 GB o más: Bonsai 2 9B y sugiere Ternary 27B",
        };
      }
      return {
        predeterminado: m9b,
        sugerencia: null,
        motivo: "Servidor con menos de 10 GB: Bonsai 2 9B",
      };
    }
    case "computadora": {
      if (ramLibreGB >= 4) {
        return {
          predeterminado: m4b,
          sugerencia: null,
          motivo: "Computadora con 4 GB o más: Bonsai 2 4B",
        };
      }
      return {
        predeterminado: m2b,
        sugerencia: null,
        motivo: "Computadora con menos de 4 GB: Bonsai 2 2B",
      };
    }
    case "telefono": {
      return {
        predeterminado: m2b,
        sugerencia: null,
        motivo: "Teléfono: Bonsai 2 2B",
      };
    }
    case "tableta": {
      return {
        predeterminado: m2b,
        sugerencia: null,
        motivo: "Tableta: Bonsai 2 2B",
      };
    }
    case "web": {
      return {
        predeterminado: mOnnx,
        sugerencia: null,
        motivo: "Web: Bonsai 1.7B ONNX",
      };
    }
  }
}