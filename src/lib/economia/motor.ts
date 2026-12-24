/**
 * Ecuaciones de la economía de Granos y Semillas (contrato: architecture/economia-granos-semillas-1224.md).
 * Módulo puro: no lee disco ni red. Todo valor entra como parámetro para poder cambiarlo a mano.
 *
 * Unidades: el cálculo interno va en USD. `cambios` dice cuántas unidades de cada divisa valen 1 USD.
 */
export type Divisa = "USD" | "MXN" | "EUR";
export type Cambios = Record<Divisa, number>;

export interface Ingrediente {
  id: string;
  nombre: string;
  /** Precio de compra por kilo (o litro) en `divisa`, sin IVA. */
  precioKg: number;
  divisa: Divisa;
  /** Parte que se pierde al preparar (0,05 = 5 %). */
  merma: number;
  /** El agua y lo que no es producto no dan Granos. */
  daGranos: boolean;
  /** «dato» sale de una fuente; «supuesto» está por confirmar con las compras reales. */
  origen: "dato" | "supuesto";
}

export interface Receta {
  id: string;
  nombre: string;
  gramos: Record<string, number>;
  envase: { precio: number; divisa: Divisa };
  /** Tiempo de barra frente a la bebida media: un espresso ocupa menos que un elixir. */
  barra: number;
}

export interface Local {
  id: string;
  nombre: string;
  divisa: Divisa;
  /** Renta, sueldos, luz, agua, programas y mantenimiento de un mes. */
  fijosMes: number;
  bebidasMes: number;
  iva: number;
  /** Comisión de la terminal sobre lo cobrado con IVA. */
  comision: number;
  /** Parte del precio sin IVA para reserva, desarrollo y nuevos espacios. */
  crecimiento: number;
}

export interface ReglasGrano {
  /** Parte del coste del ingrediente que vuelve a la persona en Granos. */
  respaldo: number;
  /** Extra que se aparta por si el ingrediente sube después de dar el Grano. */
  colchon: number;
  /** Ventaja por cambiar a Semillas en vez de gastar en el Café. */
  ventajaSemilla: number;
  /** Diferencia al cambiar un Grano por otro. */
  diferencial: number;
}

export interface Canasta { inicio: Cambios; pesos: Record<Divisa, number>; usdInicial: number }

const valido = (n: number, nombre: string): number => {
  if (!Number.isFinite(n) || n < 0) throw new RangeError(`${nombre} debe ser un número de 0 en adelante`);
  return n;
};
const positivo = (n: number, nombre: string): number => {
  if (!Number.isFinite(n) || n <= 0) throw new RangeError(`${nombre} debe ser mayor que 0`);
  return n;
};

export const aUsd = (importe: number, divisa: Divisa, cambios: Cambios): number => importe / positivo(cambios[divisa], divisa);
export const deUsd = (usd: number, divisa: Divisa, cambios: Cambios): number => usd * positivo(cambios[divisa], divisa);

/** Valor de 1 Semilla en USD: V(t) = V0 · Σ peso · (cambio inicial / cambio de hoy). */
export function valorSemilla(c: Canasta, hoy: Cambios): number {
  const divisas = Object.keys(c.pesos) as Divisa[];
  const suma = divisas.reduce((s, d) => s + valido(c.pesos[d], `peso ${d}`), 0);
  if (Math.abs(suma - 1) > 1e-6) throw new RangeError("Los pesos de la canasta deben sumar 100 %");
  return positivo(c.usdInicial, "valor inicial") *
    divisas.reduce((s, d) => s + c.pesos[d] * (positivo(c.inicio[d], d) / positivo(hoy[d], d)), 0);
}

/** Coste real en USD de un gramo que llega a la bebida, con la merma dentro. */
export function costeGramo(i: Ingrediente, cambios: Cambios): number {
  if (!(i.merma >= 0 && i.merma < 1)) throw new RangeError("La merma va de 0 a 1");
  return aUsd(valido(i.precioKg, i.nombre), i.divisa, cambios) / 1000 / (1 - i.merma);
}

/** Valor en USD de 1 Grano: respaldo · coste del gramo. */
export const valorGrano = (i: Ingrediente, r: ReglasGrano, cambios: Cambios): number =>
  i.daGranos ? valido(r.respaldo, "respaldo") * costeGramo(i, cambios) : 0;

/** Semillas por 1 Grano = valor del Grano · (1 + ventaja) / valor de la Semilla. */
export const semillasPorGrano = (vGrano: number, r: ReglasGrano, vSemilla: number): number =>
  (vGrano * (1 + valido(r.ventajaSemilla, "ventaja"))) / positivo(vSemilla, "valor de la Semilla");

/** Granos de B por 1 Grano de A. */
export const granoPorGrano = (vA: number, vB: number, r: ReglasGrano): number =>
  (vA / positivo(vB, "valor del Grano recibido")) * (1 - r.diferencial);

/** La ventaja máxima sin pérdida: servir una Semilla cuesta `costeServicio` de su valor. */
export const ventajaMaxima = (costeServicio: number): number => 1 / positivo(costeServicio, "coste del servicio") - 1;

export interface LineaBebida { id: string; nombre: string; gramos: number; granos: number; costeUsd: number; granosUsd: number; semillas: number }
export interface CuentaBebida {
  lineas: LineaBebida[];
  granos: number;
  semillas: number;
  /** En la divisa del local, por bebida. */
  ingredientes: number; envase: number; fijos: number; apartadoGranos: number;
  /** Precio con IVA que deja 0 y precio con IVA que deja `crecimiento`. */
  precioSinPerdida: number; precioJusto: number;
}
export interface EntradaBebida {
  receta: Receta; ingredientes: Ingrediente[]; local: Local; reglas: ReglasGrano; cambios: Cambios; vSemilla: number;
  /** Media de `barra` en lo que se vende, para que el reparto sume justo los gastos fijos. */
  barraMedia?: number;
}

export function cuentaBebida(e: EntradaBebida): CuentaBebida {
  const { receta, local, reglas, cambios } = e;
  const lineas = Object.entries(receta.gramos).map(([id, gramos]): LineaBebida => {
    const i = e.ingredientes.find((x) => x.id === id);
    if (!i) throw new RangeError(`Falta el ingrediente ${id}`);
    valido(gramos, i.nombre);
    const v = valorGrano(i, reglas, cambios);
    return {
      id, nombre: i.nombre, gramos, granos: i.daGranos ? gramos : 0,
      costeUsd: gramos * costeGramo(i, cambios), granosUsd: gramos * v,
      semillas: gramos * semillasPorGrano(v, reglas, e.vSemilla),
    };
  });
  const suma = (f: (l: LineaBebida) => number) => lineas.reduce((s, l) => s + f(l), 0);
  const ingredientes = deUsd(suma((l) => l.costeUsd), local.divisa, cambios);
  const envase = deUsd(aUsd(valido(receta.envase.precio, "envase"), receta.envase.divisa, cambios), local.divisa, cambios);
  const fijos = (valido(local.fijosMes, "gastos fijos") / positivo(local.bebidasMes, "bebidas al mes")) *
    (positivo(receta.barra, "tiempo de barra") / positivo(e.barraMedia ?? 1, "tiempo medio"));
  const apartadoGranos = deUsd(suma((l) => l.granosUsd), local.divisa, cambios) * (1 + valido(reglas.colchon, "colchón"));
  const coste = ingredientes + envase + fijos + apartadoGranos;
  const resto = 1 - local.comision * (1 + local.iva);
  if (resto - local.crecimiento <= 0) throw new RangeError("La comisión y el crecimiento no dejan precio posible");
  return {
    lineas, granos: suma((l) => l.granos), semillas: suma((l) => l.semillas),
    ingredientes, envase, fijos, apartadoGranos,
    precioSinPerdida: (coste / resto) * (1 + local.iva),
    precioJusto: (coste / (resto - local.crecimiento)) * (1 + local.iva),
  };
}

export interface Resultado { precioSinIva: number; comision: number; queda: number; quedaParte: number; contribucion: number; bebidasEquilibrio: number }

/** Lo que queda de una bebida vendida a `precio` (con IVA) y cuántas al mes cubren los gastos fijos. */
export function resultadoVenta(c: CuentaBebida, l: Local, precio: number): Resultado {
  const precioSinIva = positivo(precio, "precio") / (1 + l.iva);
  const comision = precio * l.comision;
  const contribucion = precioSinIva - comision - c.ingredientes - c.envase - c.apartadoGranos;
  const queda = contribucion - c.fijos;
  return {
    precioSinIva, comision, queda, quedaParte: queda / precioSinIva, contribucion,
    bebidasEquilibrio: contribucion > 0 ? Math.ceil(l.fijosMes / contribucion) : Infinity,
  };
}

export interface VentaMezcla { receta: Receta; precio: number; parte: number }
export interface ResultadoMezcla { ventasSinIva: number; ingredientesYEnvase: number; comision: number; apartadoGranos: number; fijos: number; queda: number; quedaParte: number; bebidasEquilibrio: number }

export const barraMedia = (ventas: VentaMezcla[]): number => ventas.reduce((s, v) => s + v.parte * v.receta.barra, 0);

/** El mes entero del local. Es la prueba de verdad: una bebida suelta puede ayudar aunque no llegue a su parte de renta. */
export function cuentaMes(ventas: VentaMezcla[], base: Omit<EntradaBebida, "receta" | "barraMedia">): ResultadoMezcla {
  if (Math.abs(ventas.reduce((s, v) => s + v.parte, 0) - 1) > 1e-6) throw new RangeError("Las partes de lo vendido deben sumar 100 %");
  const media = barraMedia(ventas);
  const r = { ventasSinIva: 0, ingredientesYEnvase: 0, comision: 0, apartadoGranos: 0 };
  let contribucion = 0;
  for (const v of ventas) {
    const c = cuentaBebida({ ...base, receta: v.receta, barraMedia: media });
    const x = resultadoVenta(c, base.local, v.precio);
    const n = v.parte * base.local.bebidasMes;
    r.ventasSinIva += n * x.precioSinIva;
    r.ingredientesYEnvase += n * (c.ingredientes + c.envase);
    r.comision += n * x.comision;
    r.apartadoGranos += n * c.apartadoGranos;
    contribucion += v.parte * x.contribucion;
  }
  const queda = contribucion * base.local.bebidasMes - base.local.fijosMes;
  return {
    ...r, fijos: base.local.fijosMes, queda, quedaParte: queda / r.ventasSinIva,
    bebidasEquilibrio: contribucion > 0 ? Math.ceil(base.local.fijosMes / contribucion) : Infinity,
  };
}

/** El respaldo más alto que a ese precio sigue dejando `crecimiento`. Negativo: ni sin Granos alcanza. */
export function respaldoMaximo(e: EntradaBebida, precio: number): number {
  const sin = cuentaBebida({ ...e, reglas: { ...e.reglas, respaldo: 0 } });
  const con = cuentaBebida({ ...e, reglas: { ...e.reglas, respaldo: 1 } });
  const r = resultadoVenta(sin, e.local, precio);
  return (r.queda - e.local.crecimiento * r.precioSinIva) / positivo(con.apartadoGranos, "Granos de la receta");
}

export interface CosteServicio {
  id: string; nombre: string; unidad: string;
  /** Lo que se paga por unidad, sin IVA. */
  coste: number; divisa: Divisa;
  /** Parte de lo contratado que alguien usa. En lo que se paga por uso es 1. */
  ocupacion: number;
  origen: "dato" | "supuesto";
}
export interface ReglasServicio { mantenimiento: number; reserva: number; desarrollo: number; crecimiento: number; comision: number }

export const parteServicio = (r: ReglasServicio): number => 1 - r.mantenimiento - r.reserva - r.desarrollo - r.crecimiento - r.comision;

/** Semillas por unidad: coste / (ocupación · parte que paga el servidor) / valor de la Semilla. */
export function tarifaServicio(s: CosteServicio, r: ReglasServicio, cambios: Cambios, vSemilla: number): number {
  if (!(s.ocupacion > 0 && s.ocupacion <= 1)) throw new RangeError("La ocupación va de 0 a 1");
  return aUsd(valido(s.coste, s.nombre), s.divisa, cambios) / s.ocupacion / positivo(parteServicio(r), "parte del servicio") / positivo(vSemilla, "valor de la Semilla");
}

/** Parte de lo cobrado que queda tras pagar el servidor y la comisión. Negativa: pérdida. */
export function margenServicio(semillas: number, s: CosteServicio, r: ReglasServicio, cambios: Cambios, vSemilla: number): number {
  const ingreso = positivo(semillas, "tarifa") * vSemilla;
  return 1 - r.comision - aUsd(s.coste, s.divisa, cambios) / s.ocupacion / ingreso;
}

export interface NodoPropio { compra: number; divisa: Divisa; vidaMeses: number; vatios: number; eficiencia: number; kwh: number; divisaKwh: Divisa; internetMes: number; mantenimientoMes: number; ocupacion: number }

/** USD por hora útil de un nodo propio: equipo + luz + internet + mantenimiento. */
export function costeHoraNodo(n: NodoPropio, cambios: Cambios): { equipo: number; luz: number; resto: number; total: number } {
  const horas = 730 * positivo(n.ocupacion, "ocupación");
  const equipo = aUsd(n.compra, n.divisa, cambios) / positivo(n.vidaMeses, "vida") / horas;
  const luz = ((n.vatios / 1000) * n.eficiencia * aUsd(n.kwh, n.divisaKwh, cambios)) / n.ocupacion;
  const resto = aUsd(n.internetMes + n.mantenimientoMes, n.divisa, cambios) / horas;
  return { equipo, luz, resto, total: equipo + luz + resto };
}

/**
 * Precio de referencia: media que olvida la mitad cada `vidaMedia` meses y no se mueve más de `tope` al mes.
 * Así un pico de un día en la bolsa no cambia de golpe lo que vale la billetera.
 */
export function referencia(anterior: number, mercado: number, vidaMedia = 3, tope = 0.08): number {
  positivo(anterior, "referencia"); positivo(mercado, "precio de mercado");
  const alfa = 1 - Math.pow(0.5, 1 / positivo(vidaMedia, "vida media"));
  const nuevo = anterior + alfa * (mercado - anterior);
  return Math.min(anterior * (1 + tope), Math.max(anterior * (1 - tope), nuevo));
}

/** Si lo apartado no alcanza, todos los Granos bajan por igual; nunca se paga más de lo que hay. */
export const factorCobertura = (reserva: number, deuda: number): number => (deuda <= 0 ? 1 : Math.min(1, Math.max(0, reserva) / deuda));
