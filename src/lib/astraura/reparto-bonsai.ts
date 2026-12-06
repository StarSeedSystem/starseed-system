// Reparto de Bonsai por neurona — qué modelo ternario le toca a cada aparato.
// Función pura: sin red, sin disco y sin tocar la configuración viva del OS.

export type TipoNeurona = "servidor" | "computadora" | "telefono" | "tableta" | "web";

export interface Neurona {
  tipo: TipoNeurona;
  ramLibreGB: number;
}

export interface EleccionBonsai {
  modelo: string;
  cuantizacion: string;
  tamanoGB: number;
  local: boolean;
  sugerencia27B: boolean;
  motivo: string;
}

interface ModeloBonsai {
  modelo: string;
  cuantizacion: string;
  tamanoGB: number;
}

const MODELOS = {
  b27: { modelo: "Ternary Bonsai 2.5 27B", cuantizacion: "Q2_0", tamanoGB: 7.67 },
  b9: { modelo: "Ternary Bonsai 2 9B", cuantizacion: "Q2_0", tamanoGB: 2.56 },
  b4: { modelo: "Ternary Bonsai 2 4B", cuantizacion: "Q2_0", tamanoGB: 1.21 },
  b2: { modelo: "Ternary Bonsai 2 2B", cuantizacion: "Q2_0", tamanoGB: 0.55 },
  b17: { modelo: "Ternary Bonsai 1.7B", cuantizacion: "ONNX", tamanoGB: 0.5 },
} satisfies Record<string, ModeloBonsai>;

function decimalEs(valor: number): string {
  return valor.toFixed(2).replace(/\.?0+$/, "").replace(".", ",");
}

function elegir(
  modelo: ModeloBonsai,
  ram: number,
  sugerencia27B: boolean,
  motivo: string,
): EleccionBonsai {
  const local = ram >= modelo.tamanoGB;
  const donde = local
    ? "Corre en local, sin gastar créditos."
    : `No caben los ${decimalEs(modelo.tamanoGB)} GB en los ${decimalEs(ram)} GB libres: se usa a distancia desde el servidor de la malla.`;
  return {
    modelo: modelo.modelo,
    cuantizacion: modelo.cuantizacion,
    tamanoGB: modelo.tamanoGB,
    local,
    sugerencia27B,
    motivo: `${motivo} ${donde}`,
  };
}

export function elegirBonsai(neurona: Neurona): EleccionBonsai {
  const ram = neurona.ramLibreGB;
  if (Number.isNaN(ram) || ram < 0) {
    throw new Error("RAM libre inválida: no puede ser negativa ni NaN.");
  }
  if (ram >= 10) {
    return elegir(
      MODELOS.b27,
      ram,
      true,
      `Con ${decimalEs(ram)} GB libres, esta neurona aguanta el modelo grande de 27B (${decimalEs(MODELOS.b27.tamanoGB)} GB).`,
    );
  }
  if (neurona.tipo === "servidor" && ram >= 3) {
    return elegir(
      MODELOS.b9,
      ram,
      false,
      `Es un servidor con ${decimalEs(ram)} GB libres: cabe el modelo de 9B (${decimalEs(MODELOS.b9.tamanoGB)} GB).`,
    );
  }
  if (neurona.tipo === "computadora" && ram >= 1.5) {
    return elegir(
      MODELOS.b4,
      ram,
      false,
      `Es una computadora con ${decimalEs(ram)} GB libres: cabe el modelo de 4B (${decimalEs(MODELOS.b4.tamanoGB)} GB).`,
    );
  }
  if (neurona.tipo === "web") {
    return elegir(
      MODELOS.b17,
      ram,
      false,
      `En la web solo corre la versión ligera en ONNX (${decimalEs(MODELOS.b17.tamanoGB)} GB).`,
    );
  }
  if (neurona.tipo === "telefono" || neurona.tipo === "tableta") {
    return elegir(
      MODELOS.b2,
      ram,
      false,
      `El teléfono o la tableta se queda con el modelo ligero de 2B (${decimalEs(MODELOS.b2.tamanoGB)} GB).`,
    );
  }
  return elegir(
    MODELOS.b2,
    ram,
    false,
    `No hay RAM libre para un modelo mayor: se queda con el de 2B (${decimalEs(MODELOS.b2.tamanoGB)} GB).`,
  );
}
