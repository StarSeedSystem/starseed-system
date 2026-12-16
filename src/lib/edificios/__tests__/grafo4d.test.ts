/**
 * Tests para grafo4d — Grafo 4D de un Edificio (EDF1214A / BKL1214).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import { describe, it, expect } from "vitest";
import { grafoDeEdificio } from "../grafo4d";
import {
  crearEdificio,
  agregarPiso,
  agregarVinculo,
  actualizarPiso,
  type Edificio,
  type Piso,
} from "../modelo";
import { crearGrafo, type Grafo4D, type Nodo } from "@/lib/ramas4d/modelo";

function pisoConPieza(edificio: Edificio, nombrePiso: string, nombrePieza: string): Edificio {
  let edf = agregarPiso(edificio, { nombre: nombrePiso, funcion: "operaciones" });
  const pisoId = edf.pisos.find((p) => p.nombre === nombrePiso)!.id;
  edf = actualizarPiso(edf, pisoId, {
    piezas: [{ id: `pieza-${nombrePieza}`, pisoId, nombre: nombrePieza, tipo: "programa", comando: "run", permiso: "privado", creadoEn: Date.now() }],
  });
  return edf;
}

describe("grafoDeEdificio - Grafo 4D de Edificio", () => {
  it("edificio vacío: solo nodo raíz", () => {
    const edf = crearEdificio({ nombre: "Vacío", dueno: "maggasukha", ambito: "metagenesis" });
    const grafo = grafoDeEdificio(edf);

    expect(grafo.nodos.size).toBe(1);
    const raiz = grafo.nodos.get(`ed:${edf.id}`);
    expect(raiz).toBeDefined();
    expect(raiz!.titulo).toBe("Vacío");
    expect(grafo.aristas).toHaveLength(0);
  });

  it("edificio con 2 pisos: raíz + 2 nodos piso + 2 aristas 'contiene'", () => {
    let edf = crearEdificio({ nombre: "Dos Pisos", dueno: "maggasukha", ambito: "metagenesis" });
    edf = agregarPiso(edf, { nombre: "Planta Baja", funcion: "contenidos" });
    edf = agregarPiso(edf, { nombre: "Primer Piso", funcion: "nodos" });

    const grafo = grafoDeEdificio(edf);

    expect(grafo.nodos.size).toBe(3); // raíz + 2 pisos
    expect(grafo.aristas).toHaveLength(2);

    const raiz = grafo.nodos.get(`ed:${edf.id}`);
    expect(raiz).toBeDefined();

    const pisoIds = edf.pisos.map((p) => `piso:${p.id}`);
    for (const pid of pisoIds) {
      const nodo = grafo.nodos.get(pid);
      expect(nodo).toBeDefined();
      // Arista desde raíz al piso
      const arista = grafo.aristas.find((a) => a.de === raiz!.id && a.a === pid && a.tipo === "contiene");
      expect(arista).toBeDefined();
    }
  });

  it("edificio con 2 pisos, 3 piezas y 1 vínculo: 6 nodos y aristas esperadas", () => {
    let edf = crearEdificio({ nombre: "Completo", dueno: "maggasukha", ambito: "metagenesis" });
    edf = agregarPiso(edf, { nombre: "Piso A", funcion: "operaciones" });
    edf = agregarPiso(edf, { nombre: "Piso B", funcion: "desarrollo" });

    const pisoA = edf.pisos.find((p) => p.nombre === "Piso A")!;
    const pisoB = edf.pisos.find((p) => p.nombre === "Piso B")!;

    // Añadir 3 piezas (2 en A, 1 en B)
    edf = actualizarPiso(edf, pisoA.id, {
      piezas: [
        { id: "pz1", pisoId: pisoA.id, nombre: "Bot Alpha", tipo: "bot", comando: "alpha", permiso: "privado", creadoEn: Date.now() },
        { id: "pz2", pisoId: pisoA.id, nombre: "Agente Beta", tipo: "agente", comando: "beta", permiso: "privado", creadoEn: Date.now() },
      ],
    });
    edf = actualizarPiso(edf, pisoB.id, {
      piezas: [
        { id: "pz3", pisoId: pisoB.id, nombre: "Programa Gamma", tipo: "programa", comando: "gamma", permiso: "privado", creadoEn: Date.now() },
      ],
    });

    // Vínculo entre pisos
    edf = agregarVinculo(edf, {
      tipo: "sincroniza",
      origen: { tipo: "piso", id: pisoA.id },
      destino: { tipo: "piso", id: pisoB.id },
    });

    const grafo = grafoDeEdificio(edf);

    // 1 raíz + 2 pisos + 3 piezas = 6 nodos
    expect(grafo.nodos.size).toBe(6);
    // 2 aristas raíz→piso + 2 aristas piso→pieza (A) + 1 arista piso→pieza (B) + 1 arista vínculo = 6 aristas
    expect(grafo.aristas).toHaveLength(6);

    // Verificar nodos de piezas
    expect(grafo.nodos.has("pieza:pz1")).toBe(true);
    expect(grafo.nodos.has("pieza:pz2")).toBe(true);
    expect(grafo.nodos.has("pieza:pz3")).toBe(true);

    // Verificar aristas piso→pieza
    const aristasPisoAPieza = grafo.aristas.filter((a) => a.de === `piso:${pisoA.id}` && a.tipo === "contiene");
    expect(aristasPisoAPieza).toHaveLength(2);

    const aristasPisoBPieza = grafo.aristas.filter((a) => a.de === `piso:${pisoB.id}` && a.tipo === "contiene");
    expect(aristasPisoBPieza).toHaveLength(1);

    // Verificar arista de vínculo entre pisos
    const aristaVinculo = grafo.aristas.find(
      (a) => a.de === `piso:${pisoA.id}` && a.a === `piso:${pisoB.id}` && a.tipo === "sincroniza"
    );
    expect(aristaVinculo).toBeDefined();
  });

  it("ignora vínculos con pisos inexistentes (rotos)", () => {
    let edf = crearEdificio({ nombre: "Vínculo Roto", dueno: "maggasukha", ambito: "metagenesis" });
    edf = agregarPiso(edf, { nombre: "Piso Existente" });
    const pisoExistente = edf.pisos[0].id;

    // Vínculo a piso inexistente
    edf = agregarVinculo(edf, {
      tipo: "contiene",
      origen: { tipo: "piso", id: pisoExistente },
      destino: { tipo: "piso", id: "piso-inexistente" },
    });

    const grafo = grafoDeEdificio(edf);

    // Solo raíz + 1 piso = 2 nodos, 1 arista (raíz→piso)
    expect(grafo.nodos.size).toBe(2);
    expect(grafo.aristas).toHaveLength(1);
    // No debe haber arista del vínculo roto
    const aristaRota = grafo.aristas.find((a) => a.a === "piso:piso-inexistente");
    expect(aristaRota).toBeUndefined();
  });

  it("es determinista: dos llamadas con mismo edificio producen mismo grafo", () => {
    let edf = crearEdificio({ nombre: "Determinista", dueno: "maggasukha", ambito: "metagenesis", creadoEn: 1000, actualizadoEn: 1000 });
    edf = agregarPiso(edf, { nombre: "Piso 1", creadoEn: 1001, actualizadoEn: 1001 });
    edf = agregarPiso(edf, { nombre: "Piso 2", creadoEn: 1002, actualizadoEn: 1002 });

    const grafo1 = grafoDeEdificio(edf);
    const grafo2 = grafoDeEdificio(edf);

    // Mismos nodos
    expect(grafo1.nodos.size).toBe(grafo2.nodos.size);
    for (const [id, nodo] of grafo1.nodos) {
      const nodo2 = grafo2.nodos.get(id);
      expect(nodo2).toBeDefined();
      expect(nodo2).toEqual(nodo);
    }

    // Mismas aristas (orden puede variar, comparamos conjuntos)
    const aristas1 = grafo1.aristas.map((a) => `${a.de}->${a.a}:${a.tipo}`).sort();
    const aristas2 = grafo2.aristas.map((a) => `${a.de}->${a.a}:${a.tipo}`).sort();
    expect(aristas1).toEqual(aristas2);
  });

  it("trunca títulos a 40 caracteres", () => {
    const nombreLargo = "Este es un nombre de piso extremadamente largo que supera los cuarenta caracteres";
    let edf = crearEdificio({ nombre: "Test Truncado", dueno: "maggasukha", ambito: "metagenesis" });
    edf = agregarPiso(edf, { nombre: nombreLargo });

    const grafo = grafoDeEdificio(edf);
    const nodoPiso = grafo.nodos.get(`piso:${edf.pisos[0].id}`);

    expect(nodoPiso).toBeDefined();
    expect(nodoPiso!.titulo.length).toBeLessThanOrEqual(40);
    expect(nodoPiso!.titulo).toBe(nombreLargo.slice(0, 40));
  });

  it("prefijos de IDs sin colisiones: ed:, piso:, pieza:", () => {
    let edf = crearEdificio({ nombre: "Prefijos", dueno: "maggasukha", ambito: "metagenesis" });
    edf = agregarPiso(edf, { nombre: "Piso Test" });
    const pisoId = edf.pisos[0].id;

    edf = actualizarPiso(edf, pisoId, {
      piezas: [{ id: "ed:algo", pisoId, nombre: "Pieza", tipo: "programa", comando: "x", permiso: "privado", creadoEn: Date.now() }],
    });

    const grafo = grafoDeEdificio(edf);

    // Raíz debe tener prefijo ed:
    expect(grafo.nodos.has(`ed:${edf.id}`)).toBe(true);
    // Piso debe tener prefijo piso:
    expect(grafo.nodos.has(`piso:${pisoId}`)).toBe(true);
    // Pieza debe tener prefijo pieza: (aunque su id original empiece con ed:)
    expect(grafo.nodos.has("pieza:ed:algo")).toBe(true);
    // No debe haber colisión con la raíz
    expect(grafo.nodos.get(`ed:${edf.id}`)?.titulo).toBe("Prefijos");
  });
});