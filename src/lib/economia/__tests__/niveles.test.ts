import { describe, expect, it } from "vitest";
import { tarifaServicio } from "../motor";
import { alcanza, clienteHabitual, conOcupacion, NIVELES, SERVIDOR_PEQUENO, TOPE_SEMILLAS_MES } from "../niveles";
import * as P from "../parametros";
import { mesRealista } from "../realista";

const V = 0.01, ventas = P.ventasDe();
const base = (i: number) => ({ ingredientes: P.INGREDIENTES, local: P.LOCAL_MX, reglas: NIVELES[i].grano, cambios: P.CAMBIOS, vSemilla: V });
const habitual = (i: number, n: number) => clienteHabitual(n, ventas, base(i), NIVELES[i].servicio);

describe("niveles", () => {
  it("el primero son los valores de partida", () => {
    expect(NIVELES[0].grano).toEqual(P.REGLAS_GRANO);
    expect(NIVELES[0].servicio).toEqual(P.REGLAS_SERVICIO);
  });
  it("ninguna tarifa queda por debajo de lo que cuesta con sus apartados", () => {
    for (const n of NIVELES) for (const s of P.SERVICIOS) {
      expect(n.tarifas[s.id], `${n.id} ${s.id}`).toBeGreaterThanOrEqual(tarifaServicio(conOcupacion(s, n.ocupacion), n.servicio, P.CAMBIOS, V));
    }
  });
  it("más prudente: menos Semillas por bebida y más dinero en el Café", () => {
    const q = NIVELES.map((_, i) => mesRealista(ventas, base(i), P.FACTORES_MX).queda);
    const s = NIVELES.map((_, i) => habitual(i, 30).porBebida);
    expect(q[0]).toBeLessThan(q[1]); expect(q[1]).toBeLessThan(q[2]);
    expect(s[0]).toBeGreaterThan(s[1]); expect(s[1]).toBeGreaterThan(s[2]);
  });
  it("lo apartado paga la tarifa entera en Equilibrado y Prudente, no en Generoso", () => {
    expect(habitual(0, 30).sobra).toBeLessThan(0);
    expect(habitual(1, 30).sobra).toBeGreaterThan(0);
    expect(habitual(2, 30).sobra).toBeGreaterThan(0);
  });
  it("en todos lo apartado paga al menos los servidores", () => {
    NIVELES.forEach((_, i) => { const c = habitual(i, 60); expect(c.apartado).toBeGreaterThan(c.costeServidores); });
  });
  it("el tope deja el resto en la billetera", () => {
    const c = habitual(0, 60);
    expect(c.canjeables).toBe(TOPE_SEMILLAS_MES);
    expect(c.canjeables + c.enBilletera).toBeCloseTo(c.ganadas, 8);
  });
  it("cuenta un servidor con procesador y memoria juntos", () => {
    expect(alcanza(350, SERVIDOR_PEQUENO, NIVELES[1].tarifas)).toBeCloseTo(100, 8);
    expect(() => alcanza(1, { otro: 1 }, NIVELES[1].tarifas)).toThrow("tarifa");
    expect(() => alcanza(1, {}, NIVELES[1].tarifas)).toThrow("vacío");
  });
});
