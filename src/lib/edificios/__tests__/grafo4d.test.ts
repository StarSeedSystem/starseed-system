/**
 * Tests para grafo4d — Grafo 4D de un edificio (EDF1214A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import { describe, it, expect } from "vitest";
import { grafoDeEdificio } from "../grafo4d";
import {
  crearEdificio,
  agregarPiso,
  agregarVinculo,
  actualizarPiso,
} from "../modelo";
import type { Edificio, PiezaEjecutable } from "../tipos";
import { crearGrafo, anadirNodo, anadirArista, type Grafo4D, type Nodo } from "@/lib/ramas4d/modelo";

function crearEdificioConDatos(): Edificio {
  let edf = crearEdificio({
    nombre: "Torre Central",
    dueno: "maggasukha",
    ambito: "metagenesis",
    descripcion: "Edificio de prueba para grafo 4D",
  });

  // Piso 1: Dirección
  edf = agregarPiso(edf, {
    nombre: "Dirección",
    funcion: "operaciones",
    descripcion: "Sala de mando central",
  });
  const piso1Id = edf.pisos[0].id;

  // Piso 2: Desarrollo
  edf = agregarPiso(edf, {
    nombre: "Desarrollo",
    funcion: "desarrollo",
    descripcion: "Planta de ingeniería",
  });
  const piso2Id = edf.pisos[1].id;

  // Añadir 3 piezas ejecutables: 2 en piso 1, 1 en piso 2
  const pieza1: PiezaEjecutable = {
    id: "pz-1",
    pisoId: piso1Id,
    nombre: "Bot de bienvenida",
    tipo: "bot",
    comando: "welcome",
    permiso: "privado",
    creadoEn: Date.now(),
  };
  const pieza2: PiezaEjecutable = {
    id: "pz-2",
    pisoId: piso1Id,
    nombre: "Agente de métricas",
    tipo: "agente",
    comando: "metrics",
    permiso: "privado",
    creadoEn: Date.now(),
  };
  const pieza3: PiezaEjecutable = {
    id: "pz-3",
    pisoId: piso2Id,
    nombre: "Programa de build",
    tipo: "programa",
    comando: "build",
    permiso: "privado",
    creadoEn: Date.now(),
  };

  edf = actualizarPiso(edf, piso1Id, { piezas: [pieza1, pieza2] });
  edf = actualizarPiso(edf, piso2Id, { piezas: [pieza3] });

  // Añadir 1 vínculo entre pisos
  edf = agregarVinculo(edf, {
    tipo: "sincroniza",
    origen: { tipo: "piso", id: piso1Id },
    destino: { tipo: "piso", id: piso2Id },
  });

  return edf;
}

describe("Edificios - Grafo 4D (grafoDeEdificio)", () => {
  it("crea un grafo con 6 nodos (1 raíz + 2 pisos + 3 piezas) y aristas esperadas", () => {
    const edf = crearEdificioConDatos();
    const grafo = grafoDeEdificio(edf);

    // Verificar nodos: 1 edificio + 2 pisos + 3 piezas = 6
    expect(grafo.nodos.size).toBe(6);

    // Verificar que existe el nodo raíz del edificio
    const nodoRaiz = grafo.nodos.get(`ed:${edf.id}`);
    expect(nodoRaiz).toBeDefined();
    expect(nodoRaiz?.titulo).toBe(edf.nombre);
    expect(nodoRaiz?.tipo).toBe("entidad");

    // Verificar nodos de pisos (prefijo piso:)
    const nodosPiso = [...grafo.nodos.values()].filter((n) => n.id.startsWith("piso:"));
    expect(nodosPiso).toHaveLength(2);

    // Verificar nodos de piezas (prefijo pieza:)
    const nodosPieza = [...grafo.nodos.values()].filter((n) => n.id.startsWith("pieza:"));
    expect(nodosPieza).toHaveLength(3);

    // Verificar aristas: 2 (raíz→piso) + 3 (piso→pieza) + 1 (vínculo piso-piso) = 6
    expect(grafo.aristas).toHaveLength(6);

    // Aristas raíz → pisos (tipo "contiene")
    const aristasRaizPisos = grafo.aristas.filter(
      (a) => a.de === `ed:${edf.id}` && a.tipo === "contiene"
    );
    expect(aristasRaizPisos).toHaveLength(2);

    // Aristas piso → piezas (tipo "contiene")
    const aristasPisosPiezas = grafo.aristas.filter((a) => a.tipo === "contiene" && a.de.startsWith("piso:"));
    expect(aristasPisosPiezas).toHaveLength(3);

    // Arista de vínculo entre pisos (tipo "sincroniza")
    const aristasVinculo = grafo.aristas.filter((a) => a.tipo === "sincroniza");
    expect(aristasVinculo).toHaveLength(1);
    expect(aristasVinculo[0].de).toStartWith("piso:");
    expect(aristasVinculo[0].a).toStartWith("piso:");
  });

  it("ignora vínculos que apuntan a pisos inexistentes", () => {
    let edf = crearEdificio({
      nombre: "Edificio Roto",
      dueno: "maggasukha",
      ambito: "libre",
    });

    edf = agregarPiso(edf, { nombre: "Piso A" });
    const pisoAId = edf.pisos[0].id;

    // Vínculo a piso inexistente
    edf = agregarVinculo(edf, {
      tipo: "alimenta",
      origen: { tipo: "piso", id: pisoAId },
      destino: { tipo: "piso", id: "piso-inexistente-123" },
    });

    const grafo = grafoDeEdificio(edf);

    // Solo debería haber: 1 raíz + 1 piso = 2 nodos
    expect(grafo.nodos.size).toBe(2);
    // Solo arista raíz → piso (no hay arista para el vínculo roto)
    expect(grafo.aristas).toHaveLength(1);
    expect(grafo.aristas[0].tipo).toBe("contiene");
  });

  it("es determinista: dos llamadas con el mismo edificio dan el mismo grafo", () => {
    const edf = crearEdificioConDatos();

    const grafo1 = grafoDeEdificio(edf);
    const grafo2 = grafoDeEdificio(edf);

    // Mismos nodos
    expect(grafo1.nodos.size).toBe(grafo2.nodos.size);
    for (const [id, nodo] of grafo1.nodos) {
      const nodo2 = grafo2.nodos.get(id);
      expect(nodo2).toBeDefined();
      expect(nodo2?.id).toBe(nodo.id);
      expect(nodo2?.titulo).toBe(nodo.titulo);
      expect(nodo2?.tipo).toBe(nodo.tipo);
      expect(nodo2?.ref).toBe(nodo.ref);
    }

    // Mismas aristas (mismo orden y contenido)
    expect(grafo1.aristas).toHaveLength(grafo2.aristas.length);
    for (let i = 0; i < grafo1.aristas.length; i++) {
      const a1 = grafo1.aristas[i];
      const a2 = grafo2.aristas[i];
      expect(a2.de).toBe(a1.de);
      expect(a2.a).toBe(a1.a);
      expect(a2.tipo).toBe(a1.tipo);
      expect(a2.intensidad).toBe(a1.intensidad);
    }
  });

  it("edificio vacío solo tiene la raíz", () => {
    const edf = crearEdificio({
      nombre: "Edificio Vacío",
      dueno: "maggasukha",
      ambito: "genesis",
    });

    const grafo = grafoDeEdificio(edf);

    expect(grafo.nodos.size).toBe(1);
    const nodoRaiz = grafo.nodos.get(`ed:${edf.id}`);
    expect(nodoRaiz).toBeDefined();
    expect(nodoRaiz?.titulo).toBe("Edificio Vacío");
    expect(grafo.aristas).toHaveLength(0);
  });

  it("trunca etiquetas a 40 caracteres", () => {
    let edf = crearEdificio({
      nombre: "E".repeat(50), // Nombre muy largo
      dueno: "maggasukha",
      ambito: "libre",
    });

    edf = agregarPiso(edf, {
      nombre: "P".repeat(50), // Nombre de piso muy largo
    });
    const pisoId = edf.pisos[0].id;

    const pieza: PiezaEjecutable = {
      id: "pz-long",
      pisoId,
      nombre: "X".repeat(50), // Nombre de pieza muy largo
      tipo: "comando",
      comando: "test",
      permiso: "privado",
      creadoEn: Date.now(),
    };
    edf = actualizarPiso(edf, pisoId, { piezas: [pieza] });

    const grafo = grafoDeEdificio(edf);

    // Verificar truncamiento
    const nodoRaiz = grafo.nodos.get(`ed:${edf.id}`);
    expect(nodoRaiz?.titulo.length).toBeLessThanOrEqual(40);

    const nodoPiso = grafo.nodos.get(`piso:${pisoId}`);
    expect(nodoPiso?.titulo.length).toBeLessThanOrEqual(40);

    const nodoPieza = grafo.nodos.get(`pieza:${pisoId}:pz-long`);
    expect(nodoPieza?.titulo.length).toBeLessThanOrEqual(40);
  });

  it("usa los tipos correctos para nodos y aristas", () => {
    const edf = crearEdificioConDatos();
    const grafo = grafoDeEdificio(edf);

    // Nodo raíz: tipo "entidad"
    const nodoRaiz = grafo.nodos.get(`ed:${edf.id}`);
    expect(nodoRaiz?.tipo).toBe("entidad");

    // Nodos de piso: tipo "capa"
    const nodosPiso = [...grafo.nodos.values()].filter((n) => n.id.startsWith("piso:"));
    for (const np of nodosPiso) {
      expect(np.tipo).toBe("capa");
    }

    // Nodos de pieza: tipo "proceso"
    const nodosPieza = [...grafo.nodos.values()].filter((n) => n.id.startsWith("pieza:"));
    for (const np of nodosPieza) {
      expect(np.tipo).toBe("proceso");
    }

    // Aristas raíz→piso: tipo "contiene"
    const aristasContiene = grafo.aristas.filter((a) => a.tipo === "contiene");
    expect(aristasContiene.length).toBeGreaterThan(0);

    // Arista de vínculo: tipo según el vínculo (sincroniza, alimenta, etc.)
    const aristasVinculo = grafo.aristas.filter((a) => a.tipo !== "contiene");
    expect(aristasVinculo.length).toBeGreaterThan(0);
  });
});
