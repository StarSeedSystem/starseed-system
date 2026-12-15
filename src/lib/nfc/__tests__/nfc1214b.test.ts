import { describe, it, expect } from "vitest";
import { estadoPorDefecto, anadirVinculo, vinculoVigente, vinculosVigentes, caducarVinculos, extenderVinculo, leerEstado } from "../estado-cercania";

describe("nfc1214b: caducidad de vínculos", () => {
  it("permite añadir y vigencia con fecha hasta", () => {
    const e = estadoPorDefecto();
    const ahora = 1000;
    const e1 = anadirVinculo(e, { id: "1", neuronaId: "n1", via: "qr", desde: 500, hasta: 2000 });
    const vinculo = e1.vinculos[0];
    
    expect(vinculoVigente(vinculo, 999)).toBe(true);
    expect(vinculoVigente(vinculo, 1000)).toBe(true); // hasta es inclusive (antes < hasta)
    expect(vinculoVigente(vinculo, 2000)).toBe(false); // ya venció
  });

  it("caducarVinculos marca vencidos", () => {
    const e = anadirVinculo(estadoPorDefecto(), { id: "1", neuronaId: "n1", via: "qr", desde: 500, hasta: 1000 });
    const { estado, caducados } = caducarVinculos(e, 1001);
    expect(caducados).toHaveLength(1);
    expect(caducados[0].id).toBe("1");
    expect(estado.vinculos[0].revocado).toBe(true);
  });
});
