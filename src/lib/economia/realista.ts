/**
 * Cuenta realista de un local: suma a `cuentaMes` lo que una cafetería de verdad paga o pierde
 * (cargas sociales, desgaste, cortesías, descuentos, domicilio, temporadas, arranque e ISR).
 * Módulo puro. Todo en la divisa del local.
 */
import { barraMedia, cuentaBebida, type EntradaBebida, type Receta, type VentaMezcla } from "./motor";

export interface Puesto { nombre: string; personas: number; sueldoMes: number }
export interface Factores {
  puestos: Puesto[];
  /** Cuotas patronales, vivienda, impuesto sobre nómina, aguinaldo y prima vacacional, sobre el sueldo. */
  cargaSocial: number;
  renta: number; luzAguaGas: number; programasYContador: number; limpiezaSegurosMantenimiento: number;
  /** Máquinas, muebles y obra, repartidos en los meses que duran. */
  inversion: number; vidaMeses: number;
  /** Parte de lo preparado que no se cobra: errores, cortesías y bebidas del equipo. */
  noCobradas: number;
  /** Rebaja media sobre el precio de carta. */
  descuentos: number;
  /** Parte que se vende por aplicaciones y lo que cobran sobre el precio con IVA. */
  domicilio: number; comisionDomicilio: number;
  isr: number;
  /** Ventas de cada mes frente a la media; deben promediar 1. */
  temporada: number[];
  /** Un local nuevo empieza en `ventaInicial` de lo normal y llega al 100 % en `mesesArranque`. */
  ventaInicial: number; mesesArranque: number;
}
export type Base = Omit<EntradaBebida, "receta" | "barraMedia">;

const parte = (n: number, nombre: string): number => {
  if (!(n >= 0 && n < 1)) throw new RangeError(`${nombre} va de 0 a menos de 1`);
  return n;
};

export function gastosFijos(f: Factores): { sueldos: number; cargas: number; desgaste: number; otros: number; total: number } {
  if (!(f.vidaMeses > 0)) throw new RangeError("La vida del equipo debe ser mayor que 0");
  const sueldos = f.puestos.reduce((s, p) => s + p.personas * p.sueldoMes, 0);
  const cargas = sueldos * f.cargaSocial;
  const desgaste = f.inversion / f.vidaMeses;
  const otros = f.renta + f.luzAguaGas + f.programasYContador + f.limpiezaSegurosMantenimiento;
  return { sueldos, cargas, desgaste, otros, total: sueldos + cargas + desgaste + otros };
}

/** Solo los gastos fijos, sin ningún factor extra: para locales de los que no hay más datos. */
export const factoresSimples = (fijosMes: number): Factores => ({
  puestos: [], cargaSocial: 0, renta: fijosMes, luzAguaGas: 0, programasYContador: 0, limpiezaSegurosMantenimiento: 0,
  inversion: 0, vidaMeses: 1, noCobradas: 0, descuentos: 0, domicilio: 0, comisionDomicilio: 0, isr: 0,
  temporada: Array(12).fill(1), ventaInicial: 1, mesesArranque: 0,
});

export interface BebidaRealista {
  /** Partes del precio de carta: suman `precio` con `isr` y `queda` (o la pérdida en negativo). */
  ingredientes: number; envase: number; noCobradas: number; fijos: number; apartadoGranos: number;
  descuento: number; iva: number; comision: number; isr: number; queda: number;
  /** Precios de carta con IVA. */
  precioSinPerdida: number; precioJusto: number;
}

/** Una bebida cobrada, con su parte de todo lo que paga el local. */
export function bebidaRealista(receta: Receta, precio: number, media: number, base: Base, f: Factores): BebidaRealista {
  const local = { ...base.local, fijosMes: gastosFijos(f).total };
  const c = cuentaBebida({ ...base, local, receta, barraMedia: media });
  const comisionMedia = (1 - parte(f.domicilio, "domicilio")) * local.comision + f.domicilio * parte(f.comisionDomicilio, "comisión a domicilio");
  const d = 1 - parte(f.descuentos, "descuentos"), t = parte(f.isr, "ISR"), cobrado = precio * d;
  // Lo que no se cobra gasta ingrediente y vaso, pero no da Granos.
  const noCobradas = (c.ingredientes + c.envase) * (1 / (1 - parte(f.noCobradas, "no cobradas")) - 1);
  const coste = c.ingredientes + c.envase + noCobradas + c.apartadoGranos + c.fijos;
  const iva = cobrado - cobrado / (1 + local.iva), comision = cobrado * comisionMedia;
  const antes = cobrado - iva - comision - coste, isr = Math.max(0, antes) * t;
  // De cada peso de carta: lo que queda sin IVA (`s`) y además sin comisión (`n`).
  const s = d / (1 + local.iva), n = s - d * comisionMedia, justo = n * (1 - t) - local.crecimiento * s;
  return {
    ingredientes: c.ingredientes, envase: c.envase, noCobradas, fijos: c.fijos, apartadoGranos: c.apartadoGranos,
    descuento: precio - cobrado, iva, comision, isr, queda: antes - isr,
    precioSinPerdida: n > 0 ? coste / n : Infinity,
    precioJusto: justo > 0 ? (coste * (1 - t)) / justo : Infinity,
  };
}

/** Media por bebida cobrada, sin gastos fijos: lo que entra sin IVA, lo que queda tras comisiones y lo que cuesta. */
function porBebida(ventas: VentaMezcla[], base: Base, f: Factores) {
  if (Math.abs(ventas.reduce((s, v) => s + v.parte, 0) - 1) > 1e-6) throw new RangeError("Las partes de lo vendido deben sumar 100 %");
  const media = barraMedia(ventas);
  let sinIva = 0, neto = 0, coste = 0;
  for (const v of ventas) {
    const b = bebidaRealista(v.receta, v.precio, media, base, f), s = v.precio - b.descuento - b.iva;
    sinIva += v.parte * s;
    neto += v.parte * (s - b.comision);
    coste += v.parte * (b.ingredientes + b.envase + b.noCobradas + b.apartadoGranos);
  }
  return { sinIva, neto, coste };
}

export interface MesRealista { ventasSinIva: number; fijos: number; antesDeImpuesto: number; isr: number; queda: number; quedaParte: number; bebidasEquilibrio: number; subidaPrecio: number }

/** Un mes normal, ya sin temporada ni arranque. */
export function mesRealista(ventas: VentaMezcla[], base: Base, f: Factores): MesRealista {
  const u = porBebida(ventas, base, f), n = base.local.bebidasMes, fijos = gastosFijos(f).total;
  const ventasSinIva = n * u.sinIva, antesDeImpuesto = n * (u.neto - u.coste) - fijos;
  const isr = Math.max(0, antesDeImpuesto) * parte(f.isr, "ISR"), queda = antesDeImpuesto - isr;
  // Subida de carta que deja `crecimiento` después de impuestos: despejada de (n(kN − C) − F)(1 − t) = g·n·k·S.
  const divisor = n * (u.neto * (1 - f.isr) - base.local.crecimiento * u.sinIva);
  return {
    ventasSinIva, fijos, antesDeImpuesto, isr, queda, quedaParte: queda / ventasSinIva,
    bebidasEquilibrio: u.neto > u.coste ? Math.ceil(fijos / (u.neto - u.coste)) : Infinity,
    subidaPrecio: divisor > 0 ? ((n * u.coste + fijos) * (1 - f.isr)) / divisor - 1 : Infinity,
  };
}

export interface PlanLocal { meses: { bebidas: number; queda: number; caja: number }[]; dineroNecesario: number; primerMesPositivo: number | null; mesRecuperado: number | null }

/**
 * Local nuevo mes a mes. La caja no resta el desgaste (no se paga cada mes) y sí la inversión al empezar;
 * el ISR se paga sobre lo ganado en total, descontando las pérdidas anteriores.
 */
export function planLocal(ventas: VentaMezcla[], base: Base, f: Factores, meses = 36): PlanLocal {
  if (f.temporada.length !== 12 || Math.abs(f.temporada.reduce((s, x) => s + x, 0) / 12 - 1) > 1e-6) throw new RangeError("La temporada son 12 meses que promedian 1");
  const u = porBebida(ventas, base, f), g = gastosFijos(f);
  let caja = -f.inversion, minimo = caja, acumulado = 0, pagado = 0;
  let primerMesPositivo: number | null = null, mesRecuperado: number | null = null;
  const lista: PlanLocal["meses"] = [];
  for (let m = 0; m < meses; m++) {
    const arranque = f.mesesArranque > 0 ? Math.min(1, f.ventaInicial + ((1 - f.ventaInicial) * m) / f.mesesArranque) : 1;
    const bebidas = base.local.bebidasMes * f.temporada[m % 12] * arranque;
    const antes = bebidas * (u.neto - u.coste) - g.total;
    acumulado += antes;
    const isr = Math.max(0, Math.max(0, acumulado) * f.isr - pagado);
    pagado += isr;
    const queda = antes - isr;
    caja += queda + g.desgaste;
    minimo = Math.min(minimo, caja);
    if (primerMesPositivo === null && antes > 0) primerMesPositivo = m + 1;
    if (mesRecuperado === null && caja >= 0) mesRecuperado = m + 1;
    lista.push({ bebidas, queda, caja });
  }
  return { meses: lista, dineroNecesario: Math.max(0, -minimo), primerMesPositivo, mesRecuperado };
}
