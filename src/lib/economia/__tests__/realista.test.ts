import { describe, expect, it } from "vitest";
import { barraMedia, cuentaMes, valorSemilla } from "../motor";
import * as P from "../parametros";
import { bebidaRealista, factoresSimples, gastosFijos, mesRealista, planLocal, type Factores } from "../realista";

const base = { ingredientes: P.INGREDIENTES, local: P.LOCAL_MX, reglas: P.REGLAS_GRANO, cambios: P.CAMBIOS, vSemilla: valorSemilla(P.CANASTA, P.CAMBIOS) };
const ventas = P.ventasDe();
const F = P.FACTORES_MX;
const mes = (cambio: Partial<Factores> = {}) => mesRealista(ventas, base, { ...F, ...cambio });

describe("mes realista", () => {
  it("sin factores extra da lo mismo que la cuenta simple", () => {
    const m = cuentaMes(ventas, base), r = mesRealista(ventas, base, factoresSimples(P.LOCAL_MX.fijosMes));
    expect(r.queda).toBeCloseTo(m.queda, 4);
    expect(r.quedaParte).toBeCloseTo(m.quedaParte, 8);
  });
  it("los gastos fijos suman sus partes", () => {
    const g = gastosFijos(F);
    expect(g.sueldos).toBe(38_000);
    expect(g.total).toBeCloseTo(g.sueldos + g.cargas + g.desgaste + g.otros, 8);
  });
  it("cada factor resta, nunca suma", () => {
    for (const k of ["cargaSocial", "inversion", "noCobradas", "descuentos", "domicilio", "isr"] as const) {
      expect(mes({ [k]: 0 }).queda, k).toBeGreaterThan(mes().queda);
    }
  });
  it("con la subida de carta calculada queda justo la parte para crecer", () => {
    const k = 1 + mes().subidaPrecio;
    const r = mesRealista(ventas.map((v) => ({ ...v, precio: v.precio * k })), base, F);
    expect(r.quedaParte).toBeCloseTo(P.LOCAL_MX.crecimiento, 8);
  });
  it("en el equilibrio no pierde y con una bebida menos sí", () => {
    const n = mes().bebidasEquilibrio;
    const con = (bebidasMes: number) => mesRealista(ventas, { ...base, local: { ...base.local, bebidasMes } }, F).queda;
    expect(con(n)).toBeGreaterThanOrEqual(0);
    expect(con(n - 1)).toBeLessThan(0);
  });
  it("no paga ISR cuando pierde", () => {
    const r = mes({ renta: 200_000 });
    expect(r.queda).toBeLessThan(0);
    expect(r.isr).toBe(0);
  });
  it("rechaza partes imposibles", () => {
    expect(() => mes({ noCobradas: 1 })).toThrow("no cobradas");
    expect(() => mes({ vidaMeses: 0 })).toThrow("vida");
  });
});

describe("una bebida con todos los factores", () => {
  const una = (precio: number, v = ventas[0]) => bebidaRealista(v.receta, precio, barraMedia(ventas), base, F);
  it("las partes suman el precio de carta", () => {
    for (const v of ventas) {
      const { precioSinPerdida: _a, precioJusto: _b, ...partes } = una(v.precio, v);
      expect(Object.values(partes).reduce((s, x) => s + x, 0)).toBeCloseTo(v.precio, 8);
    }
  });
  it("sumadas dan el mes", () => {
    const suma = ventas.reduce((s, v) => { const b = una(v.precio, v); return s + v.parte * (b.queda + b.isr); }, 0);
    expect(suma * P.LOCAL_MX.bebidasMes).toBeCloseTo(mes().antesDeImpuesto, 4);
  });
  it("los precios calculados dejan 0 y la parte para crecer", () => {
    const p = una(50);
    expect(una(p.precioSinPerdida).queda).toBeCloseTo(0, 8);
    const j = una(p.precioJusto);
    expect(j.queda / (p.precioJusto - j.descuento - j.iva)).toBeCloseTo(P.LOCAL_MX.crecimiento, 8);
  });
});

describe("local nuevo", () => {
  it("sin temporada, arranque ni ISR cada mes es el mes normal", () => {
    const f = { ...F, temporada: Array(12).fill(1), mesesArranque: 0, isr: 0 };
    for (const m of planLocal(ventas, base, f, 12).meses) expect(m.queda).toBeCloseTo(mesRealista(ventas, base, f).queda, 6);
  });
  it("el dinero necesario cubre el peor momento de la caja", () => {
    const p = planLocal(ventas, base, { ...F, ventaInicial: 0.2 }, 60);
    expect(p.dineroNecesario).toBeGreaterThan(F.inversion);
    expect(Math.min(...p.meses.map((m) => m.caja)) + p.dineroNecesario).toBeCloseTo(0, 6);
    expect(p.primerMesPositivo).toBeGreaterThan(1);
  });
  it("si nunca gana, lo dice", () => {
    const p = planLocal(ventas, base, { ...F, renta: 400_000 }, 24);
    expect(p.primerMesPositivo).toBeNull();
    expect(p.mesRecuperado).toBeNull();
  });
  it("rechaza una temporada que no promedia 1", () => {
    expect(() => planLocal(ventas, base, { ...F, temporada: Array(12).fill(1.1) })).toThrow("promedian 1");
  });
});
