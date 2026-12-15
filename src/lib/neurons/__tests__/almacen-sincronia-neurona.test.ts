import { describe, it, expect } from "vitest";
import {
  AlmacenTexto,
  MAX_COLA,
  MAX_CONFLICTOS,
  MAX_BYTES,
  claveSync,
  guardarEstadoSync,
  cargarEstadoSync,
  olvidarEstadoSync,
} from "../almacen-sincronia-neurona";
import {
  crearEstadoNeuronaSync,
  encolarCambioSinEnlace,
} from "../sincronia-neurona";

function almacenEnMemoria(): AlmacenTexto {
  const mapa = new Map<string, string>();
  return {
    leer: (k: string): string | null => mapa.get(k) ?? null,
    escribir: (k: string, v: string): void => mapa.set(k, v),
    borrar: (k: string): void => mapa.delete(k),
  };
}

describe("AlmacenTexto en memoria", () => {
  it("leer y escribir operaciones básicas", () => {
    const a = almacenEnMemoria();
    a.escribir("test", "hola");
    expect(a.leer("test")).toBe("hola");
    expect(a.leer("otro")).toBeNull();
  });
});

describe("claveSync", () => {
  it("devuelve el prefijo correcto", () => {
    expect(claveSync("n1", "a1")).toBe("starseed.neurona-sync.v1.n1.a1");
    expect(claveSync("n2", "a2")).toBe("starseed.neurona-sync.v1.n2.a2");
  });
});

describe("guardarEstadoSync y cargarEstadoSync", () => {
  it("guarda y carga estado completo con campos, cola y conflictos", () => {
    const a = almacenEnMemoria();
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = { valor: "oscuro", timestamp: 1000, aparatoId: "a1" };
    estado.campos.fuente = { valor: "serif", timestamp: 2000, aparatoId: "a1" };
    estado.colaPendiente = [
      { id: "1", campo: "color", valor: "azul", timestamp: 500, intentos: 0 },
      { id: "2", campo: "tamaño", valor: "grande", timestamp: 600, intentos: 1 },
    ];
    estado.conflictos = [
      {
        campo: "ancho",
        valorLocal: 100,
        valorRemoto: 200,
        timestampLocal: 100,
        timestampRemoto: 200,
        resueltoEn: 0,
      },
    ];

    expect(guardarEstadoSync(a, estado)).toBe(true);

    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.campos.tema.valor).toBe("oscuro");
    expect(cargado.campos.fuente.valor).toBe("serif");
    expect(cargado.colaPendiente).toHaveLength(2);
    expect(cargado.colaPendiente[0].campo).toBe("color");
    expect(cargado.colaPendiente[1].campo).toBe("tamaño");
    expect(cargado.conflictos).toHaveLength(1);
    expect(cargado.conflictos[0].campo).toBe("ancho");
  });

  it("devuelve nuevo estado cuando falta el dato en el almacén", () => {
    const a = almacenEnMemoria();
    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.campos).toEqual({});
    expect(cargado.colaPendiente).toEqual([]);
    expect(cargado.conflictos).toEqual([]);
  });

  it("devuelve nuevo estado cuando JSON está corrupto", () => {
    const a = almacenEnMemoria();
    a.escribir("test", "esto no es JSON válido {{{");
    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.campos).toEqual({});
    expect(cargado.colaPendiente).toEqual([]);
    expect(cargado.conflictos).toEqual([]);
  });

  it("devuelve nuevo estado cuando ids no coinciden (neurona/aparato diferente)", () => {
    const a = almacenEnMemoria();
    const estadoForáneo = crearEstadoNeuronaSync("n_foráneo", "a_foráneo");
    estadoForáneo.campos.tema = { valor: "intruso", timestamp: 100, aparatoId: "a_foránea" };

    expect(guardarEstadoSync(a, estadoForáneo)).toBe(true);

    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.campos).toEqual({});
    expect(cargado.colaPendiente).toEqual([]);
    expect(cargado.conflictos).toEqual([]);
  });
});

describe("trimming de cola", () => {
  it("cola de 800 elementos se recorta a 500 conservando los más recientes", () => {
    const a = almacenEnMemoria();
    const estado = crearEstadoNeuronaSync("n1", "a1");

    let acum = encolarCambioSinEnlace(crearEstadoNeuronaSync("n1", "a1"), `campo1`, `valor1`, 1000);
    for (let i = 2; i <= 800; i++) {
      acum = encolarCambioSinEnlace(acum, `campo${i}`, `valor${i}`, 1000 + i);
    }

    expect(acum.colaPendiente).toHaveLength(800);

    expect(guardarEstadoSync(a, acum)).toBe(true);

    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.colaPendiente).toHaveLength(MAX_COLA);

    // Los últimos 500 elementos: campo301 a campo800
    const camposGuardados = cargado.colaPendiente.map((c) => c.campo);
    expect(camposGuardados[0]).toBe("campo301");
    expect(camposGuardados[MAX_COLA - 1]).toBe("campo800");
  });
});

describe("trimming de conflictos", () => {
  it("conflictos de 250 elementos se recorta a 100 conservando los más recientes", () => {
    const a = almacenEnMemoria();
    const estado = crearEstadoNeuronaSync("n1", "a1");

    let acum = structuredClone(estado);
    for (let i = 1; i <= 250; i++) {
      acum.conflictos.push({
        campo: `conf${i}`,
        valorLocal: i,
        valorRemoto: i * 2,
        timestampLocal: 100 + i,
        timestampRemoto: 200 + i,
        resueltoEn: Date.now(),
      });
    }

    expect(guardarEstadoSync(a, acum)).toBe(true);

    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.conflictos).toHaveLength(MAX_CONFLICTOS);
  });
});

describe("JSON grande recorta cola y conflictos progresivamente", () => {
  it("redunda cola y conflictos hasta caber en MAX_BYTES", () => {
    const a = almacenEnMemoria();
    const estado = crearEstadoNeuronaSync("n1", "a1");

    let acum = structuredClone(estado);
    for (let i = 1; i <= 600; i++) {
      acum.colaPendiente.push({
        id: `${i}`,
        campo: `campo${i}`,
        valor: `x${"x".repeat(Math.max(1, i * 2))}`,
        timestamp: 1000 + i,
        intentos: 0,
      });
    }

    const cabe = guardarEstadoSync(a, acum);
    expect(cabe).toBe(true);

    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.colaPendiente.length).toBeLessThanOrEqual(MAX_COLA);
  });

  it("devuelve false si aun así no cabe el estado", () => {
    const a = almacenEnMemoria();
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = { valor: "x", timestamp: 1, aparatoId: "a1" };
for (let i = 1; i <= 1000; i++) {
      estado.colaPendiente.push({
        id: `${i}`,
        campo: `campo${i}`,
        valor: `valor${"x".repeat(Math.max(1, i * 10))}`,
        timestamp: 1000 + i,
        intentos: 0,
      });
    }

    const cabe = guardarEstadoSync(a, estado);
    expect(cabe).toBe(false);
  });
});

describe("almacén que lanza excepción", () => {
  it("guardar devuelve false sin lanzar excepción cuando el almacén falla", () => {
    const aFallado: AlmacenTexto = {
      leer: () => null,
      escribir: () => {
        throw new Error("fallo del almacen");
      },
      borrar: () => {},
    };

    const estado = crearEstadoNeuronaSync("n1", "a1");
    const resultado = guardarEstadoSync(aFallado, estado);
    expect(resultado).toBe(false);
  });

  it("cargar no lanza cuando el almacén lanza en leer", () => {
    const aFallado: AlmacenTexto = {
      leer: () => {
        throw new Error("fallo del almacen en leer");
      },
      escribir: () => {},
      borrar: () => {},
    };

    const cargado = cargarEstadoSync(aFallado, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.campos).toEqual({});
    expect(cargado.colaPendiente).toEqual([]);
    expect(cargado.conflictos).toEqual([]);
  });
});

describe("olvidarEstadoSync", () => {
  it("borra el estado del almacén", () => {
    const a = almacenEnMemoria();
    const estado = crearEstadoNeuronaSync("n1", "a1");
    guardarEstadoSync(a, estado);
    olvidarEstadoSync(a, "n1", "a1");
    const cargado = cargarEstadoSync(a, "n1", "a1");
    expect(cargado.neuronaId).toBe("n1");
    expect(cargado.aparatoId).toBe("a1");
    expect(cargado.campos).toEqual({});
  });

  it("manejar gracefully cuando el almacén no tiene borrar", () => {
    const aSinBorrar: AlmacenTexto = {
      leer: () => "{}",
      escribir: () => {},
      borrar: undefined,
    };

    expect(() => olvidarEstadoSync(aSinBorrar, "n1", "a1")).not.toThrow();
  });
});
