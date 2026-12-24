/**
 * Valores de partida del 24-12-2026. Los «supuesto» se sustituyen por las compras y facturas reales.
 * Fuentes con enlace: architecture/economia-granos-semillas-1224.md.
 */
import type { Cambios, Canasta, CosteServicio, Ingrediente, Local, NodoPropio, Receta, ReglasGrano, ReglasServicio, VentaMezcla } from "./motor";
import type { Factores } from "./realista";

export const FECHA_VALORES = "2026-12-23";
export const CAMBIOS: Cambios = { USD: 1, MXN: 20.045, EUR: 0.9365 };
export const CANASTA: Canasta = { inicio: CAMBIOS, pesos: { USD: 0.4, EUR: 0.3, MXN: 0.3 }, usdInicial: 0.01 };
export const REGLAS_GRANO: ReglasGrano = { respaldo: 0.25, colchon: 0.15, ventajaSemilla: 0.2, diferencial: 0.01 };
export const REGLAS_SERVICIO: ReglasServicio = { mantenimiento: 0.08, reserva: 0.05, desarrollo: 0.1, crecimiento: 0.07, comision: 0.0406 };

const mx = (id: string, nombre: string, precioKg: number, origen: Ingrediente["origen"], merma = 0.05): Ingrediente =>
  ({ id, nombre, precioKg, divisa: "MXN", merma, daGranos: true, origen });

export const INGREDIENTES: Ingrediente[] = [
  mx("cafe", "Café de especialidad", 450, "dato"),
  mx("cacao", "Cacao en polvo", 382, "dato"),
  mx("matcha", "Matcha", 1448, "dato"),
  mx("leche", "Leche entera", 28.96, "dato"),
  mx("avena", "Bebida de avena barista", 72, "dato"),
  mx("azucar", "Azúcar", 26, "dato"),
  mx("maca", "Maca", 476, "dato"),
  mx("melena", "Melena de león (extracto)", 1043, "dato"),
  mx("reishi", "Reishi (extracto)", 829, "dato"),
  mx("ashwagandha", "Ashwagandha (extracto)", 1043, "dato"),
];

const vaso = (precio: number): Receta["envase"] => ({ precio, divisa: "MXN" });

/** Recetas corrientes de cafetería, en gramos. Faltan las recetas reales del Café. */
export const RECETAS: Receta[] = [
  { id: "espresso", nombre: "Espresso doble", gramos: { cafe: 18 }, envase: vaso(2.5), barra: 0.6 },
  { id: "americano", nombre: "Americano", gramos: { cafe: 18 }, envase: vaso(4.5), barra: 0.6 },
  { id: "latte", nombre: "Latte", gramos: { cafe: 18, leche: 240 }, envase: vaso(4.5), barra: 1 },
  { id: "latte-avena", nombre: "Latte de avena", gramos: { cafe: 18, avena: 240 }, envase: vaso(4.5), barra: 1 },
  { id: "cacao", nombre: "Cacao caliente", gramos: { cacao: 25, leche: 240, azucar: 8 }, envase: vaso(4.5), barra: 1.1 },
  { id: "matcha", nombre: "Matcha latte", gramos: { matcha: 3, leche: 240 }, envase: vaso(4.5), barra: 1.1 },
  { id: "elixir", nombre: "Elixir de cacao y melena", gramos: { cacao: 20, avena: 220, melena: 1, maca: 3 }, envase: vaso(4.5), barra: 1.3 },
];

export const LOCAL_MX: Local = { id: "mx", nombre: "Cafetería en México", divisa: "MXN", fijosMes: 90_000, bebidasMes: 3000, iva: 0.16, comision: 0.0406, crecimiento: 0.12 };

/** Precio de carta con IVA (tramo de especialidad en México) y qué parte de lo vendido es cada bebida: supuestos. */
export const CARTA_MX: { id: string; precio: number; parte: number }[] = [
  { id: "espresso", precio: 50, parte: 0.15 },
  { id: "americano", precio: 60, parte: 0.25 },
  { id: "latte", precio: 80, parte: 0.25 },
  { id: "latte-avena", precio: 95, parte: 0.1 },
  { id: "cacao", precio: 85, parte: 0.1 },
  { id: "matcha", precio: 95, parte: 0.1 },
  { id: "elixir", precio: 110, parte: 0.05 },
];
export const ventasDe = (carta = CARTA_MX, recetas = RECETAS): VentaMezcla[] => carta.map((c) => {
  const receta = recetas.find((r) => r.id === c.id);
  if (!receta) throw new RangeError(`Falta la receta ${c.id}`);
  return { receta, precio: c.precio, parte: c.parte };
});

/** España: gastos en el centro de lo publicado; comisión de terminal supuesta. */
export const LOCAL_ES: Local = { id: "es", nombre: "Cafetería en España", divisa: "EUR", fijosMes: 6225, bebidasMes: 3000, iva: 0.1, comision: 0.015, crecimiento: 0.12 };

const eur = (id: string, nombre: string, unidad: string, coste: number, ocupacion: number): CosteServicio =>
  ({ id, nombre, unidad, coste, divisa: "EUR", ocupacion, origen: "dato" });
const usd = (id: string, nombre: string, unidad: string, coste: number): CosteServicio =>
  ({ id, nombre, unidad, coste, divisa: "USD", ocupacion: 1, origen: "dato" });

/** Un servidor se reparte mitad a procesadores y mitad a memoria; con dirección IPv4 (0,50 € al mes). */
const mitad = (mes: number, unidades: number) => (mes + 0.5) / 2 / 730 / unidades;
export const SERVICIOS: CosteServicio[] = [
  eur("almacenGbMes", "Almacén", "GB al mes", 0.006, 1),
  eur("discoGbMes", "Disco rápido", "GB al mes", 0.057, 1),
  eur("vcpuHora", "Procesador compartido", "hora", mitad(8.49, 4), 0.5),
  eur("ramGbHora", "Memoria compartida", "GB por hora", mitad(8.49, 8), 0.5),
  eur("vcpuDedicadaHora", "Procesador dedicado", "hora", mitad(42.99, 2), 0.5),
  eur("ramDedicadaGbHora", "Memoria dedicada", "GB por hora", mitad(42.99, 8), 0.5),
  usd("gpu24Hora", "GPU de 24 GB", "hora", 0.89),
  usd("gpu80Hora", "GPU de 80 GB", "hora", 2.89),
  eur("salidaGb", "Datos que salen", "GB", 0.001, 1),
];

/** Equipo de ejemplo con una GPU de 24 GB: precio, vida y consumo son supuestos; la luz es de México. */
export const NODO_GPU: NodoPropio = { compra: 4000, divisa: "USD", vidaMeses: 36, vatios: 550, eficiencia: 1.2, kwh: 3.972, divisaKwh: "MXN", internetMes: 40, mantenimientoMes: 40, ocupacion: 0.5 };

/**
 * Factores de un local en México. Con fuente: carga social (35 % en CDMX con salario mínimo), ISR (30 %), arranque
 * (6 a 12 meses) y el rango de la inversión. El resto son supuestos hasta tener los del Café.
 */
export const FACTORES_MX: Factores = {
  puestos: [{ nombre: "Barra", personas: 2, sueldoMes: 11_500 }, { nombre: "Encargado", personas: 1, sueldoMes: 15_000 }],
  cargaSocial: 0.35, renta: 20_000, luzAguaGas: 7000, programasYContador: 4000, limpiezaSegurosMantenimiento: 5000,
  inversion: 600_000, vidaMeses: 84, noCobradas: 0.03, descuentos: 0.03, domicilio: 0.1, comisionDomicilio: 0.3, isr: 0.3,
  temporada: [0.95, 0.95, 1, 1, 1, 0.95, 0.95, 0.95, 1, 1.05, 1.1, 1.1], ventaInicial: 0.5, mesesArranque: 9,
};
