// Enrutador de modelos por capacidad de dispositivo (capacidad-1002 · CAP1002B).
// Módulo PURO: sin red, sin disco, sin credenciales ni procesos. La actualización
// automática es un stub que simula comprobar versiones nuevas sin salir a la red.
// Tabla de reparto (plan-bonsai-astraura-1201): servidor → Bonsai 2 9B;
// computadora → Bonsai 2 4B; teléfono y tableta → Bonsai 2 2B; web/PWA → Bonsai 1.7B ONNX.

export const CAPACIDADES_DISPOSITIVO = [
  "servidor",
  "computadora",
  "telefono",
  "tableta",
  "web",
] as const;

export type CapacidadDispositivo = (typeof CAPACIDADES_DISPOSITIVO)[number];

export type TipoModeloConfig = "bonsai" | "laya" | "bitnet" | "needle";

export interface ModeloConfig {
  id: string;
  nombre: string;
  tipo: TipoModeloConfig;
  local: boolean;
  tamanoGB: number;
  formato: string;
}

export interface EnrutadorModelos {
  principal: ModeloConfig;
  opciones: ModeloConfig[];
  actualizarAutomatico: () => Promise<void>;
}

// Modelo principal que fija la tabla de reparto para cada capacidad de aparato.
const PRINCIPALES: Record<CapacidadDispositivo, ModeloConfig> = {
  servidor: {
    id: "bonsai2-9b-q2_0",
    nombre: "Bonsai 2 9B Q2_0",
    tipo: "bonsai",
    local: true,
    tamanoGB: 2.56,
    formato: "Q2_0",
  },
  computadora: {
    id: "bonsai2-4b-q2_0",
    nombre: "Bonsai 2 4B Q2_0",
    tipo: "bonsai",
    local: true,
    tamanoGB: 1.21,
    formato: "Q2_0",
  },
  telefono: {
    id: "bonsai2-2b-q2_0",
    nombre: "Bonsai 2 2B Q2_0",
    tipo: "bonsai",
    local: true,
    tamanoGB: 0.55,
    formato: "Q2_0",
  },
  tableta: {
    id: "bonsai2-2b-q2_0",
    nombre: "Bonsai 2 2B Q2_0",
    tipo: "bonsai",
    local: true,
    tamanoGB: 0.55,
    formato: "Q2_0",
  },
  web: {
    id: "bonsai1-7b-onnx",
    nombre: "Bonsai 1.7B ONNX",
    tipo: "bonsai",
    local: true,
    tamanoGB: 0.5,
    formato: "ONNX",
  },
};

// Alternativas locales que siempre acompañan al modelo principal.
const OPCIONES_BASE: readonly ModeloConfig[] = [
  {
    id: "laya",
    nombre: "Laya",
    tipo: "laya",
    local: true,
    tamanoGB: 0.4,
    formato: "int8",
  },
  {
    id: "bitnet-158",
    nombre: "BitNet 1.58-bit",
    tipo: "bitnet",
    local: true,
    tamanoGB: 1.1,
    formato: "i2_s",
  },
  {
    id: "needle-3",
    nombre: "Needle 3",
    tipo: "needle",
    local: true,
    tamanoGB: 0.05,
    formato: "ONNX",
  },
];

export function construirEnrutador(
  capacidad: CapacidadDispositivo,
): EnrutadorModelos {
  const principal = PRINCIPALES[capacidad];
  if (!principal) {
    throw new Error(`Capacidad de dispositivo desconocida: ${String(capacidad)}`);
  }
  return {
    principal: { ...principal },
    opciones: OPCIONES_BASE.map((opcion) => ({ ...opcion })),
    actualizarAutomatico: async () => {
      // Stub sin red: simula comprobar si hay versiones nuevas y no hace nada.
    },
  };
}
