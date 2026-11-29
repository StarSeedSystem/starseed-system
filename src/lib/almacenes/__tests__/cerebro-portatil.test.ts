import { describe, it, expect } from "vitest";
import {
  VERSION_PORTABLE,
  exportarCerebroCompleto,
  exportarParte,
  validarEstructuraPortable,
  decidirAcceso,
  puedeEscribir,
  planificarImportacion,
  estadoPartes,
  serializarEstructura,
  parsearEstructura,
  type CargaCifrada,
  type LlavePortable,
  type EstructuraPortable,
} from "../cerebro-portatil";

const llave: LlavePortable = { huella: "sha256-abc", algoritmo: "SHA-256" };
const carga: CargaCifrada = {
  algoritmo: "AES-GCM-256",
  iv: "aXY=",
  authTag: "dGFn",
  datos: "ZGF0b3M=",
  hash: "h123",
};
const entrada = {
  cerebroId: "cerebro-1",
  dueño: "cuenta-1",
  origenNeurona: "neurona-A",
  llave,
  carga,
};
const completo = (): EstructuraPortable =>
  exportarCerebroCompleto({ ...entrada, fechaExportacion: "2026-11-25T10:00:00Z" });

describe("cerebro portátil · constantes", () => {
  it("la versión portable es 1", () => {
    expect(VERSION_PORTABLE).toBe(1);
  });
});

describe("cerebro portátil · exportar", () => {
  it("exporta un cerebro completo con estructura cifrada", () => {
    const e = completo();
    expect(e.modalidad).toBe("cerebro-completo");
    expect(e.partes).toEqual([]);
    expect(e.cifrado).toBe(true);
    expect(e.dueño).toBe("cuenta-1");
    expect(e.fechaExportacion).toBe("2026-11-25T10:00:00Z");
  });

  it("exporta una parte con sus rutas", () => {
    const e = exportarParte({ ...entrada, partes: ["/memorias/soul", "/skills"] });
    expect(e.modalidad).toBe("parte");
    expect(e.partes).toEqual(["/memorias/soul", "/skills"]);
  });

  it("rechaza una parte sin rutas", () => {
    expect(() => exportarParte({ ...entrada, partes: [] })).toThrow(/parte/i);
  });
});

describe("cerebro portátil · validación", () => {
  it("acepta una estructura válida", () => {
    expect(validarEstructuraPortable(completo())).toEqual({ valido: true, errores: [] });
  });

  it("rechaza objetos que no son estructura", () => {
    expect(validarEstructuraPortable(null).valido).toBe(false);
    expect(validarEstructuraPortable("x").valido).toBe(false);
  });

  it("rechaza versión de formato desconocida", () => {
    const r = validarEstructuraPortable({ ...completo(), versionFormato: 99 });
    expect(r.valido).toBe(false);
    expect(r.errores.join(" ")).toMatch(/versión/i);
  });

  it("una parte exige rutas y un completo no las declara", () => {
    const parteVacia = { ...completo(), modalidad: "parte", partes: [] };
    expect(validarEstructuraPortable(parteVacia).valido).toBe(false);
    const completoConPartes = { ...completo(), partes: ["/x"] };
    expect(validarEstructuraPortable(completoConPartes).valido).toBe(false);
  });

  it("exige cifrado AES-GCM y llave con huella", () => {
    expect(validarEstructuraPortable({ ...completo(), cifrado: false }).valido).toBe(false);
    const otraCarga = { ...completo(), carga: { ...carga, algoritmo: "rot13" } };
    expect(validarEstructuraPortable(otraCarga).valido).toBe(false);
    const sinHuella = { ...completo(), llave: { ...llave, huella: "" } };
    expect(validarEstructuraPortable(sinHuella).valido).toBe(false);
  });

  it("rechaza campos de secretos", () => {
    const conSecreto = { ...completo(), password: "no-debe-ir-aqui" };
    const r = validarEstructuraPortable(conSecreto);
    expect(r.valido).toBe(false);
    expect(r.errores.join(" ")).toMatch(/secreto/i);
  });
});

describe("cerebro portátil · desbloqueo del dueño", () => {
  it("el dueño con su llave entra completo y puede escribir", () => {
    const modo = decidirAcceso(completo(), {
      dueñoActual: "cuenta-1",
      huellaLlavePresentada: "sha256-abc",
    });
    expect(modo).toBe("completo");
    expect(puedeEscribir(modo)).toBe(true);
  });

  it("sin llave queda en solo lectura", () => {
    const modo = decidirAcceso(completo(), { dueñoActual: "cuenta-1" });
    expect(modo).toBe("solo-lectura");
    expect(puedeEscribir(modo)).toBe(false);
  });

  it("una llave equivocada no desbloquea", () => {
    const modo = decidirAcceso(completo(), {
      dueñoActual: "cuenta-1",
      huellaLlavePresentada: "sha256-otra",
    });
    expect(modo).toBe("solo-lectura");
  });

  it("quien no es el dueño no desbloquea aunque tenga una llave", () => {
    const modo = decidirAcceso(completo(), {
      dueñoActual: "cuenta-2",
      huellaLlavePresentada: "sha256-abc",
    });
    expect(modo).toBe("solo-lectura");
  });
});

const contexto = {
  esDiscoSistema: false,
  hayConflicto: false,
  borrariaDatos: false,
  confirmacionLocal: false,
  dueñoActual: "cuenta-1",
};

describe("cerebro portátil · planificar importación", () => {
  it("rechaza una estructura inválida", () => {
    const r = planificarImportacion({ ...completo(), versionFormato: 9 }, contexto);
    expect(r.accion).toBe("rechazar");
  });

  it("nunca escribe en el disco del sistema", () => {
    const r = planificarImportacion(completo(), { ...contexto, esDiscoSistema: true });
    expect(r.accion).toBe("rechazar");
    expect(r.motivo).toMatch(/sistema/i);
  });

  it("no borra nada sin confirmación local", () => {
    const r = planificarImportacion(completo(), { ...contexto, borrariaDatos: true });
    expect(r.accion).toBe("pedir-confirmacion");
  });

  it("con confirmación local y conflicto guarda una variación, nunca pisa", () => {
    const r = planificarImportacion(completo(), {
      ...contexto,
      borrariaDatos: true,
      confirmacionLocal: true,
      hayConflicto: true,
    });
    expect(r.accion).toBe("importar-como-variacion");
  });

  it("un conflicto sin borrado también se guarda como variación", () => {
    const r = planificarImportacion(completo(), { ...contexto, hayConflicto: true });
    expect(r.accion).toBe("importar-como-variacion");
  });

  it("sin llave el dueño solo puede montarlo en lectura", () => {
    const r = planificarImportacion(completo(), contexto);
    expect(r.accion).toBe("solo-lectura");
    expect(r.modo).toBe("solo-lectura");
  });

  it("el dueño con llave importa completo", () => {
    const r = planificarImportacion(completo(), {
      ...contexto,
      huellaLlavePresentada: "sha256-abc",
    });
    expect(r.accion).toBe("importar");
    expect(r.modo).toBe("completo");
  });
});

describe("cerebro portátil · partes fuera de línea", () => {
  it("las partes fuera de línea se muestran, no desaparecen", () => {
    const e = exportarParte({ ...entrada, partes: ["/memorias/soul", "/skills"] });
    const estado = estadoPartes(e, ["/skills"]);
    expect(estado).toEqual([
      { ruta: "/memorias/soul", enLinea: false },
      { ruta: "/skills", enLinea: true },
    ]);
  });
});

describe("cerebro portátil · serialización", () => {
  it("serializa y vuelve a parsear la misma estructura", () => {
    const e = completo();
    const r = parsearEstructura(serializarEstructura(e));
    expect(r.ok).toBe(true);
    expect(r.estructura).toEqual(e);
  });

  it("un JSON roto no lanza", () => {
    const r = parsearEstructura("{ no es json");
    expect(r.ok).toBe(false);
    expect(r.error).toBeTruthy();
  });
});
