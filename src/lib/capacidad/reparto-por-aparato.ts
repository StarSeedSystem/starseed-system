

export type Aparato = "servidor" | "computadora" | "movil" | "web";

export interface Censo {
  ramTotalGb: number;
  ramLibreGb: number;
  tipo: Aparato;
}

const TABLA_CAPAS = [
  {
    modelo: "Ternary Bonsai 2.5 27B",
    minimoLibreGb: 10,
    tipos: ["servidor", "computadora"],
  },
  {
    modelo: "Ternary Bonsai 2 9B",
    minimoLibreGb: 3,
    tipos: ["servidor"],
  },
  {
    modelo: "Ternary Bonsai 2 4B",
    minimoLibreGb: 2,
    tipos: ["computadora"],
  },
  {
    modelo: "Ternary Bonsai 2 2B",
    minimoLibreGb: 0.5,
    tipos: ["movil", "computadora"],
  },
  {
    modelo: "Ternary Bonsai 1.7B ONNX",
    minimoLibreGb: 0.3,
    tipos: ["web"],
  },
] as const;

export type Capa = (typeof TABLA_CAPAS)[number];

export function repartirModelo(censo: Censo): { modelo: string; local: boolean; motivo: string } {
  if (
    typeof censo.ramTotalGb !== "number" ||
    typeof censo.ramLibreGb !== "number" ||
    !isFinite(censo.ramTotalGb) ||
    !isFinite(censo.ramLibreGb) ||
    censo.ramTotalGb < 0 ||
    censo.ramLibreGb < 0
  ) {
    return { modelo: "remoto", local: false, motivo: "censo inválido" };
  }

  const fila = TABLA_CAPAS.find(
    (f) => f.tipos.includes(censo.tipo) && f.minimoLibreGb <= censo.ramLibreGb
  );

  if (!fila) {
    return {
      modelo: "remoto",
      local: false,
      motivo: "sin memoria suficiente para modelo local",
    };
  }

  if ((censo.tipo === "movil" || censo.tipo === "web") && fila.minimoLibreGb > censo.ramTotalGb * 0.6) {
    return {
      modelo: "remoto",
      local: false,
      motivo: `el modelo ${fila.modelo} requiere más del 60% de la RAM total (${(
        (fila.minimoLibreGb / censo.ramTotalGb) * 100
      ).toFixed(1)}%) para un dispositivo ${censo.tipo}`,
    };
  }

  return {
    modelo: fila.modelo,
    local: true,
    motivo: `modelo ${fila.modelo} para aparato ${censo.tipo}`,
  };
}