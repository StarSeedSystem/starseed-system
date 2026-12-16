import { describe, it, expect } from "vitest";
import {
  anadirVinculo,
  caducarVinculos,
  estadoPorDefecto,
  extenderVinculo,
  leerEstado,
  resumenCercania,
  vinculoVigente,
  vinculosVigentes,
  type VinculoCercania,
} from "../estado-cercania";

const crearVinculo = (id: string, hasta?: number): VinculoCercania => ({
  id,
  neuronaId: "n1",
  via: "nfc",
  desde: 1,
  revocado: false,
  ...(hasta === undefined ? {} : { hasta }),
});

describe("caducidad de vínculos de cercanía", () => {
  it("mantiene un vínculo vigente hasta el instante exacto de caducidad", () => {
    const vinculo = crearVinculo("v1", 1000);
    expect(vinculoVigente(vinculo, 999)).toBe(true);
    expect(vinculoVigente(vinculo, 1000)).toBe(false);
    expect(vinculoVigente(crearVinculo("sin-fecha"), 999)).toBe(true);
    expect(vinculoVigente({ ...crearVinculo("revocado"), revocado: true }, 999)).toBe(false);
  });
  it("conserva la caducidad al añadir un vínculo", () => {
    const estado = anadirVinculo(estadoPorDefecto(), {
      id: "v1",
      neuronaId: "n1",
      via: "nfc",
      desde: 1,
      hasta: 2000,
    });

    expect(estado.vinculos[0].hasta).toBe(2000);
  });
  it("devuelve solo los vínculos vigentes", () => {
    const estado = {
      ...estadoPorDefecto(),
      vinculos: [
        crearVinculo("vigente", 1000),
        crearVinculo("sin-fecha"),
        crearVinculo("caducado", 500),
        { ...crearVinculo("revocado", 2000), revocado: true },
      ],
    };

    expect(vinculosVigentes(estado, 999).map((v) => v.id)).toEqual(["vigente", "sin-fecha"]);
  });
  it("mantiene el resumen sin cambios cuando no hay caducidad", () => {
    const estado = anadirVinculo(estadoPorDefecto(), {
      id: "v1",
      neuronaId: "n1",
      via: "nfc",
      desde: 1,
    });

    expect(resumenCercania(estado, [])).toBe("1 vínculo");
  });
  it("caduca los vencidos sin borrarlos y no repite caducidades", () => {
    const estado = {
      ...estadoPorDefecto(),
      vinculos: [
        crearVinculo("v1", 1000),
        crearVinculo("v2", 2000),
        { ...crearVinculo("revocado", 500), revocado: true },
      ],
    };

    const primera = caducarVinculos(estado, 1000);
    expect(primera.caducados.map((v) => v.id)).toEqual(["v1"]);
    expect(primera.estado.vinculos).toHaveLength(3);
    expect(primera.estado.vinculos[0].revocado).toBe(true);
    expect(estado.vinculos[0].revocado).toBe(false);

    const segunda = caducarVinculos(primera.estado, 2000);
    expect(segunda.caducados.map((v) => v.id)).toEqual(["v2"]);

    const tercera = caducarVinculos(segunda.estado, 2000);
    expect(tercera.caducados).toEqual([]);
    expect(tercera.estado.vinculos.filter((v) => v.revocado)).toHaveLength(3);
  });
  it("extiende, elimina la caducidad e ignora vínculos desconocidos", () => {
    const estado = anadirVinculo(estadoPorDefecto(), {
      id: "v1",
      neuronaId: "n1",
      via: "nfc",
      desde: 1,
      hasta: 1000,
    });

    const extendida = extenderVinculo(estado, "v1", 2000);
    expect(extendida.vinculos[0].hasta).toBe(2000);

    const sinCaducidad = extenderVinculo(extendida, "v1", undefined);
    expect(sinCaducidad.vinculos[0]).not.toHaveProperty("hasta");
    expect(extenderVinculo(estado, "desconocido", 3000)).toEqual(estado);
  });
  it("conserva solo fechas de caducidad finitas al leer", () => {
    const estado = leerEstado(JSON.stringify({
      version: 1,
      vinculos: [
        { ...crearVinculo("valido", 1000) },
        { ...crearVinculo("texto"), hasta: "x" },
        { ...crearVinculo("nulo"), hasta: null },
      ],
    }));

    expect(estado.vinculos[0].hasta).toBe(1000);
    expect(estado.vinculos[1]).not.toHaveProperty("hasta");
    expect(estado.vinculos[2]).not.toHaveProperty("hasta");
  });
});
