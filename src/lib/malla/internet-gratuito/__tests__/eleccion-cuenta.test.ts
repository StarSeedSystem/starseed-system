// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { _reiniciarCacheAvisosParaPruebas } from "@/lib/sync/avisos-cuenta";
import { gratuitoActivo, leerGratuito } from "../ajustes";
import { aceptarAutomatico, aplicarEleccion, automaticoAceptado, CLAVE_POR_CUENTA, decidirEnAparato, retirarAutomatico } from "../eleccion-cuenta";

beforeEach(() => {
  localStorage.clear();
  _reiniciarCacheAvisosParaPruebas();
});

const op = (nativo = true) => ({ nativo: async () => nativo, avisar: vi.fn(async () => undefined) });
const activo = () => gratuitoActivo(leerGratuito());
const servicio = () => import("@/lib/malla/puerta/servicio");

describe("decidirEnAparato", () => {
  const base = { aceptado: true, activo: false, decidido: false, porCuenta: null } as const;
  it.each([
    ["aceptado y sin decidir aquí", base, "encender"],
    ["aceptado, pero apagado a mano aquí", { ...base, decidido: true, porCuenta: "encendido" }, "nada"],
    ["aceptado de nuevo tras retirarlo", { ...base, decidido: true, porCuenta: "retirado" }, "encender"],
    ["ya encendido", { ...base, activo: true, decidido: true }, "nada"],
    ["retirado y encendido por la cuenta", { ...base, aceptado: false, activo: true, decidido: true, porCuenta: "encendido" }, "apagar"],
    ["sin aceptar y encendido a mano", { ...base, aceptado: false, activo: true, decidido: true }, "nada"],
    ["sin aceptar nada", { ...base, aceptado: false }, "nada"],
  ] as const)("%s → %s", (_n, e, esperado) => {
    expect(decidirEnAparato(e)).toBe(esperado);
  });
});

describe("aplicarEleccion", () => {
  it("sin aceptar no enciende nada", async () => {
    expect(await aplicarEleccion(op())).toBe("nada");
    expect(activo()).toBe(false);
  });

  it("enciende una vez, avisa y al retirar apaga", async () => {
    aceptarAutomatico();
    const o = op();
    expect(await aplicarEleccion(o)).toBe("encender");
    expect(activo()).toBe(true);
    expect(o.avisar).toHaveBeenCalledTimes(1);
    expect(await aplicarEleccion(o)).toBe("nada");
    expect(o.avisar).toHaveBeenCalledTimes(1);

    retirarAutomatico();
    expect(automaticoAceptado()).toBe(false);
    expect(await aplicarEleccion(o)).toBe("apagar");
    expect(activo()).toBe(false);
    // Y se puede volver a aceptar.
    aceptarAutomatico();
    expect(await aplicarEleccion(o)).toBe("encender");
  });

  it("apagarlo a mano en este aparato manda sobre la cuenta", async () => {
    aceptarAutomatico();
    await aplicarEleccion(op());
    (await servicio()).activarInternetGratuito(false);
    expect(await aplicarEleccion(op())).toBe("nada");
    expect(activo()).toBe(false);
  });

  it("no toca el permiso de datos limitados", async () => {
    aceptarAutomatico();
    await aplicarEleccion(op());
    expect(leerGratuito().limitada).toBeNull();
  });

  it("en el navegador solo queda en la cuenta", async () => {
    aceptarAutomatico();
    expect(await aplicarEleccion(op(false))).toBe("nada");
    expect(activo()).toBe(false);
    expect(localStorage.getItem(CLAVE_POR_CUENTA)).toBeNull();
    expect(automaticoAceptado()).toBe(true);
  });
});
