export type Ambito = "privado" | "grupo" | "comunidad" | "publico";

export interface AlmacenCuotaInput {
  cuota: number;      // bytes
  usado: number;      // bytes
  libre: number;      // bytes
  ambito: Ambito;
}

const FACTORES_AMBITO: Record<Ambito, number> = {
  privado: 1.0,
  grupo: 0.8,
  comunidad: 0.6,
  publico: 0.4,
};

const RESERVA_MINIMA = 5 * 1024 * 1024 * 1024; // 5 GiB
const PORCENTAJE_RESERVA = 0.1; // 10%

function calcularReserva(cuota: number): number {
  const reservaPorcentaje = Math.floor(cuota * PORCENTAJE_RESERVA);
  return Math.max(RESERVA_MINIMA, reservaPorcentaje);
}

export function cuotaEfectiva(input: AlmacenCuotaInput): number {
  const { cuota, libre, ambito } = input;
  if (cuota <= 0) return 0;

  const reserva = calcularReserva(cuota);
  const disponible = libre - reserva;
  if (disponible <= 0) return 0;

  const base = Math.min(disponible, cuota);
  const factor = FACTORES_AMBITO[ambito] ?? 1.0;
  return Math.floor(base * factor);
}

export function puedeAceptar(input: AlmacenCuotaInput, tamano: number): boolean {
  if (tamano <= 0) return false;
  const efectiva = cuotaEfectiva(input);
  return tamano <= efectiva;
}

export function motivoRechazo(input: AlmacenCuotaInput, tamano: number): string | null {
  if (tamano <= 0) return "tamano-invalido";
  if (input.cuota <= 0) return "sin-cuota";

  const reserva = calcularReserva(input.cuota);
  const disponible = input.libre - reserva;
  if (disponible <= 0) return "reserva-insuficiente";

  const efectiva = cuotaEfectiva(input);
  if (tamano > efectiva) return "cuota-superada";

  return null;
}