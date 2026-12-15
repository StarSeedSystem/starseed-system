/**
 * Tests para la sincronía de Edificios (BKL1214).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import { describe, it, expect } from "vitest";
import { fusionarEdificios } from "../sincronia";
import { crearEdificio, agregarPiso, actualizarPiso, validarEdificio } from "../modelo";
import type { Edificio, Piso, PiezaEjecutable, Vinculo } from "../tipos";

function edificioBase(ahora: number): Edificio {
  return crearEdificio({ nombre: "Test", dueno: "maggasukha", ambito: "metagenesis" }, ahora);
}

function pisoConPieza(piso: Piso, pieza: PiezaEjecutable): Piso {
  return { ...piso, piezas: [...piso.piezas, pieza] };
}

function copiarPiso(piso: Piso, overrides: Partial<Piso> = {}): Piso {
  return { ...piso, ...overrides };
}

function copiarPieza(pieza: PiezaEjecutable, overrides: Partial<PiezaEjecutable> = {}): PiezaEjecutable {
  return { ...pieza, ...overrides };
}

function copiarVinculo(vinculo: Vinculo, overrides: Partial<Vinculo> = {}): Vinculo {
  return { ...vinculo, ...overrides };
}

describe("Edificios - Sincronía (fusionarEdificios)", () => {
  it("lanza Error si los edificios tienen ids distintos", () => {
    const e1 = edificioBase(1000);
    const e2 = crearEdificio({ nombre: "Otro", dueno: "maggasukha", ambito: "metagenesis" }, 1000);
    expect(() => fusionarEdificios(e1, e2)).toThrow("No son el mismo edificio.");
  });

  it("fusionar un edificio consigo mismo devuelve lo mismo y 0 conflictos", () => {
    const e = edificioBase(1000);
    const { edificio, conflictos } = fusionarEdificios(e, e);
    expect(edificio.id).toBe(e.id);
    expect(edificio.nombre).toBe(e.nombre);
    expect(conflictos).toHaveLength(0);
    expect(validarEdificio(edificio)).toHaveLength(0);
  });

  it("unión simple sin conflictos: pisos solo en un lado se conservan", () => {
    const base = edificioBase(1000);
    let local = agregarPiso(base, { nombre: "Piso Local", funcion: "contenidos" }, 1001);
    let remoto = agregarPiso(base, { nombre: "Piso Remoto", funcion: "nodos" }, 1002);

    const { edificio, conflictos } = fusionarEdificios(local, remoto);

    expect(conflictos).toHaveLength(0);
    expect(edificio.pisos.map((p) => p.nombre).sort()).toEqual(["Piso Local", "Piso Remoto"]);
    expect(validarEdificio(edificio)).toHaveLength(0);
  });

  it("conflicto de piso editado en ambos lados: gana el más reciente (actualizadoEn)", () => {
    const base = edificioBase(1000);
    const local = agregarPiso(base, { nombre: "Piso Compartido", funcion: "libre", descripcion: "local" }, 1001);
    const pisoId = local.pisos[0].id;

    // Remoto: mismo piso (mismo ID), pero descripción distinta y actualizadoEn posterior
    const remoto = {
      ...base,
      pisos: [copiarPiso(local.pisos[0], { descripcion: "remoto", actualizadoEn: 1002 })],
    };

    const { edificio, conflictos } = fusionarEdificios(local, remoto);

    expect(conflictos).toHaveLength(1);
    expect(conflictos[0].id).toBe(pisoId);
    expect(conflictos[0].tipo).toBe("piso");
    expect(conflictos[0].eligio).toBe("remoto");
    expect(edificio.pisos[0].descripcion).toBe("remoto");
    expect(validarEdificio(edificio)).toHaveLength(0);
  });

  it("empate en fecha (actualizadoEn igual): gana local", () => {
    const base = edificioBase(1000);
    const local = agregarPiso(base, { nombre: "Piso Empate", funcion: "libre", descripcion: "local" }, 1001);
    const pisoId = local.pisos[0].id;

    // Remoto: mismo piso (mismo ID), mismo actualizadoEn, descripción distinta
    const remoto = {
      ...base,
      pisos: [copiarPiso(local.pisos[0], { descripcion: "remoto", actualizadoEn: 1001 })],
    };

    const { edificio, conflictos } = fusionarEdificios(local, remoto);

    expect(conflictos).toHaveLength(1);
    expect(conflictos[0].eligio).toBe("local");
    expect(edificio.pisos[0].descripcion).toBe("local");
  });

  it("piso idéntico en ambos lados (mismo contenido salvo timestamps): sin conflicto", () => {
    const base = edificioBase(1000);
    const local = agregarPiso(base, { nombre: "Igual", funcion: "libre", descripcion: "mismo" }, 1001);
    const pisoId = local.pisos[0].id;

    // Remoto: mismo piso (mismo ID), mismo contenido, timestamp posterior
    const remoto = {
      ...base,
      pisos: [copiarPiso(local.pisos[0], { actualizadoEn: 1002 })],
    };

    const { edificio, conflictos } = fusionarEdificios(local, remoto);

    expect(conflictos).toHaveLength(0);
    expect(edificio.pisos).toHaveLength(1);
    expect(edificio.pisos[0].id).toBe(pisoId);
  });

  it("conflicto de piezas en el mismo piso: gana la más reciente", () => {
    const base = edificioBase(1000);
    const ahora = 1001;

    const local = agregarPiso(base, { nombre: "Piso Con Pieza", funcion: "libre" }, ahora);
    const pisoId = local.pisos[0].id;

    const piezaLocal: PiezaEjecutable = {
      id: "pz-1",
      pisoId,
      nombre: "Bot Local",
      tipo: "bot",
      comando: "local",
      permiso: "privado",
      creadoEn: ahora,
    };
    const localConPieza = actualizarPiso(local, pisoId, { piezas: [piezaLocal] } as any, ahora);

    // Remoto: mismo piso, misma pieza (mismo ID), pero comando distinto y creadoEn posterior
    const piezaRemota = copiarPieza(piezaLocal, { nombre: "Bot Remoto", comando: "remoto", creadoEn: ahora + 1 });
    const remoto = {
      ...base,
      pisos: [copiarPiso(local.pisos[0], { piezas: [piezaRemota], actualizadoEn: ahora + 1 })],
    };

    const { edificio, conflictos } = fusionarEdificios(localConPieza, remoto);

    const conflictosPieza = conflictos.filter((c) => c.tipo === "pieza");
    expect(conflictosPieza).toHaveLength(1);
    expect(conflictosPieza[0].eligio).toBe("remoto");
    const pisoFusionado = edificio.pisos[0];
    expect(pisoFusionado.piezas).toHaveLength(1);
    expect(pisoFusionado.piezas[0].nombre).toBe("Bot Remoto");
    expect(validarEdificio(edificio)).toHaveLength(0);
  });

  it("piezas cuyo piso no existe tras fusionar se descartan", () => {
    const base = edificioBase(1000);
    const ahora = 1001;

    const piezaHuerfana: PiezaEjecutable = {
      id: "pz-huerfana",
      pisoId: "piso-inexistente",
      nombre: "Bot Huérfano",
      tipo: "bot",
      comando: "run",
      permiso: "privado",
      creadoEn: ahora,
    };

    let local = agregarPiso(base, { nombre: "Piso A", funcion: "libre" }, ahora);
    let remoto = agregarPiso(base, { nombre: "Piso B", funcion: "libre" }, ahora + 1);
    remoto = actualizarPiso(remoto, remoto.pisos[0].id, { piezas: [piezaHuerfana] } as any, ahora + 2);

    const { edificio, conflictos } = fusionarEdificios(local, remoto);

    // El piso A gana (solo en local), piso B solo en remoto -> ambos se conservan
    // Pero la pieza apunta a "piso-inexistente" que no existe -> se descarta
    const pisoB = edificio.pisos.find((p) => p.nombre === "Piso B");
    expect(pisoB).toBeDefined();
    expect(pisoB!.piezas).toHaveLength(0);
    expect(validarEdificio(edificio)).toHaveLength(0);
  });

  it("orden determinista por id en pisos y piezas", () => {
    const base = edificioBase(1000);
    let local = agregarPiso(base, { nombre: "Zeta", funcion: "libre" }, 1001);
    const idZeta = local.pisos[0].id;
    local = agregarPiso(local, { nombre: "Alpha", funcion: "libre" }, 1002);
    const idAlpha = local.pisos[1].id;

    let remoto = agregarPiso(base, { nombre: "Beta", funcion: "libre" }, 1001);
    const idBeta = remoto.pisos[0].id;
    remoto = agregarPiso(remoto, { nombre: "Gamma", funcion: "libre" }, 1002);
    const idGamma = remoto.pisos[1].id;

    const { edificio } = fusionarEdificios(local, remoto);
    const ids = edificio.pisos.map((p) => p.id);
    // Deben estar ordenados por id (orden alfabético de los IDs generados)
    expect(ids).toEqual(ids.slice().sort());
  });

  it("no muta los argumentos originales", () => {
    const base = edificioBase(1000);
    let local = agregarPiso(base, { nombre: "Piso L", funcion: "libre" }, 1001);
    let remoto = agregarPiso(base, { nombre: "Piso R", funcion: "libre" }, 1002);

    const localOriginal = JSON.stringify(local);
    const remotoOriginal = JSON.stringify(remoto);

    fusionarEdificios(local, remoto);

    expect(JSON.stringify(local)).toBe(localOriginal);
    expect(JSON.stringify(remoto)).toBe(remotoOriginal);
  });

  it("conserva vínculos de ambos lados (unión por id)", () => {
    const base = edificioBase(1000);
    let local = agregarPiso(base, { nombre: "Piso A", funcion: "libre" }, 1001);
    let remoto = agregarPiso(base, { nombre: "Piso B", funcion: "libre" }, 1002);

    const idA = local.pisos[0].id;
    const idB = remoto.pisos[0].id;

    local = {
      ...local,
      vinculos: [
        ...local.vinculos,
        { id: "vinc-local", tipo: "sincroniza" as const, origen: { tipo: "piso" as const, id: idA }, destino: { tipo: "piso" as const, id: idB }, creadoEn: 1003 },
      ],
    };
    remoto = {
      ...remoto,
      vinculos: [
        ...remoto.vinculos,
        { id: "vinc-remoto", tipo: "contiene" as const, origen: { tipo: "piso" as const, id: idB }, destino: { tipo: "piso" as const, id: idA }, creadoEn: 1004 },
      ],
    };

    const { edificio, conflictos } = fusionarEdificios(local, remoto);

    expect(conflictos).toHaveLength(0);
    expect(edificio.vinculos.map((v) => v.id).sort()).toEqual(["vinc-local", "vinc-remoto"]);
    expect(validarEdificio(edificio)).toHaveLength(0);
  });

  it("conflicto de vínculo con mismo id: gana el local en empate", () => {
    const base = edificioBase(1000);
    let local = agregarPiso(base, { nombre: "Piso A", funcion: "libre" }, 1001);
    let remoto = agregarPiso(base, { nombre: "Piso B", funcion: "libre" }, 1002);

    const idA = local.pisos[0].id;
    const idB = remoto.pisos[0].id;

    const vinculoLocal: Vinculo = { id: "vinc-compartido", tipo: "sincroniza", origen: { tipo: "piso", id: idA }, destino: { tipo: "piso", id: idB }, creadoEn: 1003 };
    const vinculoRemoto: Vinculo = { id: "vinc-compartido", tipo: "contiene", origen: { tipo: "piso", id: idB }, destino: { tipo: "piso", id: idA }, creadoEn: 1004 };

    local = { ...local, vinculos: [...local.vinculos, vinculoLocal] };
    remoto = { ...remoto, vinculos: [...remoto.vinculos, vinculoRemoto] };

    const { edificio, conflictos } = fusionarEdificios(local, remoto);

    // Los vínculos no generan conflictos registrados, pero el local gana por empate en lógica de fusión
    expect(edificio.vinculos.find((v) => v.id === "vinc-compartido")?.tipo).toBe("sincroniza");
    expect(conflictos.filter((c) => c.tipo === "piso" || c.tipo === "pieza")).toHaveLength(0);
    expect(validarEdificio(edificio)).toHaveLength(0);
  });
});
