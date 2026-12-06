export type BonsaiModel = "27B" | "9B" | "4B" | "2B";

export interface DetectorCapasResult {
  modeloOptimo: BonsaiModel;
  ramDisponibleGB: number;
}

export function detectarModeloBonsai(ramDisponibleGB: unknown): DetectorCapasResult {
  const ram = typeof ramDisponibleGB === "number" && !isNaN(ramDisponibleGB) && ramDisponibleGB >= 0
    ? ramDisponibleGB
    : 0;

  let modeloOptimo: BonsaiModel;

  if (ram >= 10) {
    modeloOptimo = "27B";
  } else if (ram >= 6) {
    modeloOptimo = "9B";
  } else if (ram >= 4) {
    modeloOptimo = "4B";
  } else {
    modeloOptimo = "2B";
  }

  return {
    modeloOptimo,
    ramDisponibleGB: ram
  };
}
