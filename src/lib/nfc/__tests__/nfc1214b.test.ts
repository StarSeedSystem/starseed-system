import { describe, it, expect } from "vitest";
import {
  anadirVinculo,
  caducarVinculos,
  estadoPorDefecto,
  extenderVinculo,
  leerEstado,
  resumenCercania,
  revocarVinculo,
  vinculoVigente,
  vinculosVigentes,
} from "../estado-cercania";

describe("NFC1214B: caducidad y revocación de vínculos", () => {
  const base = estadoPorDefecto();
  const AHORA = 999;

  it("vinculoVigente: sin hasta → siempre vigente si no revocado", () => {
    const v = { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false };
    expect(vinculoVigente(v, AHORA)).toBe(true);
    expect(vinculoVigente({ ...v, revocado: true }, AHORA)).toBe(false);
  });

  it("vinculoVigente: con hasta → vigente antes, no vigente en el límite ni después", () => {
    const v = { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta: 1000 };
    expect(vinculoVigente(v, 999)).toBe(true);
    expect(vinculoVigente(v, 1000)).toBe(false);
    expect(vinculoVigente(v, 1001)).toBe(false);
  });

  it("vinculosVigentes: filtra por vigencia y no muta", () => {
    let e = anadirVinculo(base, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1 });
    e = anadirVinculo(e, { id: "v2", neuronaId: "n2", via: "ble", desde: 2, hasta: 1000 });
    e = anadirVinculo(e, { id: "v3", neuronaId: "n3", via: "qr", desde: 3, hasta: 500 });
    e = anadirVinculo(e, { id: "v4", neuronaId: "n4", via: "nfc", desde: 4 });
    e = revocarVinculo(e, "v4");

    const vigentes = vinculosVigentes(e, AHORA);
    expect(vigentes.map((v) => v.id).sort()).toEqual(["v1", "v2"]);
    expect(e.vinculos).toHaveLength(4);
  });

  it("caducarVinculos: marca revocado los vencidos y devuelve solo los que caducan ahora", () => {
    let e = anadirVinculo(base, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1 });
    e = anadirVinculo(e, { id: "v2", neuronaId: "n2", via: "ble", desde: 2, hasta: 1000 });
    e = anadirVinculo(e, { id: "v3", neuronaId: "n3", via: "qr", desde: 3, hasta: 500 });
    e = anadirVinculo(e, { id: "v4", neuronaId: "n4", via: "nfc", desde: 4 });

    const { estado, caducados } = caducarVinculos(e, AHORA);
    expect(caducados.map((v) => v.id)).toEqual(["v3"]);
    expect(estado.vinculos.find((v) => v.id === "v3")?.revocado).toBe(true);
    expect(estado.vinculos.find((v) => v.id === "v1")?.revocado).toBe(false);
    expect(estado.vinculos.find((v) => v.id === "v2")?.revocado).toBe(false);
    expect(estado.vinculos.find((v) => v.id === "v4")?.revocado).toBe(false);
  });

  it("caducarVinculos: idempotente — segunda llamada no repite caducados", () => {
    let e = anadirVinculo(base, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 500 });
    const r1 = caducarVinculos(e, AHORA);
    const r2 = caducarVinculos(r1.estado, AHORA);
    expect(r1.caducados).toHaveLength(1);
    expect(r2.caducados).toHaveLength(0);
    expect(r2.estado.vinculos.find((v) => v.id === "v1")?.revocado).toBe(true);
  });

  it("caducarVinculos: ignora ya revocados y los que no tienen hasta", () => {
    let e = anadirVinculo(base, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1 });
    e = anadirVinculo(e, { id: "v2", neuronaId: "n2", via: "ble", desde: 2, hasta: 500 });
    e = revocarVinculo(e, "v2");

    const { estado, caducados } = caducarVinculos(e, AHORA);
    expect(caducados).toHaveLength(0);
    expect(estado.vinculos.find((v) => v.id === "v2")?.revocado).toBe(true);
  });

  it("extenderVinculo: actualiza hasta (number) y quita caducidad (undefined)", () => {
    let e = anadirVinculo(base, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 500 });
    e = extenderVinculo(e, "v1", 2000);
    expect(e.vinculos.find((v) => v.id === "v1")?.hasta).toBe(2000);

    e = extenderVinculo(e, "v1", undefined);
    expect(e.vinculos.find((v) => v.id === "v1")?.hasta).toBeUndefined();
  });

  it("extenderVinculo: ignora ids que no existen", () => {
    let e = anadirVinculo(base, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1 });
    e = extenderVinculo(e, "no-existe", 2000);
    expect(e.vinculos).toHaveLength(1);
  });

  it("leerEstado: conserva hasta solo si es número finito; descarta texto, NaN, Infinity", () => {
    const conHastaValido = JSON.stringify({
      version: 1,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: 1000 }],
    });
    const conHastaTexto = JSON.stringify({
      version: 1,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: "x" }],
    });
    const conHastaNaN = JSON.stringify({
      version: 1,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: NaN }],
    });
    const conHastaInfinity = JSON.stringify({
      version: 1,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: Infinity }],
    });

    expect(leerEstado(conHastaValido).vinculos[0].hasta).toBe(1000);
    expect(leerEstado(conHastaTexto).vinculos[0].hasta).toBeUndefined();
    expect(leerEstado(conHastaNaN).vinculos[0].hasta).toBeUndefined();
    expect(leerEstado(conHastaInfinity).vinculos[0].hasta).toBeUndefined();
  });

  it("resumenCercania: salida idéntica cuando ningún vínculo tiene hasta", () => {
    let e = anadirVinculo(base, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1 });
    e = anadirVinculo(e, { id: "v2", neuronaId: "n2", via: "ble", desde: 2 });
    expect(resumenCercania(e, [])).toBe("2 vínculos");
  });

  it("anadirVinculo: acepta y conserva hasta", () => {
    const e = anadirVinculo(base, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 1000 });
    expect(e.vinculos[0].hasta).toBe(1000);
  });
});