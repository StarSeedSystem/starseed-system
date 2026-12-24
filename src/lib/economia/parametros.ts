/**
 * Valores de partida del 24-12-2026. Los «supuesto» se sustituyen por las compras y facturas reales.
 * Fuentes con enlace: architecture/economia-granos-semillas-1224.md.
 */
import type { Cambios, Canasta, CosteServicio, Ingrediente, Local, NodoPropio, Receta, ReglasGrano, ReglasServicio, VentaMezcla } from "./motor";
import type { Factores } from "./realista";

export const FECHA_VALORES = "2026-12-23";
export const CAMBIOS: Cambios = { USD: 1, MXN: 20.045, EUR: 0.9365 };
export const CANASTA: Canasta = { inicio: CAMBIOS, pesos: { USD: 0.4, EUR: 0.3, MXN: 0.3 }, usdInicial: 0.01 };
export const REGLAS_GRANO: ReglasGrano = { respaldo: 0.06, colchon: 0.15, ventajaSemilla: 0.1, diferencial: 0.01 };
export const REGLAS_SERVICIO: ReglasServicio = { mantenimiento: 0.1, reserva: 0.05, desarrollo: 0.1, crecimiento: 0.3, comision: 0.0406 };

const mx = (id: string, nombre: string, precioKg: number, origen: Ingrediente["origen"], merma = 0.05): Ingrediente =>
  ({ id, nombre, precioKg, divisa: "MXN", merma, daGranos: true, origen });

/** Precios de compra en México, por kilo o litro. Los de las bebidas base ya fermentadas son supuestos: al por mayor o hechas en casa cambian mucho. */
export const INGREDIENTES: Ingrediente[] = [
  mx("cafe", "Café de especialidad", 450, "dato"),
  mx("cacao", "Cacao en polvo", 382, "dato"),
  mx("matcha", "Matcha", 1_448, "dato"),
  mx("leche", "Leche entera", 28.96, "dato"),
  mx("avena", "Bebida de avena barista", 72, "dato"),
  mx("almendra", "Bebida de almendra", 56.2, "dato"),
  mx("coco", "Bebida de coco", 49.7, "dato"),
  mx("azucar", "Azúcar", 26, "dato"),
  mx("maca", "Maca", 476, "dato"),
  mx("melena", "Melena de león (extracto)", 1_043, "dato"),
  mx("reishi", "Reishi (extracto)", 829, "dato"),
  mx("ashwagandha", "Ashwagandha (extracto)", 1_043, "dato"),
  mx("rhodiola", "Rhodiola (extracto)", 6_786, "dato"),
  mx("tirosina", "L-tirosina", 400, "dato"),
  mx("magnesio", "Bisglicinato de magnesio", 251, "dato"),
  mx("proteina", "Proteína de guisante", 180, "dato"),
  mx("colageno", "Colágeno hidrolizado", 374, "dato"),
  mx("espirulina", "Espirulina", 231, "dato"),
  mx("curcuma", "Cúrcuma", 232, "dato"),
  mx("jengibre", "Jengibre en polvo", 302, "dato"),
  mx("canela", "Canela", 655, "dato"),
  mx("cordyceps", "Cordyceps en polvo", 720, "dato"),
  mx("manzanilla", "Manzanilla", 297, "dato"),
  mx("rooibos", "Rooibos", 600, "supuesto"),
  mx("sencha", "Té sencha", 600, "supuesto"),
  mx("pasiflora", "Pasiflora (extracto)", 1_000, "supuesto"),
  mx("melisa", "Melisa (extracto)", 1_000, "supuesto"),
  mx("terpenos", "Terpenos aromáticos", 20_000, "supuesto"),
  mx("vainilla", "Extracto de vainilla", 1_500, "supuesto"),
  mx("kombucha", "Kombucha", 80, "supuesto"),
  mx("kefir-agua", "Kéfir de agua", 80, "supuesto"),
  mx("granada", "Jugo de granada", 100, "supuesto"),
  mx("ginger-beer", "Ginger beer artesanal", 84.5, "supuesto"),
  mx("tepache", "Tepache", 80, "supuesto"),
  mx("sidra", "Sidra dulce", 80, "supuesto"),
  mx("kvass", "Kvass de remolacha", 80, "supuesto"),
];

const vaso = (precio: number): Receta["envase"] => ({ precio, divisa: "MXN" });

/**
 * Las 17 bebidas del programa de StarSeed Café (`app/cafe/cafe-data.js`, 06-07-2026), tamaño mediano de 350 ml.
 * Del programa: ingredientes, café, cacao, proteína, funcionales y la parte de leche o bebida vegetal (de 200 ml).
 * Supuestos: 3 g de hierba por infusión, unos 300 g de bebida base ya fermentada o de jugo, el vaso y el tiempo de barra.
 */
export const RECETAS: Receta[] = [
  { id: "despertar", nombre: "Despertar Limpio", gramos: { cafe: 18, avena: 50, maca: 3 }, envase: vaso(4.5), barra: 1 },
  { id: "enfoque", nombre: "Enfoque Profundo", gramos: { cafe: 18, almendra: 30, tirosina: 0.6, melena: 2 }, envase: vaso(4.5), barra: 1.1 },
  { id: "flujo", nombre: "Flujo Zen", gramos: { sencha: 3, almendra: 40, matcha: 2, melena: 2 }, envase: vaso(4.5), barra: 1.1 },
  { id: "calma", nombre: "Calma Profunda", gramos: { manzanilla: 3, coco: 70, pasiflora: 0.3, melisa: 0.3 }, envase: vaso(4.5), barra: 1.1 },
  { id: "sueno", nombre: "Sueño Reparador", gramos: { manzanilla: 3, avena: 60, melisa: 0.3, magnesio: 0.2, ashwagandha: 0.6 }, envase: vaso(4.5), barra: 1.1 },
  { id: "antiestres", nombre: "Antiestrés Adaptógeno", gramos: { rooibos: 3, avena: 50, rhodiola: 0.3, ashwagandha: 0.6 }, envase: vaso(4.5), barra: 1.1 },
  { id: "escudo", nombre: "Escudo Inmune", gramos: { cacao: 14, coco: 80, reishi: 1, curcuma: 1 }, envase: vaso(4.5), barra: 1.1 },
  { id: "vitalidad", nombre: "Vitalidad Probiótica", gramos: { kombucha: 300, cordyceps: 1 }, envase: vaso(4.5), barra: 0.8 },
  { id: "recuperacion", nombre: "Recuperación Post-Entreno", gramos: { proteina: 35, avena: 50, maca: 3, colageno: 10 }, envase: vaso(4.5), barra: 1.1 },
  { id: "digestion", nombre: "Digestión Ligera", gramos: { "kefir-agua": 300, jengibre: 0.5 }, envase: vaso(4.5), barra: 0.8 },
  { id: "frescor", nombre: "Frescor Cítrico", gramos: { granada: 300, espirulina: 1 }, envase: vaso(4.5), barra: 0.8 },
  { id: "lienzo", nombre: "Lienzo Sensorial", gramos: { cafe: 18, almendra: 20, terpenos: 0.08, vainilla: 0.12 }, envase: vaso(4.5), barra: 0.8 },
  { id: "ginger-glow", nombre: "Ginger Glow", gramos: { "ginger-beer": 300, jengibre: 0.5, curcuma: 1 }, envase: vaso(4.5), barra: 0.8 },
  { id: "cacao-casa", nombre: "Cacao de la Casa", gramos: { cacao: 14, avena: 70, maca: 3, canela: 0.5 }, envase: vaso(4.5), barra: 1.1 },
  { id: "tepache-solar", nombre: "Tepache Solar", gramos: { tepache: 300, jengibre: 0.5 }, envase: vaso(4.5), barra: 0.8 },
  { id: "sidra-otono", nombre: "Sidra de Otoño", gramos: { sidra: 280, avena: 40, canela: 0.5 }, envase: vaso(4.5), barra: 1 },
  { id: "kvass-invierno", nombre: "Kvass de Invierno", gramos: { kvass: 300, reishi: 1 }, envase: vaso(4.5), barra: 0.8 },
];

export const LOCAL_MX: Local = { id: "mx", nombre: "Cafetería en México", divisa: "MXN", fijosMes: 90_000, bebidasMes: 3000, iva: 0.16, comision: 0.0406, crecimiento: 0.12 };

/**
 * Precio del menú en euros, con IVA, y qué parte de lo vendido es cada bebida. Las partes son un supuesto:
 * las 14 fijas se venden por igual y las 3 de temporada suman lo de una, porque cada una está un trimestre.
 */
export const CARTA_ES: { id: string; precio: number; parte: number }[] = [
  { id: "despertar", precio: 5.5, parte: 1 / 15 },
  { id: "enfoque", precio: 6.54, parte: 1 / 15 },
  { id: "flujo", precio: 6.1, parte: 1 / 15 },
  { id: "calma", precio: 5.5, parte: 1 / 15 },
  { id: "sueno", precio: 6.7, parte: 1 / 15 },
  { id: "antiestres", precio: 6.6, parte: 1 / 15 },
  { id: "escudo", precio: 6.5, parte: 1 / 15 },
  { id: "vitalidad", precio: 5.7, parte: 1 / 15 },
  { id: "recuperacion", precio: 7.1, parte: 1 / 15 },
  { id: "digestion", precio: 4.4, parte: 1 / 15 },
  { id: "frescor", precio: 4.9, parte: 1 / 15 },
  { id: "lienzo", precio: 6.1, parte: 1 / 15 },
  { id: "ginger-glow", precio: 5, parte: 1 / 15 },
  { id: "cacao-casa", precio: 6.1, parte: 1 / 15 },
  { id: "tepache-solar", precio: 4.6, parte: 1 / 45 },
  { id: "sidra-otono", precio: 5, parte: 1 / 45 },
  { id: "kvass-invierno", precio: 5.3, parte: 1 / 45 },
];
/** La misma carta pasada a pesos al cambio del día. Los locales del programa son de España: en México es un supuesto. */
export const CARTA_MX = CARTA_ES.map((c) => ({ ...c, precio: Math.round((c.precio * CAMBIOS.MXN) / CAMBIOS.EUR) }));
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
  eur("vcpuHora", "Procesador compartido", "hora", mitad(8.49, 4), 0.3),
  eur("ramGbHora", "Memoria compartida", "GB por hora", mitad(8.49, 8), 0.3),
  eur("vcpuDedicadaHora", "Procesador dedicado", "hora", mitad(42.99, 2), 0.3),
  eur("ramDedicadaGbHora", "Memoria dedicada", "GB por hora", mitad(42.99, 8), 0.3),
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
