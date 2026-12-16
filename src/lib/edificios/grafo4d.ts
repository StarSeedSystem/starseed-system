/**
 * grafo4d — Grafo 4D de un Edificio (EDF1214A / BKL1214).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import type { Edificio, Piso, PiezaEjecutable, Vinculo, OrigenDestino } from "./tipos";
import {
  crearGrafo,
  anadirNodo,
  anadirArista,
  type Grafo4D,
  type Nodo,
  type Arista,
} from "@/lib/ramas4d/modelo";

function truncarTitulo(titulo: string, max: number = 40): string {
  return titulo.length > max ? titulo.slice(0, max) : titulo;
}

function idEdificio(edificioId: string): string {
  return `ed:${edificioId}`;
}

function idPiso(pisoId: string): string {
  return `piso:${pisoId}`;
}

function idPieza(piezaId: string): string {
  return `pieza:${piezaId}`;
}

function nodoRaiz(edificio: Edificio, ahora: number): Nodo {
  return {
    id: idEdificio(edificio.id),
    tipo: "entidad",
    titulo: truncarTitulo(edificio.nombre),
    formato: "documento",
    ref: `edificio:${edificio.id}`,
    alcance: "privado",
    dueno: edificio.dueno,
    capas: ["edificio"],
    t_creado: edificio.creadoEn,
    t_actividad: edificio.actualizadoEn,
    peso: 1.0,
    etiquetas: [],
  };
}

function nodoPiso(piso: Piso, ahora: number): Nodo {
  return {
    id: idPiso(piso.id),
    tipo: "capa",
    titulo: truncarTitulo(piso.nombre),
    formato: "carpeta",
    ref: `piso:${piso.id}`,
    alcance: "privado",
    dueno: piso.edificioId,
    capas: ["piso", piso.funcion],
    t_creado: piso.creadoEn,
    t_actividad: piso.actualizadoEn,
    peso: 0.8,
    etiquetas: [piso.funcion],
  };
}

function nodoPieza(pieza: PiezaEjecutable, ahora: number): Nodo {
  return {
    id: idPieza(pieza.id),
    tipo: pieza.tipo === "agente" || pieza.tipo === "bot" ? "agente" : "proceso",
    titulo: truncarTitulo(pieza.nombre),
    formato: "app",
    ref: `pieza:${pieza.id}`,
    alcance: pieza.permiso === "publico" ? "publico" : "privado",
    dueno: pieza.pisoId,
    capas: ["pieza", pieza.tipo],
    t_creado: pieza.creadoEn,
    t_actividad: pieza.creadoEn,
    peso: 0.6,
    etiquetas: [pieza.tipo],
  };
}

function tipoAristaDeVinculo(tipoVinculo: string): Arista["tipo"] {
  const mapa: Record<string, Arista["tipo"]> = {
    contiene: "contiene",
    sincroniza: "sincroniza",
    alimenta: "senal",
    ejecuta: "usa",
    refleja: "deriva",
  };
  return mapa[tipoVinculo] ?? "contiene";
}

export function grafoDeEdificio(edificio: Edificio): Grafo4D {
  const grafo = crearGrafo();
  const ahora = Date.now();

  // Nodo raíz (el edificio)
  const raiz = nodoRaiz(edificio, ahora);
  anadirNodo(grafo, raiz);

  // Mapas para búsqueda rápida
  const pisosPorId = new Map(edificio.pisos.map((p) => [p.id, p]));
  const piezasPorPiso = new Map<string, PiezaEjecutable[]>();

  for (const piso of edificio.pisos) {
    piezasPorPiso.set(piso.id, piso.piezas);
  }

  // Nodos de pisos y aristas raíz → piso
  for (const piso of edificio.pisos) {
    const nodoP = nodoPiso(piso, ahora);
    anadirNodo(grafo, nodoP);
    anadirArista(grafo, {
      de: raiz.id,
      a: nodoP.id,
      tipo: "contiene",
      t: ahora,
      intensidad: 1.0,
    });
    grafo.ramas.set(raiz.id, [...(grafo.ramas.get(raiz.id) ?? []), nodoP.id]);
  }

  // Nodos de piezas y aristas piso → pieza
  for (const piso of edificio.pisos) {
    const piezas = piezasPorPiso.get(piso.id) ?? [];
    for (const pieza of piezas) {
      const nodoPz = nodoPieza(pieza, ahora);
      anadirNodo(grafo, nodoPz);
      anadirArista(grafo, {
        de: idPiso(piso.id),
        a: nodoPz.id,
        tipo: "contiene",
        t: ahora,
        intensidad: 1.0,
      });
      grafo.ramas.set(idPiso(piso.id), [...(grafo.ramas.get(idPiso(piso.id)) ?? []), nodoPz.id]);
    }
  }

  // Aristas de vínculos entre pisos
  for (const vinculo of edificio.vinculos) {
    if (vinculo.origen.tipo === "piso" && vinculo.destino.tipo === "piso") {
      const origenExiste = pisosPorId.has(vinculo.origen.id);
      const destinoExiste = pisosPorId.has(vinculo.destino.id);

      if (origenExiste && destinoExiste) {
        anadirArista(grafo, {
          de: idPiso(vinculo.origen.id),
          a: idPiso(vinculo.destino.id),
          tipo: tipoAristaDeVinculo(vinculo.tipo),
          t: vinculo.creadoEn,
          intensidad: 1.0,
        });
      }
    }
  }

  return grafo;
}