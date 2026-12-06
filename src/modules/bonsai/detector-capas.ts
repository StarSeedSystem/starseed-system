export type CapaModelo = "27B" | "9B" | "4B" | "2B";

export function detectarCapaOptima(ramDisponibleGb: number): CapaModelo {
  if (typeof ramDisponibleGb !== "number") {
    throw new Error("RAM disponible debe ser un número");
  }

  if (Number.isNaN(ramDisponibleGb)) {
    throw new Error("RAM disponible debe ser un número válido");
  }

  if (!Number.isFinite(ramDisponibleGb)) {
    throw new Error("RAM disponible debe ser un número finito");
  }

  if (ramDisponibleGb <= 0) {
    throw new Error("RAM disponible debe ser un número positivo");
  }

  if (ramDisponibleGb >= 10) {
    return "27B";
  }

  if (ramDisponibleGb >= 6) {
    return "9B";
  }

  if (ramDisponibleGb >= 4) {
    return "4B";
  }

  return "2B";
}