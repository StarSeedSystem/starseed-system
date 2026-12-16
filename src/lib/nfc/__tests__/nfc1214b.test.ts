import { describe, it, expect } from "vitest";
import {
  anadirVinculo, caducarVinculos, extenderVinculo, leerEstado, resumenCercania, estadoPorDefecto, VinculoCercania, vinculoVigente, vinculosActivos, vinculosVigentes,
} from "../estado-cercania";

const ahora = (t: number) => t;

describe("NFC1214B - permisos con caducidad", () => {
  it("hasta=1000 está vigente en 999 y no en 1000", () => {
    const v: VinculoCercania = { id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 1000, revocado: false };
    expect(vinculoVigente(v, 999)).toBe(true);
    expect(vinculoVigente(v, 1000)).toBe(false);
  });

  it("caducarVinculos es idempotente", () => {
    const e = anadirVinculo(estadoPorDefecto(), { id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 100 });
    const { estado: e1, caducados: c1 } = caducarVinculos(e, 200);
    expect(c1).toHaveLength(1);
    expect(e1.vinculos[0].revocado).toBe(true);
    const { caducados: c2 } = caducarVinculos(e1, 300);
    expect(c2).toHaveLength(0);
  });

  it("hasta: 'x' guardado como texto se descarta al leer", () => {
    const e = leerEstado(JSON.stringify({ version: 1, activo: true, modo: "ambos", vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: "x" }] }));
    expect(e.vinculos[0].hasta).toBeUndefined();
  });

  it("extenderVinculo ignora ids que no existen", () => {
    const e = extenderVinculo(estadoPorDefecto(), "inexistente", 500);
    expect(e.vinculos).toEqual([]);
  });

  it("leerEstado conserva hasta solo si es número finito", () => {
    const e = leerEstado(JSON.stringify({ version: 1, activo: true, modo: "ambos", vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 99999999999 }] }));
    expect(e.vinculos[0].hasta).toBe(99999999999);
  });

  it("vinculosActivos filtra por caducidad", () => {
    const e = anadirVinculo(estadoPorDefecto(), { id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 50 });
    expect(vinculosActivos(e, 40).map((v) => v.id)).toEqual(["v1"]);
    expect(vinculosActivos(e, 60).map((v) => v.id)).toEqual([]);
  });

  it("resumenCercania no cambia cuando ningún vínculo tiene hasta", () => {
    const e = anadirVinculo(estadoPorDefecto(), { id: "v1", neuronaId: "n1", via: "nfc", desde: 1 });
    expect(resumenCercania(e, [])).toBe("1 vínculo");
  });

  it("vinculosVigentes filtra correctamente", () => {
    const e = anadirVinculo(estadoPorDefecto(), { id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 100 });
    expect(vinculosVigentes(e, 50).map((v) => v.id)).toEqual(["v1"]);
    expect(vinculosVigentes(e, 150).map((v) => v.id)).toEqual([]);
  });
});