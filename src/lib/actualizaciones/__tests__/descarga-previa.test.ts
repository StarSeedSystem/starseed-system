import { beforeEach, describe, expect, it, vi } from "vitest";

const puerta = vi.hoisted(() => ({ conexionMedida: null as boolean | null, oyentes: new Set<() => void>() }));
vi.mock("@/lib/malla/puerta/servicio", () => ({
  estadoPuerta: () => ({ conexionMedida: puerta.conexionMedida }),
  suscribirPuerta: (cb: () => void) => {
    puerta.oyentes.add(cb);
    return () => puerta.oyentes.delete(cb);
  },
}));

import { conexionSinLimite } from "../descarga-previa";

beforeEach(() => {
  puerta.conexionMedida = null;
  puerta.oyentes.clear();
});

describe("(ACT1222A) ¿puede bajarse sola la versión nueva?", () => {
  it("solo cuando el sistema dice que la conexión no tiene límite de datos", async () => {
    puerta.conexionMedida = false;
    expect(await conexionSinLimite()).toBe(true);
    puerta.conexionMedida = true;
    expect(await conexionSinLimite()).toBe(false);
  });

  it("si el sistema no lo dice, cuenta como limitada", async () => {
    expect(await conexionSinLimite(5)).toBe(false);
    expect(puerta.oyentes.size).toBe(0);
  });

  it("espera a la primera lectura, que llega unos segundos después de abrir", async () => {
    const r = conexionSinLimite(5000);
    await vi.waitFor(() => expect(puerta.oyentes.size).toBe(1));
    puerta.conexionMedida = false;
    puerta.oyentes.forEach((f) => f());
    expect(await r).toBe(true);
    expect(puerta.oyentes.size).toBe(0);
  });
});
