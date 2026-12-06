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

export function tipoNeuronaValido(tipo: string): tipo is TipoNeurona {
  return ["servidor", "computadora", "telefono", "tableta", "web"].includes(tipo);
}

export function elegirBonsai(neurona: Neurona): EleccionBonsai {
  const { tipo, ramLibreGB } = neurona;

  if (!tipoNeuronaValido(tipo)) {
    throw new Error(`Tipo de neurona inválido: ${tipo}`);
  }

  if (typeof ramLibreGB !== "number" || Number.isNaN(ramLibreGB) || ramLibreGB < 0) {
    throw new Error("ramLibreGB debe ser un número positivo");
  }

  let modelo: string;
  let cuantizacion: string;
  let tamanoGB: number;
  let sugerencia27B = false;

  if (ramLibreGB >= 10) {
    modelo = "Ternary Bonsai 2.5 27B";
    cuantizacion = "Q2_0";
    tamanoGB = 7.67;
    sugerencia27B = true;
  } else if (tipo === "servidor" && ramLibreGB >= 3) {
    modelo = "Ternary Bonsai 2 9B";
    cuantizacion = "Q2_0";
    tamanoGB = 2.56;
  } else if (tipo === "computadora" && ramLibreGB >= 1.5) {
    modelo = "Ternary Bonsai 2 4B";
    cuantizacion = "Q2_0";
    tamanoGB = 1.21;
  } else if (tipo === "web") {
    modelo = "Ternary Bonsai 1.7B";
    cuantizacion = "ONNX";
    tamanoGB = 0.5;
  } else {
    modelo = "Ternary Bonsai 2 2B";
    cuantizacion = "Q2_0";
    tamanoGB = 0.55;
  }

  const local = ramLibreGB >= tamanoGB;
  const motivo = local
    ? ""
    : "No hay suficiente RAM libre en esta neurona; se usa a distancia desde el servidor de la malla";

  return { modelo, cuantizacion, tamanoGB, local, sugerencia27B, motivo };
}