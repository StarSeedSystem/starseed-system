/**
 * Regla de Maggasukha (24-12-2026): una bebida promedio, pasada de Granos a Semillas, da alrededor de 1 hora de servidor.
 * Aquí viven el servidor de referencia de esa hora y la cuenta de quien viene cada día
 * (contrato: architecture/economia-granos-semillas-1224.md). Módulo puro.
 */
import { barraMedia, cuentaBebida, parteServicio, type ReglasServicio, type VentaMezcla } from "./motor";
import type { Base } from "./realista";

/** Unidades de cada servicio (por id) que gasta algo, o su precio en Semillas. */
export type PorServicio = Record<string, number>;

/** Lo que gasta una hora del servidor de referencia: 2 procesadores compartidos y 4 GB de memoria. */
export const SERVIDOR_HORA: PorServicio = { vcpuHora: 2, ramGbHora: 4 };
/** Una hora de un servidor dedicado de 2 procesadores y 8 GB. */
export const SERVIDOR_DEDICADO: PorServicio = { vcpuDedicadaHora: 2, ramDedicadaGbHora: 8 };

/** Tarifas propuestas, en Semillas: las calculadas con `REGLAS_SERVICIO`, redondeadas hacia arriba. Aprobadas el 24-12-2026 solo como promedios para pruebas. */
export const TARIFAS: PorServicio = {
  almacenGbMes: 1.6, discoGbMes: 15, vcpuHora: 1.35, ramGbHora: 0.68, vcpuDedicadaHora: 13, ramDedicadaGbHora: 3.3,
  gpu24Hora: 218, gpu80Hora: 706, salidaGb: 0.27,
};
export const TOPE_SEMILLAS_MES = 500;

export interface ClienteHabitual {
  /** Semillas por bebida media, las del mes y las que caben en el tope. */
  porBebida: number; ganadas: number; canjeables: number;
  /** Granos, en Semillas, que ese mes se quedan en la billetera por el tope. */
  enBilletera: number;
  /** En USD: dinero apartado para lo canjeable, valor de las Semillas y lo que cuesta servirlas. */
  apartado: number; valor: number; costeServidores: number; ampliacion: number;
  /** Lo apartado menos el valor: si es negativo, la tarifa no llega entera a mantenimiento y ampliación. */
  sobra: number;
}

/** Quien toma `bebidas` al mes con la mezcla media y lo cambia todo a servicios: el caso más caro para StarSeed. */
export function clienteHabitual(bebidas: number, ventas: VentaMezcla[], base: Base, servicios: ReglasServicio, tope = TOPE_SEMILLAS_MES): ClienteHabitual {
  if (!(bebidas > 0)) throw new RangeError("Las bebidas al mes deben ser más de 0");
  const media = barraMedia(ventas);
  let semillas = 0, apartado = 0;
  for (const v of ventas) {
    const c = cuentaBebida({ ...base, receta: v.receta, barraMedia: media });
    semillas += v.parte * c.semillas;
    apartado += (v.parte * c.apartadoGranos) / base.cambios[base.local.divisa];
  }
  const ganadas = bebidas * semillas, canjeables = Math.min(tope, ganadas);
  const dinero = semillas > 0 ? (canjeables / semillas) * apartado : 0, valor = canjeables * base.vSemilla;
  return {
    porBebida: semillas, ganadas, canjeables, enBilletera: ganadas - canjeables,
    apartado: dinero, valor, costeServidores: valor * parteServicio(servicios), ampliacion: valor * servicios.crecimiento, sobra: dinero - valor,
  };
}

/** Semillas que cuesta un uso con esas tarifas. */
export function precioUso(uso: PorServicio, tarifas: PorServicio): number {
  const precio = Object.entries(uso).reduce((s, [id, n]) => {
    if (!(tarifas[id] > 0)) throw new RangeError(`Falta la tarifa ${id}`);
    return s + n * tarifas[id];
  }, 0);
  if (!(precio > 0)) throw new RangeError("El uso no puede estar vacío");
  return precio;
}
/** Veces que se puede pagar ese uso con esas Semillas: horas, GB al mes… */
export const alcanza = (semillas: number, uso: PorServicio, tarifas: PorServicio): number => semillas / precioUso(uso, tarifas);
