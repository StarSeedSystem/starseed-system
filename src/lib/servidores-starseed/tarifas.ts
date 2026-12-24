/**
 * Tarifa de EJEMPLO y cálculo del coste (contrato §3) para el simulador: promedios para las pruebas (Maggasukha, 24-12) con
 * la regla «una bebida del Café ≈ 1 hora de 2 procesadores compartidos y 4 GB» (architecture/economia-granos-semillas-1224.md).
 * La tarifa real saldrá del coste de los servidores que se consigan. El valor de partida es 100 Semillas = 1 USD y puede cambiar: el de hoy, como todos los precios reales, sale de la base (`semillas_mi_cartera`).
 */
export const SEMILLAS_POR_USD = 100;
export const HORAS_MES = 730;

export interface Tarifa {
  /** Desde cuándo rige. Una tarifa nueva se añade; las antiguas no se editan. */
  desde: string;
  ejemplo: boolean;
  almacenGbMes: number;
  discoGbMes: number;
  vcpuHora: number;
  ramGbHora: number;
  /** Procesador y memoria reservados solo para ti. */
  vcpuDedicadaHora: number;
  ramDedicadaGbHora: number;
  gpuHora: Record<Gpu, number>;
  salidaGb: number;
}
export type Gpu = "ninguna" | "24" | "80";

export const TARIFA_EJEMPLO: Tarifa = {
  desde: "2026-12-24",
  ejemplo: true,
  almacenGbMes: 1.6,
  discoGbMes: 15,
  vcpuHora: 1.35,
  ramGbHora: 0.68,
  vcpuDedicadaHora: 13,
  ramDedicadaGbHora: 3.3,
  gpuHora: { ninguna: 0, "24": 218, "80": 706 },
  salidaGb: 0.27,
};

export type Ambito = "privado" | "grupo" | "publico";
export type Zona = "cercana" | "america" | "europa" | "asia";
export type Encendido = "suspender" | "siempre";
export type Reparto = "compartido" | "dedicado";

export interface Configuracion {
  ambito: Ambito;
  zona: Zona;
  almacenGb: number;
  /** Copias totales del almacén (1 a 3): cada una ocupa sitio. */
  copias: number;
  vcpu: number;
  ramGb: number;
  reparto: Reparto;
  discoGb: number;
  encendido: Encendido;
  /** Horas al mes de la neurona virtual cuando se suspende sola. */
  horasMes: number;
  gpu: Gpu;
  gpuHorasMes: number;
  /** GB que salen al mes por encima de lo incluido. */
  salidaGb: number;
}

export interface Concepto { id: "almacen" | "neurona" | "disco" | "gpu" | "salida"; nombre: string; detalle: string; semillas: number }
export interface Estimacion { conceptos: Concepto[]; mes: number; usd: number }

/** Dos decimales, como los guarda la cartera. */
export const redondear = (n: number): number => Math.round((n + Number.EPSILON) * 100) / 100;
const usable = (n: number, max: number): number => (Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0);

const numero = new Intl.NumberFormat("es-MX", { maximumFractionDigits: 2 });
const dolares = new Intl.NumberFormat("es-MX", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const enSemillas = (n: number): string => `${numero.format(n)} Semillas`;
const fino = new Intl.NumberFormat("es-MX", { maximumSignificantDigits: 2 });
/** Para costes pequeños: 0.0023 no se enseña como 0. */
export const enSemillasFino = (n: number): string => (n >= 1 ? enSemillas(n) : `${fino.format(n)} Semillas`);
export const enUsd = (semillas: number): string => `${dolares.format(semillas / SEMILLAS_POR_USD)} USD`;
export const enTamano = (gb: number): string => (gb >= 1000 ? `${numero.format(gb / 1000)} TB` : `${numero.format(gb)} GB`);

const maquinaHora = (vcpu: number, ramGb: number, reparto: Reparto, t: Tarifa): number =>
  reparto === "dedicado" ? vcpu * t.vcpuDedicadaHora + ramGb * t.ramDedicadaGbHora : vcpu * t.vcpuHora + ramGb * t.ramGbHora;

export function estimarMes(c: Configuracion, t: Tarifa = TARIFA_EJEMPLO): Estimacion {
  const horas = c.encendido === "siempre" ? HORAS_MES : usable(c.horasMes, HORAS_MES);
  const copias = Math.max(1, Math.round(usable(c.copias, 3)));
  const almacen = usable(c.almacenGb, 100_000);
  const vcpu = usable(c.vcpu, 128), ram = usable(c.ramGb, 1024), disco = usable(c.discoGb, 10_000);
  const gpuHoras = c.gpu === "ninguna" ? 0 : usable(c.gpuHorasMes, HORAS_MES);
  const salida = usable(c.salidaGb, 100_000);
  const conceptos: Concepto[] = [
    { id: "almacen", nombre: "Almacén", detalle: `${enTamano(almacen)}${copias > 1 ? ` × ${copias} copias` : ""}`, semillas: redondear(almacen * copias * t.almacenGbMes) },
    { id: "neurona", nombre: "Neurona virtual", detalle: `${vcpu} procesadores ${c.reparto === "dedicado" ? "dedicados" : "compartidos"}, ${ram} GB de memoria, ${horas} h al mes`, semillas: redondear(maquinaHora(vcpu, ram, c.reparto, t) * horas) },
    { id: "disco", nombre: "Disco rápido", detalle: enTamano(disco), semillas: redondear(disco * t.discoGbMes) },
    { id: "gpu", nombre: "GPU", detalle: `${c.gpu} GB, ${gpuHoras} h al mes`, semillas: redondear(gpuHoras * t.gpuHora[c.gpu]) },
    { id: "salida", nombre: "Datos que salen", detalle: enTamano(salida), semillas: redondear(salida * t.salidaGb) },
  ];
  const conCoste = conceptos.filter((x) => x.semillas > 0);
  const mes = redondear(conCoste.reduce((s, x) => s + x.semillas, 0));
  return { conceptos: conCoste, mes, usd: mes / SEMILLAS_POR_USD };
}

/** Coste por hora de una sesión en marcha (ficha previa a «En servidores StarSeed»). */
export function estimarHora(m: { vcpu: number; ramGb: number; gpu: Gpu }, t: Tarifa = TARIFA_EJEMPLO): number {
  return redondear(maquinaHora(m.vcpu, m.ramGb, "compartido", t) + t.gpuHora[m.gpu]);
}

export interface Plantilla { id: string; nombre: string; para: string; incluye: string; config: Configuracion }

const base: Configuracion = {
  ambito: "privado", zona: "cercana", almacenGb: 100, copias: 1, vcpu: 0, ramGb: 0, reparto: "compartido", discoGb: 0,
  encendido: "suspender", horasMes: 0, gpu: "ninguna", gpuHorasMes: 0, salidaGb: 0,
};

/** Puntos de partida para no empezar de cero; todo se puede cambiar. */
export const PLANTILLAS: readonly Plantilla[] = [
  { id: "brote", nombre: "Brote", para: "Una persona", incluye: "Almacén para un cerebro privado y su copia de seguridad", config: { ...base, copias: 2 } },
  { id: "raiz", nombre: "Raíz", para: "Trabajo diario", incluye: "Lo anterior y una neurona virtual que se suspende sola", config: { ...base, copias: 2, vcpu: 2, ramGb: 4, horasMes: 120 } },
  { id: "bosque", nombre: "Bosque", para: "Grupos y páginas", incluye: "Almacén común, neurona compartida y horas de GPU", config: { ...base, ambito: "grupo", almacenGb: 500, vcpu: 2, ramGb: 4, horasMes: 240, gpu: "24", gpuHorasMes: 10 } },
  { id: "galaxia", nombre: "Galaxia", para: "Comunidades y proyectos grandes", incluye: "Varios terabytes con tres copias, neurona siempre encendida y GPU", config: { ...base, ambito: "grupo", almacenGb: 4000, copias: 3, vcpu: 8, ramGb: 32, discoGb: 100, encendido: "siempre", horasMes: HORAS_MES, gpu: "24", gpuHorasMes: 100 } },
];
