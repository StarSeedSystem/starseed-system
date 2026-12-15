import { describe, it, expect } from "vitest";
import {
  guardarEstadoSync,
  cargarEstadoSync,
  MAX_COLA,
  MAX_CONFLICTOS,
  MAX_BYTES,
  crearEstadoNeuronaSync,
  claveSync,
} from "../almacen-sincronia-neurona";

interface MockAlmacen {
  almacen: Record<string, string>;
  leer: (k: string) => string | null;
  escribir: (k: string, v: string) => void;
  borrar?: (k: string) => void;
}

function crearAlmacen(): MockAlmacen {
  const almacen: Record<string, string> = {};
  return {
    almacen,
    leer: (k: string) => almacen[k] ?? null,
    escribir: (k: string, v: string) => {
      almacen[k] = v;
    },
  };
}

function estadoInicial(neuronaId: string, aparatoId: string) {
  return { neuronaId, aparatoId, cola: [], conflictos: [] };
}

describe("almacen-sincronia-neurona", () => {
  it("guardar y cargar devuelve campos iguales", () => {
    const a = crearAlmacen();
    const original = estadoInicial("n1", "a1");
    guardarEstadoSync(a, original);
    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.cola).toEqual(original.cola);
    expect(cargado.conflictos).toEqual(original.conflictos);
  });

  it("JSON corrupto devuelve estado nuevo", () => {
    const a = crearAlmacen();
    a.almacen["starseed.neurona-sync.v1.n1.a1"] = "no es json";
    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.cola).toEqual([]);
    expect(cargado.conflictos).toEqual([]);
  });

  it("ids ajenos devuelve estado nuevo", () => {
    const a = crearAlmacen();
    a.almacen["starseed.neurona-sync.v1.otro.n1"] = JSON.stringify(
      estadoInicial("otro", "n1")
    );
    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.cola).toEqual([]);
    expect(cargado.conflictos).toEqual([]);
  });

  it("cola de 800 elementos se recorta a 500 conservando los más recientes", () => {
    const a = crearAlmacen();
    const muchos: any[] = [];
    for (let i = 0; i < 800; i++) {
      muchos.push({ id: i, datos: `item${i}` });
    }
    const original = estadoInicial("n1", "a1");
    original.cola = muchos as never[];
    guardarEstadoSync(a, original);
    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.cola.length).toBe(500);
    expect(cargado.cola[0].id).toBe(300);
    expect(cargado.cola[499].id).toBe(799);
  });

  it("almacén que lanza → guardar devuelve false sin excepción", () => {
    const a: MockAlmacen = {
      almacen: {},
      leer: () => null,
      escribir: () => {
        throw new Error("error de escritura");
      },
    };
    const original = estadoInicial("n1", "a1");
    const resultado = guardarEstadoSync(a, original);
    expect(resultado).toBe(false);
  });
});
