/**
 * Sobre de sincronía de neurona: creación, validación, aplicación y convergencia.
 */
import { describe, it, expect } from "vitest";
import {
  crearSobre,
  leerSobre,
  aplicarSobre,
  camposCambiadosDesde,
  type SobreSync,
  type EstadoNeuronaSync,
  type RegistroCampoSync,
  fusionarCamposNeurona,
} from "../sincronia-neurona-sobre";
import {
  CAMPOS_PROPIOS_APARATO,
  crearEstadoNeuronaSync,
} from "../sincronia-neurona";

function campo(valor: unknown, timestamp: number, aparatoId: string): RegistroCampoSync {
  return { valor, timestamp, aparatoId };
}

describe("crearSobre", () => {
  it("crea un sobre con versión, tipo, neurona, aparato, timestamp y campos", () => {
    const estado = crearEstadoNeuronaSync("neurona-1", "aparato-A");
    estado.campos.tema = campo("oscuro", 1000, "aparato-A");
    estado.campos.idioma = campo("es", 2000, "aparato-A");

    const sobre = crearSobre(estado);

    expect(sobre.v).toBe(1);
    expect(sobre.k).toBe("neurona-sync");
    expect(sobre.neurona).toBe("neurona-1");
    expect(sobre.de).toBe("aparato-A");
    expect(typeof sobre.t).toBe("number");
    expect(sobre.campos.tema).toEqual(campo("oscuro", 1000, "aparato-A"));
    expect(sobre.campos.idioma).toEqual(campo("es", 2000, "aparato-A"));
  });

  it("no incluye campos propios del aparato (CAMPOS_PROPIOS_APARATO)", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("oscuro", 1000, "a1");
    estado.campos.huella = campo("abc123", 2000, "a1");
    estado.campos.claveControl = campo("secret", 3000, "a1");
    estado.campos.permisosSistema = campo("admin", 4000, "a1");
    estado.campos.dispositivoId = campo("dev-1", 5000, "a1");
    estado.campos.aparatoId = campo("a1", 6000, "a1");

    const sobre = crearSobre(estado);

    expect(sobre.campos.tema).toBeDefined();
    expect(sobre.campos.huella).toBeUndefined();
    expect(sobre.campos.claveControl).toBeUndefined();
    expect(sobre.campos.permisosSistema).toBeUndefined();
    expect(sobre.campos.dispositivoId).toBeUndefined();
    expect(sobre.campos.aparatoId).toBeUndefined();
  });

  it("respeta el filtro 'solo' para incluir solo ciertos campos", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("oscuro", 1000, "a1");
    estado.campos.idioma = campo("es", 2000, "a1");
    estado.campos.fuente = campo("serif", 3000, "a1");

    const sobre = crearSobre(estado, ["tema", "fuente"]);

    expect(sobre.campos.tema).toBeDefined();
    expect(sobre.campos.fuente).toBeDefined();
    expect(sobre.campos.idioma).toBeUndefined();
  });

  it("limita a 200 campos máximo", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    for (let i = 0; i < 250; i++) {
      estado.campos[`campo${i}`] = campo(`valor${i}`, 1000 + i, "a1");
    }

    const sobre = crearSobre(estado);

    expect(Object.keys(sobre.campos).length).toBe(200);
  });

  it("omite campos con valores no serializables por JSON", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.normal = campo("texto", 1000, "a1");
    estado.campos.circular = campo({ a: 1 } as any, 2000, "a1");
    (estado.campos.circular.valor as any).self = estado.campos.circular.valor;
    estado.campos.funcion = campo(() => "hola", 3000, "a1");
    estado.campos.simbolo = campo(Symbol("test"), 4000, "a1");
    estado.campos.indefinido = campo(undefined, 5000, "a1");

    const sobre = crearSobre(estado);

    expect(sobre.campos.normal).toBeDefined();
    expect(sobre.campos.circular).toBeUndefined();
    expect(sobre.campos.funcion).toBeUndefined();
    expect(sobre.campos.simbolo).toBeUndefined();
    expect(sobre.campos.indefinido).toBeUndefined();
  });

  it("usa el timestamp proporcionado en 'ahora'", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("oscuro", 1000, "a1");

    const sobre = crearSobre(estado, undefined, 999999);

    expect(sobre.t).toBe(999999);
  });
});

describe("leerSobre", () => {
  it("valida y devuelve un sobre correcto", () => {
    const sobreValido: SobreSync = {
      v: 1,
      k: "neurona-sync",
      neurona: "n1",
      de: "a1",
      t: 1000,
      campos: { tema: campo("oscuro", 1000, "a1") },
    };

    const resultado = leerSobre(sobreValido);

    expect(resultado).not.toBeNull();
    expect(resultado).toEqual(sobreValido);
  });

  it("rechaza si no es un objeto", () => {
    expect(leerSobre(null)).toBeNull();
    expect(leerSobre("texto")).toBeNull();
    expect(leerSobre(123)).toBeNull();
    expect(leerSobre(undefined)).toBeNull();
  });

  it("rechaza versión distinta de 1", () => {
    const sobre = {
      v: 2,
      k: "neurona-sync",
      neurona: "n1",
      de: "a1",
      t: 1000,
      campos: {},
    };
    expect(leerSobre(sobre)).toBeNull();
  });

  it("rechaza tipo distinto de 'neurona-sync'", () => {
    const sobre = {
      v: 1,
      k: "otro-tipo",
      neurona: "n1",
      de: "a1",
      t: 1000,
      campos: {},
    };
    expect(leerSobre(sobre)).toBeNull();
  });

  it("rechaza neurona no string o muy larga", () => {
    const base = { v: 1, k: "neurona-sync", de: "a1", t: 1000, campos: {} };
    expect(leerSobre({ ...base, neurona: 123 })).toBeNull();
    expect(leerSobre({ ...base, neurona: "a".repeat(121) })).toBeNull();
  });

  it("rechaza de no string o muy largo", () => {
    const base = { v: 1, k: "neurona-sync", neurona: "n1", t: 1000, campos: {} };
    expect(leerSobre({ ...base, de: 123 })).toBeNull();
    expect(leerSobre({ ...base, de: "a".repeat(121) })).toBeNull();
  });

  it("rechaza timestamp no finito", () => {
    const base = { v: 1, k: "neurona-sync", neurona: "n1", de: "a1", campos: {} };
    expect(leerSobre({ ...base, t: NaN })).toBeNull();
    expect(leerSobre({ ...base, t: Infinity })).toBeNull();
    expect(leerSobre({ ...base, t: "1000" })).toBeNull();
  });

  it("rechaza más de 200 campos", () => {
    const campos: Record<string, RegistroCampoSync> = {};
    for (let i = 0; i < 201; i++) {
      campos[`c${i}`] = campo(i, 1000, "a1");
    }
    const sobre = { v: 1, k: "neurona-sync", neurona: "n1", de: "a1", t: 1000, campos };
    expect(leerSobre(sobre)).toBeNull();
  });

  it("rechaza claves peligrosas (__proto__, constructor, prototype)", () => {
    const base = { v: 1, k: "neurona-sync", neurona: "n1", de: "a1", t: 1000, campos: {} };
    expect(leerSobre({ ...base, campos: { __proto__: campo(1, 1000, "a1") } })).toBeNull();
    expect(leerSobre({ ...base, campos: { constructor: campo(1, 1000, "a1") } })).toBeNull();
    expect(leerSobre({ ...base, campos: { prototype: campo(1, 1000, "a1") } })).toBeNull();
  });

    it("rechaza campos con clave no string o muy larga", () => {
    const base = { v: 1, k: "neurona-sync", neurona: "n1", de: "a1", t: 1000, campos: {} };
    const claveLarga = "a".repeat(121);
    expect(leerSobre({ ...base, campos: { [claveLarga]: campo(1, 1000, "a1") } })).toBeNull();
    expect(leerSobre({ ...base, campos: { 123: campo(1, 1000, "a1") } })).toBeNull();
  });

  it("rechaza registros inválidos (faltan valor, timestamp no finito, aparatoId no string)", () => {
    const base = { v: 1, k: "neurona-sync", neurona: "n1", de: "a1", t: 1000, campos: {} };
    expect(leerSobre({ ...base, campos: { c1: { timestamp: 1000, aparatoId: "a1" } } })).toBeNull();
    expect(leerSobre({ ...base, campos: { c1: { valor: 1, timestamp: NaN, aparatoId: "a1" } } })).toBeNull();
    expect(leerSobre({ ...base, campos: { c1: { valor: 1, timestamp: 1000, aparatoId: 123 } } })).toBeNull();
    expect(leerSobre({ ...base, campos: { c1: { valor: 1, timestamp: 1000, aparatoId: "a".repeat(121) } } })).toBeNull();
  });

  it("rechaza valores no serializables en los registros", () => {
    const base = { v: 1, k: "neurona-sync", neurona: "n1", de: "a1", t: 1000, campos: {} };
    const circular: any = { a: 1 };
    circular.self = circular;
    expect(leerSobre({ ...base, campos: { c1: { valor: circular, timestamp: 1000, aparatoId: "a1" } } })).toBeNull();
  });
});

describe("aplicarSobre", () => {
  it("rechaza sobre de otra neurona (devuelve estado sin cambios)", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("claro", 100, "a1");

    const sobre: SobreSync = {
      v: 1,
      k: "neurona-sync",
      neurona: "n2",
      de: "a2",
      t: 200,
      campos: { tema: campo("oscuro", 200, "a2") },
    };

    const resultado = aplicarSobre(estado, sobre);

    expect(resultado.estado).toBe(estado);
    expect(resultado.aplicados).toEqual([]);
    expect(resultado.conflictos).toEqual([]);
  });

  it("rechaza sobre del mismo aparato (eco, devuelve estado sin cambios)", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("claro", 100, "a1");

    const sobre: SobreSync = {
      v: 1,
      k: "neurona-sync",
      neurona: "n1",
      de: "a1",
      t: 200,
      campos: { tema: campo("oscuro", 200, "a1") },
    };

    const resultado = aplicarSobre(estado, sobre);

    expect(resultado.estado).toBe(estado);
    expect(resultado.aplicados).toEqual([]);
    expect(resultado.conflictos).toEqual([]);
  });

  it("fusiona campos remotos más recientes y devuelve aplicados", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("claro", 100, "a1");
    estado.campos.idioma = campo("en", 50, "a1");

    const sobre: SobreSync = {
      v: 1,
      k: "neurona-sync",
      neurona: "n1",
      de: "a2",
      t: 200,
      campos: { tema: campo("oscuro", 200, "a2"), idioma: campo("es", 150, "a2") },
    };

    const resultado = aplicarSobre(estado, sobre);

    expect(resultado.estado.campos.tema.valor).toBe("oscuro");
    expect(resultado.estado.campos.idioma.valor).toBe("es");
    expect(resultado.aplicados).toContain("tema");
    expect(resultado.aplicados).toContain("idioma");
  });

  it("no pisa campos locales más recientes", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("claro", 300, "a1");

    const sobre: SobreSync = {
      v: 1,
      k: "neurona-sync",
      neurona: "n1",
      de: "a2",
      t: 200,
      campos: { tema: campo("oscuro", 200, "a2") },
    };

    const resultado = aplicarSobre(estado, sobre);

    expect(resultado.estado.campos.tema.valor).toBe("claro");
    expect(resultado.aplicados).not.toContain("tema");
  });

  it("registra conflictos nuevos cuando timestamps son iguales y aparatos distintos", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("claro", 100, "a1");

    const sobre: SobreSync = {
      v: 1,
      k: "neurona-sync",
      neurona: "n1",
      de: "a2",
      t: 200,
      campos: { tema: campo("oscuro", 100, "a2") },
    };

    const resultado = aplicarSobre(estado, sobre);

    expect(resultado.conflictos).toContain("tema");
    expect(resultado.estado.conflictos).toHaveLength(1);
  });

  it("aplicar el mismo sobre dos veces es idempotente", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.tema = campo("claro", 100, "a1");

    const sobre: SobreSync = {
      v: 1,
      k: "neurona-sync",
      neurona: "n1",
      de: "a2",
      t: 200,
      campos: { tema: campo("oscuro", 200, "a2") },
    };

    const r1 = aplicarSobre(estado, sobre);
    const r2 = aplicarSobre(r1.estado, sobre);

    expect(r2.estado.campos.tema.valor).toBe("oscuro");
    expect(r2.aplicados).toEqual([]);
    expect(r2.conflictos).toEqual([]);
    expect(r2.estado).toEqual(r1.estado);
  });
});

describe("convergencia: dos aparatos intercambiando sobres", () => {
  it("tres campos con timestamps cruzados convergen al mismo estado final", () => {
    const estadoA = crearEstadoNeuronaSync("neurona-X", "aparato-A");
    const estadoB = crearEstadoNeuronaSync("neurona-X", "aparato-B");

    estadoA.campos.campo1 = campo("A1", 100, "aparato-A");
    estadoA.campos.campo2 = campo("A2", 200, "aparato-A");
    estadoA.campos.campo3 = campo("A3", 300, "aparato-A");

    estadoB.campos.campo1 = campo("B1", 150, "aparato-B");
    estadoB.campos.campo2 = campo("B2", 250, "aparato-B");
    estadoB.campos.campo3 = campo("B3", 350, "aparato-B");

    const sobreA = crearSobre(estadoA);
    const sobreB = crearSobre(estadoB);

    const rA1 = aplicarSobre(estadoA, sobreB);
    const rB1 = aplicarSobre(estadoB, sobreA);

    const sobreA2 = crearSobre(rA1.estado);
    const sobreB2 = crearSobre(rB1.estado);

    const rA2 = aplicarSobre(rA1.estado, sobreB2);
    const rB2 = aplicarSobre(rB1.estado, sobreA2);

    expect(rA2.estado.campos.campo1.valor).toBe(rB2.estado.campos.campo1.valor);
    expect(rA2.estado.campos.campo2.valor).toBe(rB2.estado.campos.campo2.valor);
    expect(rA2.estado.campos.campo3.valor).toBe(rB2.estado.campos.campo3.valor);

    expect(rA2.estado.campos.campo1.valor).toBe("B1");
    expect(rA2.estado.campos.campo2.valor).toBe("B2");
    expect(rA2.estado.campos.campo3.valor).toBe("B3");
  });
});

describe("camposCambiadosDesde", () => {
  it("devuelve campos con timestamp posterior al dado", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    estado.campos.antiguo = campo("viejo", 100, "a1");
    estado.campos.reciente = campo("nuevo", 500, "a1");
    estado.campos.muyReciente = campo("muy nuevo", 1000, "a1");

    expect(camposCambiadosDesde(estado, 0)).toEqual(["antiguo", "reciente", "muyReciente"]);
    expect(camposCambiadosDesde(estado, 200)).toEqual(["reciente", "muyReciente"]);
    expect(camposCambiadosDesde(estado, 600)).toEqual(["muyReciente"]);
    expect(camposCambiadosDesde(estado, 2000)).toEqual([]);
  });

  it("devuelve array vacío si no hay campos", () => {
    const estado = crearEstadoNeuronaSync("n1", "a1");
    expect(camposCambiadosDesde(estado, 0)).toEqual([]);
  });
});