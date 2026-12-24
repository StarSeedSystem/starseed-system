import { describe, expect, it } from "vitest";
import * as M from "../motor";
import * as P from "../parametros";
import { AZUCAR, CACAO, CAFE, EUR_POR_USD, MXN_POR_USD } from "../series";
import { monteCarlo, OPCIONES_RESERVA, simularReserva, sortearCamino, azar } from "../simulacion";

const V = 0.01;
const base = { ingredientes: P.INGREDIENTES, local: P.LOCAL_MX, reglas: P.REGLAS_GRANO, cambios: P.CAMBIOS, vSemilla: V };
const ventas = P.ventasDe();
const receta = (id: string) => P.RECETAS.find((r) => r.id === id)!;

describe("valor de la Semilla", () => {
  it("empieza en 100 por dólar y no depende de una sola divisa", () => {
    expect(M.valorSemilla(P.CANASTA, P.CAMBIOS)).toBeCloseTo(0.01, 12);
    // El peso pierde la mitad: solo se mueve su 30 %.
    expect(M.valorSemilla(P.CANASTA, { ...P.CAMBIOS, MXN: P.CAMBIOS.MXN * 2 })).toBeCloseTo(0.0085, 12);
  });
  it("rechaza pesos que no suman 100 %", () => {
    expect(() => M.valorSemilla({ ...P.CANASTA, pesos: { USD: 0.5, EUR: 0.5, MXN: 0.5 } }, P.CAMBIOS)).toThrow("100 %");
  });
});

describe("de gramos a Granos y a Semillas", () => {
  it("un gramo da un Grano y cada ingrediente vale lo suyo", () => {
    const c = M.cuentaBebida({ ...base, receta: receta("despertar") });
    expect(c.granos).toBe(71);
    const [cafe, avena] = c.lineas;
    expect(cafe.semillas / cafe.granos).toBeGreaterThan(5 * (avena.semillas / avena.granos));
  });
  it("lo que no da Granos vale 0", () => {
    expect(M.valorGrano({ ...P.INGREDIENTES[0], daGranos: false }, P.REGLAS_GRANO, P.CAMBIOS)).toBe(0);
  });
  it("cambiar de un Grano a otro y volver nunca gana", () => {
    const v = P.INGREDIENTES.map((i) => M.valorGrano(i, P.REGLAS_GRANO, P.CAMBIOS));
    for (const a of v) for (const b of v)
      expect(M.granoPorGrano(a, b, P.REGLAS_GRANO) * M.granoPorGrano(b, a, P.REGLAS_GRANO)).toBeLessThan(1);
  });
  it("la ventaja por pasar a Semillas cuesta menos que pagar el Grano en el Café", () => {
    const servir = M.parteServicio(P.REGLAS_SERVICIO);
    expect(P.REGLAS_GRANO.ventajaSemilla).toBeLessThan(M.ventajaMaxima(servir));
    expect((1 + P.REGLAS_GRANO.ventajaSemilla) * servir).toBeLessThan(1);
  });
});

describe("el menú del Café", () => {
  it("tiene sus 17 bebidas, cada una con receta, y las partes suman 100 %", () => {
    expect(P.CARTA_ES.map((c) => c.id)).toEqual(P.RECETAS.map((r) => r.id));
    expect(P.CARTA_ES).toHaveLength(17);
    expect(P.CARTA_ES.reduce((s, c) => s + c.parte, 0)).toBeCloseTo(1, 12);
  });
});

describe("la bebida no pierde", () => {
  it.each(P.RECETAS.map((r) => [r.id, r] as const))("%s: el precio sin pérdida deja 0 y el justo deja el crecimiento", (_id, r) => {
    for (const local of [P.LOCAL_MX, P.LOCAL_ES]) {
      const c = M.cuentaBebida({ ...base, local, receta: r });
      expect(M.resultadoVenta(c, local, c.precioSinPerdida).queda).toBeCloseTo(0, 9);
      expect(M.resultadoVenta(c, local, c.precioJusto).quedaParte).toBeCloseTo(local.crecimiento, 9);
    }
  });
  it("el reparto de gastos por bebida suma el mes entero", () => {
    const media = M.barraMedia(ventas);
    const porBebida = ventas.reduce((s, v) => {
      const c = M.cuentaBebida({ ...base, receta: v.receta, barraMedia: media });
      return s + v.parte * P.LOCAL_MX.bebidasMes * M.resultadoVenta(c, P.LOCAL_MX, v.precio).queda;
    }, 0);
    expect(porBebida).toBeCloseTo(M.cuentaMes(ventas, base).queda, 6);
  });
  it("devolver todo el coste en Granos haría perder dinero a un local con pocas ventas", () => {
    const pocas = { ...base, local: { ...P.LOCAL_MX, bebidasMes: 1400 } };
    expect(M.cuentaMes(ventas, pocas).queda).toBeGreaterThan(0);
    expect(M.cuentaMes(ventas, { ...pocas, reglas: { ...P.REGLAS_GRANO, respaldo: 1 } }).queda).toBeLessThan(0);
  });
  it("el respaldo máximo deja justo el crecimiento", () => {
    const e = { ...base, receta: receta("flujo") };
    const respaldo = M.respaldoMaximo(e, 110);
    const c = M.cuentaBebida({ ...e, reglas: { ...P.REGLAS_GRANO, respaldo } });
    expect(M.resultadoVenta(c, P.LOCAL_MX, 110).quedaParte).toBeCloseTo(P.LOCAL_MX.crecimiento, 9);
  });
  it("avisa si falta un ingrediente o un valor no es válido", () => {
    expect(() => M.cuentaBebida({ ...base, receta: { ...receta("despertar"), gramos: { nada: 1 } } })).toThrow("nada");
    expect(() => M.cuentaBebida({ ...base, local: { ...P.LOCAL_MX, bebidasMes: 0 }, receta: receta("despertar") })).toThrow("bebidas al mes");
  });
});

describe("servicios", () => {
  it.each(P.SERVICIOS.map((s) => [s.id, s] as const))("%s cubre su coste y deja lo previsto", (_id, s) => {
    const t = M.tarifaServicio(s, P.REGLAS_SERVICIO, P.CAMBIOS, V);
    const { mantenimiento, reserva, desarrollo, crecimiento } = P.REGLAS_SERVICIO, apartados = mantenimiento + reserva + desarrollo + crecimiento;
    expect(M.margenServicio(t, s, P.REGLAS_SERVICIO, P.CAMBIOS, V)).toBeCloseTo(apartados, 9);
  });
  it("si la Semilla vale menos, la tarifa sube y el servidor sigue pagado", () => {
    const s = P.SERVICIOS[0];
    expect(M.tarifaServicio(s, P.REGLAS_SERVICIO, P.CAMBIOS, V / 2)).toBeCloseTo(2 * M.tarifaServicio(s, P.REGLAS_SERVICIO, P.CAMBIOS, V), 9);
  });
  it("el nodo propio suma equipo, luz y resto", () => {
    const n = M.costeHoraNodo(P.NODO_GPU, P.CAMBIOS);
    expect(n.total).toBeCloseTo(n.equipo + n.luz + n.resto, 12);
  });
});

describe("reserva de Granos", () => {
  it("la referencia sigue al mercado sin saltos", () => {
    let ref = CACAO[0];
    for (const p of CACAO.slice(1)) {
      const antes = ref;
      ref = M.referencia(ref, p);
      expect(Math.abs(ref / antes - 1)).toBeLessThanOrEqual(0.08 + 1e-12);
    }
  });
  it("con los precios reales de diez años la reserva siempre alcanza", () => {
    for (const s of [CAFE, CACAO, AZUCAR]) expect(simularReserva(s).mesesPorDebajo).toBe(0);
  });
  it("sin colchón ni ingrediente guardado, a veces no alcanza", () => {
    const o = { ...OPCIONES_RESERVA, enEspecie: 0, reglas: { respaldo: 0.25, colchon: 0 } };
    expect(monteCarlo(CACAO, o, 200).conFalta).toBeGreaterThan(monteCarlo(CACAO, OPCIONES_RESERVA, 200).conFalta);
  });
  it("nunca paga más de lo apartado cuando el dinero no gana ni pierde valor", () => {
    const rnd = azar(7);
    for (let k = 0; k < 50; k++) {
      const r = simularReserva(sortearCamino(CACAO, 60, rnd), { ...OPCIONES_RESERVA, enEspecie: 0 });
      expect(r.pagado + r.reservaFinal).toBeCloseTo(r.apartado, 6);
    }
  });
  it("si falta reserva, el valor baja para todos y no queda por debajo de 0", () => {
    expect(M.factorCobertura(80, 100)).toBe(0.8);
    expect(M.factorCobertura(-5, 100)).toBe(0);
    expect(M.factorCobertura(0, 0)).toBe(1);
  });
});

it("las cinco series cubren los mismos 120 meses", () => {
  for (const s of [CAFE, CACAO, AZUCAR, MXN_POR_USD, EUR_POR_USD]) expect(s).toHaveLength(120);
});
