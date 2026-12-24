import { describe, expect, it } from "vitest";
import { alcanza, clienteHabitual, precioUso, SERVIDOR_DEDICADO, SERVIDOR_HORA, TARIFAS, TOPE_SEMILLAS_MES } from "../habitual";
import { tarifaServicio } from "../motor";
import * as P from "../parametros";

const V = 0.01, ventas = P.ventasDe();
const base = { ingredientes: P.INGREDIENTES, local: P.LOCAL_MX, reglas: P.REGLAS_GRANO, cambios: P.CAMBIOS, vSemilla: V };
const habitual = (n: number, b = base) => clienteHabitual(n, ventas, b, P.REGLAS_SERVICIO);

describe("una bebida, una hora", () => {
  it("la bebida promedio da alrededor de 1 hora de servidor", () => {
    const horas = alcanza(habitual(1).porBebida, SERVIDOR_HORA, TARIFAS);
    expect(horas).toBeGreaterThan(0.95);
    expect(horas).toBeLessThan(1.05);
  });
  it("dos al día dan unas 2 horas por día, sin llegar al tope", () => {
    const c = habitual(60);
    expect(alcanza(c.canjeables, SERVIDOR_HORA, TARIFAS) / 30).toBeCloseTo(2, 0);
    expect(c.enBilletera).toBe(0);
  });
  it("cada tarifa cubre su coste con los apartados y no lo pasa en más de un 5 %", () => {
    for (const s of P.SERVICIOS) {
      const justa = tarifaServicio(s, P.REGLAS_SERVICIO, P.CAMBIOS, V);
      expect(TARIFAS[s.id], s.id).toBeGreaterThanOrEqual(justa);
      expect(TARIFAS[s.id], s.id).toBeLessThan(justa * 1.05);
    }
  });
  it("lo apartado en el Café paga la tarifa entera, con la ampliación", () => {
    const c = habitual(30);
    expect(c.sobra).toBeGreaterThan(0);
    expect(c.apartado).toBeGreaterThan(c.costeServidores + c.ampliacion);
  });
  it("lo que pasa del tope se queda en la billetera", () => {
    const c = habitual(200);
    expect(c.canjeables).toBe(TOPE_SEMILLAS_MES);
    expect(c.canjeables + c.enBilletera).toBeCloseTo(c.ganadas, 8);
  });
  it("lo dedicado cuesta más y una entrada mala se rechaza", () => {
    expect(precioUso(SERVIDOR_DEDICADO, TARIFAS)).toBeGreaterThan(precioUso(SERVIDOR_HORA, TARIFAS));
    expect(() => alcanza(1, { otro: 1 }, TARIFAS)).toThrow("tarifa");
    expect(() => alcanza(1, {}, TARIFAS)).toThrow("vacío");
  });
});
