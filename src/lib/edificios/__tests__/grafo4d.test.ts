/**
 * Tests para grafo4d — Grafo 4D de un Edificio (EDF1214A).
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
import type { Grafo4D, Nodo } from "../../ramas4d/modelo";

function edificioConDosPisosTresPiezasUnVinculo(): Edificio {
  let edf = crearEdificio({
    nombre: "Torre Central",
    dueno: "maggasukha",
    ambito: "metagenesis",
    descripcion: "Edificio de prueba",
  });

  // Piso 1
  edf = agregarPiso(edf, { nombre: "Planta Baja", funcion: "operaciones" });
  const piso1Id = edf.pisos[0].id;

  // Piso 2
  edf = agregarPiso(edf, { nombre: "Planta Alta", funcion: "desarrollo" });
  const piso2Id = edf.pisos[1].id;

  // Añadir 3 piezas ejecutables: 2 en piso 1, 1 en piso 2
  const pieza1: PiezaEjecutable = {
    id: "pz-1",
    pisoId: piso1Id,
    nombre: "Bot Recepción",
    tipo: "bot",
    comando: "recibir",
    permiso: "publico",
    creadoEn: Date.now(),
  };
  const pieza2: PiezaEjecutable = {
    id: "pz-2",
    pisoId: piso1Id,
    nombre: "Agente Seguridad",
    tipo: "agente",
    comando: "vigilar",
    permiso: "privado",
    creadoEn: Date.now(),
  };
  const pieza3: PiezaEjecutable = {
    id: "pz-3",
    pisoId: piso2Id,
    nombre: "Programa Build",
    tipo: "programa",
    comando: "build",
    permiso: "grupo",
    creadoEn: Date.now(),
  };

  // Añadir piezas directamente al edificio (actualizarPiso no expone 'piezas' en ParchePiso)
  edf = {
    ...edf,
    pisos: edf.pisos.map((p) =>
      p.id === piso1Id ? { ...p, piezas: [pieza1, pieza2] } :
      p.id === piso2Id ? { ...p, piezas: [pieza3] } : p
    ),
    actualizadoEn: Date.now(),
  };

  // Vínculo entre pisos
  edf = agregarVinculo(edf, {
    tipo: "sincroniza",
    origen: { tipo: "piso", id: piso1Id },
    destino: { tipo: "piso", id: piso2Id },
  });

  return edf;
}

describe("grafoDeEdificio", () => {
  it("convierte un edificio vacío en un grafo solo con la raíz", () => {
    const edf = crearEdificio({
      nombre: "Vacío",
      dueno: "maggasukha",
      ambito: "libre",
    });

    const grafo = grafoDeEdificio(edf);

    expect(grafo.nodos.size).toBe(1);
    const nodoRaiz = grafo.nodos.get(`ed:${edf.id}`);
    expect(nodoRaiz).toBeDefined();
    expect(nodoRaiz?.titulo).toBe("Vacío");
    expect(nodoRaiz?.tipo).toBe("entidad");
    expect(grafo.aristas).toHaveLength(0);
  });

  it("crea nodos para edificio, pisos y piezas con prefijos correctos", () => {
    const edf = edificioConDosPisosTresPiezasUnVinculo();
    const grafo = grafoDeEdificio(edf);

    // 1 edificio + 2 pisos + 3 piezas = 6 nodos
    expect(grafo.nodos.size).toBe(6);

    // Raíz del edificio
    const nodoEdificio = grafo.nodos.get(`ed:${edf.id}`);
    expect(nodoEdificio).toBeDefined();
    expect(nodoEdificio?.titulo).toBe("Torre Central");

    // Pisos
    const piso1Id = edf.pisos[0].id;
    const piso2Id = edf.pisos[1].id;
    const nodoPiso1 = grafo.nodos.get(`piso:${piso1Id}`);
    const nodoPiso2 = grafo.nodos.get(`piso:${piso2Id}`);
    expect(nodoPiso1).toBeDefined();
    expect(nodoPiso1?.titulo).toBe("Planta Baja");
    expect(nodoPiso2).toBeDefined();
    expect(nodoPiso2?.titulo).toBe("Planta Alta");

    // Piezas
    const nodoPieza1 = grafo.nodos.get(`pieza:pz-1`);
    const nodoPieza2 = grafo.nodos.get(`pieza:pz-2`);
    const nodoPieza3 = grafo.nodos.get(`pieza:pz-3`);
    expect(nodoPieza1).toBeDefined();
    expect(nodoPieza1?.titulo).toBe("Bot Recepción");
    expect(nodoPieza2).toBeDefined();
    expect(nodoPieza2?.titulo).toBe("Agente Seguridad");
    expect(nodoPieza3).toBeDefined();
    expect(nodoPieza3?.titulo).toBe("Programa Build");
  });

  it("conecta pisos a la raíz del edificio con aristas 'contiene'", () => {
    const edf = edificioConDosPisosTresPiezasUnVinculo();
    const grafo = grafoDeEdificio(edf);

    const piso1Id = edf.pisos[0].id;
    const piso2Id = edf.pisos[1].id;

    const aristasContiene = grafo.aristas.filter((a) => a.tipo === "contiene");
    expect(aristasContiene).toHaveLength(5); // 2 pisos + 3 piezas

    // Pisos conectados a raíz
    expect(aristasContiene.some((a) => a.de === `ed:${edf.id}` && a.a === `piso:${piso1Id}`)).toBe(true);
    expect(aristasContiene.some((a) => a.de === `ed:${edf.id}` && a.a === `piso:${piso2Id}`)).toBe(true);

    // Piezas conectadas a sus pisos
    expect(aristasContiene.some((a) => a.de === `piso:${piso1Id}` && a.a === "pieza:pz-1")).toBe(true);
    expect(aristasContiene.some((a) => a.de === `piso:${piso1Id}` && a.a === "pieza:pz-2")).toBe(true);
    expect(aristasContiene.some((a) => a.de === `piso:${piso2Id}` && a.a === "pieza:pz-3")).toBe(true);
  });

  it("crea arista para el vínculo entre pisos (tipo 'sincroniza')", () => {
    const edf = edificioConDosPisosTresPiezasUnVinculo();
    const grafo = grafoDeEdificio(edf);

    const piso1Id = edf.pisos[0].id;
    const piso2Id = edf.pisos[1].id;

    const aristasVinculo = grafo.aristas.filter((a) => a.tipo === "sincroniza");
    expect(aristasVinculo).toHaveLength(1);
    expect(aristasVinculo[0].de).toBe(`piso:${piso1Id}`);
    expect(aristasVinculo[0].a).toBe(`piso:${piso2Id}`);
  });

  it("ignora vínculos que apuntan a pisos inexistentes", () => {
    let edf = crearEdificio({
      nombre: "Con Vínculo Roto",
      dueno: "maggasukha",
      ambito: "genesis",
    });
    edf = agregarPiso(edf, { nombre: "Piso Real" });
    const pisoRealId = edf.pisos[0].id;

    // Vínculo a piso inexistente
    edf = agregarVinculo(edf, {
      tipo: "alimenta",
      origen: { tipo: "piso", id: pisoRealId },
      destino: { tipo: "piso", id: "piso-inexistente-123" },
    });

    const grafo = grafoDeEdificio(edf);

    // Solo el nodo del edificio y el piso real
    expect(grafo.nodos.size).toBe(2);
    // Sin aristas de vínculo (el vínculo roto se ignora)
    const aristasVinculo = grafo.aristas.filter((a) => a.tipo === "alimenta");
    expect(aristasVinculo).toHaveLength(0);
    // Pero la arista 'contiene' del piso real sigue ahí
    const aristasContiene = grafo.aristas.filter((a) => a.tipo === "contiene");
    expect(aristasContiene).toHaveLength(1);
  });

  it("es determinista: dos llamadas con el mismo edificio producen el mismo grafo", () => {
    const edf = edificioConDosPisosTresPiezasUnVinculo();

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
    expect(grafo1.aristas.length).toBe(grafo2.aristas.length);
    const aristas1 = new Set(grafo1.aristas.map((a) => `${a.de}|${a.a}|${a.tipo}`));
    const aristas2 = new Set(grafo2.aristas.map((a) => `${a.de}|${a.a}|${a.tipo}`));
    expect(aristas1).toEqual(aristas2);
  });

  it("recorta títulos a 40 caracteres", () => {
    let edf = crearEdificio({
      nombre: "Edificio con Nombre Muy Largo Que Supera Los Cuarenta Caracteres",
      dueno: "maggasukha",
      ambito: "libre",
    });
    edf = agregarPiso(edf, {
      nombre: "Piso con Nombre Igualmente Largo Para Probar El Recorte De Titulo",
    });

    const grafo = grafoDeEdificio(edf);

    const nodoEdificio = grafo.nodos.get(`ed:${edf.id}`);
    expect(nodoEdificio?.titulo.length).toBeLessThanOrEqual(40);

    const pisoId = edf.pisos[0].id;
    const nodoPiso = grafo.nodos.get(`piso:${pisoId}`);
    expect(nodoPiso?.titulo.length).toBeLessThanOrEqual(40);
  });

  it("usa el tipo 'entidad' para el edificio y 'proceso' para pisos y piezas", () => {
    const edf = edificioConDosPisosTresPiezasUnVinculo();
    const grafo = grafoDeEdificio(edf);

    const nodoEdificio = grafo.nodos.get(`ed:${edf.id}`);
    expect(nodoEdificio?.tipo).toBe("entidad");

    const piso1Id = edf.pisos[0].id;
    const nodoPiso1 = grafo.nodos.get(`piso:${piso1Id}`);
    expect(nodoPiso1?.tipo).toBe("proceso");

    const nodoPieza1 = grafo.nodos.get("pieza:pz-1");
    expect(nodoPieza1?.tipo).toBe("proceso");
  });
});
