/**
 * Niveles para elegir cuánto devuelve una bebida y qué tarifa llevan los servidores, y la cuenta de quien viene cada día.
 * Propuestas SIN aprobar (contrato: architecture/economia-granos-semillas-1224.md). Módulo puro.
 */
import { barraMedia, cuentaBebida, parteServicio, type CosteServicio, type ReglasGrano, type ReglasServicio, type VentaMezcla } from "./motor";
import type { Base } from "./realista";

export type Tarifas = Record<string, number>;
export interface Nivel {
  id: "generoso" | "equilibrado" | "prudente";
  nombre: string;
  grano: ReglasGrano;
  servicio: ReglasServicio;
  /** Parte de los servidores contratados enteros que alguien usa; el almacén, los datos y la GPU por horas no la llevan. */
  ocupacion: number;
  /** Semillas por unidad, redondeadas hacia arriba desde el coste. */
  tarifas: Tarifas;
}

export const TOPE_SEMILLAS_MES = 500;
const servicio = (mantenimiento: number, crecimiento: number): ReglasServicio =>
  ({ mantenimiento, reserva: 0.05, desarrollo: 0.1, crecimiento, comision: 0.0406 });

export const NIVELES: Nivel[] = [
  {
    id: "generoso", nombre: "Generoso (primera propuesta)", ocupacion: 0.5, servicio: servicio(0.08, 0.07),
    grano: { respaldo: 0.25, colchon: 0.15, ventajaSemilla: 0.2, diferencial: 0.01 },
    tarifas: { almacenGbMes: 1, discoGbMes: 9.5, vcpuHora: 0.5, ramGbHora: 0.3, vcpuDedicadaHora: 5, ramDedicadaGbHora: 1.3, gpu24Hora: 136, gpu80Hora: 440, salidaGb: 0.2 },
  },
  {
    id: "equilibrado", nombre: "Equilibrado", ocupacion: 0.3, servicio: servicio(0.1, 0.2),
    grano: { respaldo: 0.125, colchon: 0.15, ventajaSemilla: 0.1, diferencial: 0.01 },
    tarifas: { almacenGbMes: 1.3, discoGbMes: 12, vcpuHora: 1.5, ramGbHora: 1, vcpuDedicadaHora: 10.5, ramDedicadaGbHora: 2.7, gpu24Hora: 175, gpu80Hora: 570, salidaGb: 0.5 },
  },
  {
    id: "prudente", nombre: "Prudente", ocupacion: 0.3, servicio: servicio(0.1, 0.3),
    grano: { respaldo: 0.075, colchon: 0.15, ventajaSemilla: 0, diferencial: 0.01 },
    tarifas: { almacenGbMes: 1.6, discoGbMes: 15, vcpuHora: 2, ramGbHora: 1.3, vcpuDedicadaHora: 13, ramDedicadaGbHora: 3.3, gpu24Hora: 220, gpu80Hora: 710, salidaGb: 0.6 },
  },
];

/** Aplica la ocupación solo a lo que se contrata entero. */
export const conOcupacion = (s: CosteServicio, ocupacion: number): CosteServicio => (s.ocupacion < 1 ? { ...s, ocupacion } : s);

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

/** Unidades que se compran con esas Semillas; `uso` es lo que gasta cada unidad (por ejemplo, 1 procesador y 2 GB por hora). */
export function alcanza(semillas: number, uso: Tarifas, tarifas: Tarifas): number {
  const precio = Object.entries(uso).reduce((s, [id, n]) => {
    if (!(tarifas[id] > 0)) throw new RangeError(`Falta la tarifa ${id}`);
    return s + n * tarifas[id];
  }, 0);
  if (!(precio > 0)) throw new RangeError("El uso no puede estar vacío");
  return semillas / precio;
}
export const SERVIDOR_PEQUENO: Tarifas = { vcpuHora: 1, ramGbHora: 2 };
export const SERVIDOR_DEDICADO: Tarifas = { vcpuDedicadaHora: 2, ramDedicadaGbHora: 8 };
