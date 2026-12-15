import { describe, it, expect } from "vitest";
import {
  anadirVinculo, caducarVinculos, extenderVinculo, leerEstado, resumenCercania,
  tipoVinculoCercania, vinculoVigente, vinculosVigentes,
  tipoEstadoCercania, estadoPorDefecto,
} from "../estado-cercania";

const ahora = 5000;

const vinculo = (id: string, hasta?: number): tipoVinculoCercania => ({
  id, neuronaId: "n1", via: "nfc" as const, desde: 1, revocado: false, hasta,
});

describe("vinculo-vigente", () => {
  it("un vinculo sin hasta es siempre vigente", () => {
    expect(vinculoVigente(vinculo("v1"), ahora)).toBe(true);
  });

  it("un vinculo con hasta=1000 esta vigente en 999 y no en 1000", () => {
    const v = vinculo("v1", 1000);
    expect(vinculoVigente(v, 999)).toBe(true);
    expect(vinculoVigente(v, 1000)).toBe(false);
  });

  it("un vinculo revocado nunca es vigente aunque tenga hasta", () => {
    const v = vinculo("v1", 1000);
    expect(vinculoVigente({ ...v, revocado: true } as tipoVinculoCercania, ahora)).toBe(false);
  });
});

describe("vinculos-vigentes", () => {
  it("filtra solo los vigentes", () => {
    const e: tipoEstadoCercania = {
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [vinculo("v1", 1000), vinculo("v2", 2000), vinculo("v3")],
      conocidas: [], tarjetas: [], grupos: [],
    };
    expect(vinculosVigentes(e, 999)).toHaveLength(3);
    expect(vinculosVigentes(e, 1000)).toHaveLength(2);
    expect(vinculosVigentes(e, 2001)).toHaveLength(1);
    expect(vinculosVigentes(e, 9999)).toHaveLength(1);
  });
});

describe("caducar-vinculos", () => {
  it("marca revocado los vencidos y devuelve los caducados", () => {
    const e = {
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [vinculo("v1", 1000), vinculo("v2", 2000), vinculo("v3")],
      conocidas: [], tarjetas: [], grupos: [],
    };
    const { estado, caducados } = caducarVinculos(e, 1000);
    expect(caducados.map((v) => v.id)).toEqual(["v1"]);
    expect(estado.vinculos[0].revocado).toBe(true);
    expect(estado.vinculos[1].revocado).toBe(false);
    expect(estado.vinculos[2].revocado).toBe(false);
  });

  it("es idempotente: llamar otra vez no repite los ya revocados", () => {
    const e = {
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [vinculo("v1", 1000)],
      conocidas: [], tarjetas: [], grupos: [],
    };
    const { caducados: c1 } = caducarVinculos(e, 1000);
    const { caducados: c2 } = caducarVinculos(e, 1000);
    expect(c2).toHaveLength(0);
    expect(c1.map((v) => v.id)).toEqual(["v1"]);
  });

  it("no repeate los ya revocados previos", () => {
    const e = {
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [vinculo("v1", 1000)],
      conocidas: [], tarjetas: [], grupos: [],
    };
    caducarVinculos(e, 1000);
    const { caducados } = caducarVinculos(e, 1000);
    expect(caducados).toHaveLength(0);
  });
});

describe("extender-vinculo", () => {
  it("actualiza el hasta de un vinculo existente", () => {
    const e = {
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [vinculo("v1", 500)],
      conocidas: [], tarjetas: [], grupos: [],
    };
    const nuevo = extenderVinculo(e, "v1", 2000);
    expect(nuevo.vinculos[0].hasta).toBe(2000);
  });

  it("poniendo undefined quita la caducidad", () => {
    const e = {
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [vinculo("v1", 500)],
      conocidas: [], tarjetas: [], grupos: [],
    };
    const nuevo = extenderVinculo(e, "v1", undefined);
    expect(nuevo.vinculos[0].hasta).toBeUndefined();
  });

  it("ignora ids que no existen", () => {
    const e = {
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [vinculo("v1", 500)],
      conocidas: [], tarjetas: [], grupos: [],
    };
    const nuevo = extenderVinculo(e, "inexistente", 2000);
    expect(nuevo.vinculos).toHaveLength(1);
    expect(nuevo.vinculos[0].id).toBe("v1");
  });
});

describe("leer-estado-descarta-hasta-texto", () => {
  it("hasta: 'x' se descarta al leer", () => {
    const e = leerEstado(JSON.stringify({
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: "x" }],
      conocidas: [], tarjetas: [], grupos: [],
    }));
    expect(e.vinculos[0].hasta).toBeUndefined();
  });

  it("hasta: number finito se conserva", () => {
    const e = leerEstado(JSON.stringify({
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [{ id: "v1", neuronaId: "n1", via: "nfc", desde: 1, revocado: false, hasta: 1000 }],
      conocidas: [], tarjetas: [], grupos: [],
    }));
    expect(e.vinculos[0].hasta).toBe(1000);
  });
});

describe("resumen-cercania-sin-cambios", () => {
  it("no cambia su salida actual cuando ningun vinculo tiene hasta", () => {
    const e = {
      version: 1, activo: true, modo: "ambos" as const,
      vinculos: [vinculo("v1"), vinculo("v2")],
      conocidas: [], tarjetas: [], grupos: [],
    };
    expect(resumenCercania(e, [])).toBe("2 vínculos");
  });
});

describe("anadir-vinculo-con-hasta", () => {
  it("anadirVinculo acepta y conserva hasta", () => {
    const e = anadirVinculo(estadoPorDefecto(), { id: "v1", neuronaId: "n1", via: "nfc" as const, desde: 1, hasta: 1000 } as Omit<tipoVinculoCercania, "revocado">);
    expect(e.vinculos[0].hasta).toBe(1000);
    expect(vinculoVigente(e.vinculos[0], 999)).toBe(true);
    expect(vinculoVigente(e.vinculos[0], 1000)).toBe(false);
  });
});
