import { describe, it, expect } from "vitest";
import {
  anadirVinculo,
  caducarVinculos,
  extenderVinculo,
  leerEstado,
  resumenCercania,
  vinculoVigente,
  vinculosActivos,
  vinculosVigentes,
  estadoPorDefecto,
} from "../estado-cercania";

describe("vinculoVigente", () => {
  it("es vigente si no está revocado", () => {
    const v = { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false };
    expect(vinculoVigente(v, 1000)).toBe(true);
  });

  it("no es vigente si está revocado", () => {
    const v = { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: true };
    expect(vinculoVigente(v, 1000)).toBe(false);
  });

  it("es vigente si hasta está indefinido", () => {
    const v = { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false };
    expect(vinculoVigente(v, 1000)).toBe(true);
  });

  it("es vigente si ahora es antes que hasta", () => {
    const v = { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta: 2000 };
    expect(vinculoVigente(v, 1000)).toBe(true);
  });

  it("no es vigente si ahora es igual o posterior a hasta", () => {
    const v = { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta: 1000 };
    expect(vinculoVigente(v, 1000)).toBe(false);
    expect(vinculoVigente(v, 1001)).toBe(false);
  });
});

describe("vinculosVigentes", () => {
  it("filtra por revocado y caducidad", () => {
    const e = {
      version: 1 as const,
      activo: true,
      modo: "ambos" as const,
      vinculos: [
        { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta: 2000 },
        { id: "v2", neuronaId: "n2", via: "ble" as const, desde: 2, revocado: true },
        { id: "v3", neuronaId: "n3", via: "nfc" as const, desde: 3, revocado: false, hasta: 500 },
      ],
      conocidas: [],
      tarjetas: [],
      grupos: [],
    };
    const ahora = 1500;
    expect(vinculosVigentes(e, ahora).map((v) => v.id)).toEqual(["v1"]);
  });
});

describe("caducarVinculos", () => {
  it("marca como revocado los vínculos caducados y devuelve los caducados", () => {
    const e = {
      version: 1 as const,
      activo: true,
      modo: "ambos" as const,
      vinculos: [
        { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta: 1000 },
        { id: "v2", neuronaId: "n2", via: "ble" as const, desde: 2, revocado: false },
      ],
      conocidas: [],
      tarjetas: [],
      grupos: [],
    };
    const ahora = 2000;
    const r = caducarVinculos(e, ahora);
    expect(r.caducados.map((v) => v.id)).toEqual(["v1"]);
    expect(r.estado.vinculos.find((v) => v.id === "v1")?.revocado).toBe(true);
    expect(r.estado.vinculos.find((v) => v.id === "v2")?.revocado).toBe(false);
  });

  it("es idempotente: no repite vínculos ya revocados", () => {
    const e = {
      version: 1 as const,
      activo: true,
      modo: "ambos" as const,
      vinculos: [
        { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: true, hasta: 500 },
      ],
      conocidas: [],
      tarjetas: [],
      grupos: [],
    };
    const r = caducarVinculos(e, 1000);
    expect(r.caducados).toHaveLength(0);
    expect(r.estado.vinculos[0].revocado).toBe(true);
  });
});

describe("extenderVinculo", () => {
  it("extiende la fecha hasta de un vínculo existente", () => {
    const e = {
      version: 1 as const,
      activo: true,
      modo: "ambos" as const,
      vinculos: [
        { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta: 1000 },
      ],
      conocidas: [],
      tarjetas: [],
      grupos: [],
    };
    const r = extenderVinculo(e, "v1", 5000);
    expect(r.vinculos[0].hasta).toBe(5000);
  });

  it("elimina caducidad si hasta es undefined", () => {
    const e = {
      version: 1 as const,
      activo: true,
      modo: "ambos" as const,
      vinculos: [
        { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta: 2000 },
      ],
      conocidas: [],
      tarjetas: [],
      grupos: [],
    };
    const r = extenderVinculo(e, "v1", undefined);
    expect(r.vinculos[0].hasta).toBeUndefined();
  });

  it("ignora ids que no existen", () => {
    const e = estadoPorDefecto();
    const r = extenderVinculo(e, "inexistente", 2000);
    expect(r).toBe(e);
  });
});

describe("leerEstado preserva hasta", () => {
  it("conserva hasta si es un número finito", () => {
    const raw = JSON.stringify({
      version: 1,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: 5000 }],
    });
    const e = leerEstado(raw);
    expect(e.vinculos[0].hasta).toBe(5000);
  });

  it("descarta hasta si no es un número finito", () => {
    const raw = JSON.stringify({
      version: 1,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: Infinity }],
    });
    const e = leerEstado(raw);
    expect(e.vinculos[0].hasta).toBeUndefined();
  });

  it("descarta hasta si es texto", () => {
    const raw = JSON.stringify({
      version: 1,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: "x" }],
    });
    const e = leerEstado(raw);
    expect(e.vinculos[0].hasta).toBeUndefined();
  });
});

describe("anadirVinculo preserva hasta", () => {
  it("conserva el campo hasta cuando lo recibe", () => {
    let e = estadoPorDefecto();
    e = anadirVinculo(e, { id: "v1", neuronaId: "n1", via: "nfc", desde: 1, hasta: 3000 });
    expect(e.vinculos[0].hasta).toBe(3000);
    expect(e.vinculos[0].revocado).toBe(false);
  });
});

describe("vinculosActivos sin hasta", () => {
  it("sigue funcionando cuando no hay hasta", () => {
    const e = anadirVinculo(estadoPorDefecto(), { id: "v1", neuronaId: "n1", via: "nfc", desde: 1 });
    expect(vinculosActivos(e)).toHaveLength(1);
  });
});

describe("resumenCercania sin hasta", () => {
  it("no cambia su salida cuando ningún vínculo tiene hasta", () => {
    const e = anadirVinculo(estadoPorDefecto(), { id: "v1", neuronaId: "n1", via: "nfc", desde: 1 });
    const reg: { id: string; neuronaId: string; relacion: string; via: string; en: number; automaticas: string[]; ofrecidas: string[]; hechas: string[]; ubicacion: string }[] = [];
    expect(resumenCercania(e, reg)).toBe("1 vínculo");
  });
});

describe("vínculo con hasta=1000", () => {
  it("está vigente en 999 y no en 1000", () => {
    const v = { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta: 1000 };
    expect(vinculoVigente(v, 999)).toBe(true);
    expect(vinculoVigente(v, 1000)).toBe(false);
  });
});