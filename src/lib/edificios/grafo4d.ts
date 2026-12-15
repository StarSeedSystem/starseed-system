/**
 * grafo4d — Conversión de Edificio a Grafo4D (EDF1214A).
 * Módulo PURO: sin `node:*`, sin red, sin React.
 */

import {
  crearGrafo,
  anadirNodo,
  anadirArista,
  type Grafo4D,
  type Nodo,
  type Arista,
} from "@/lib/ramas4d/modelo";
import type { Edificio, Piso, PiezaEjecutable, Vinculo, OrigenDestino } from "./tipos";

function truncar40(texto: string): string {
  return texto.slice(0, 40);
}

function nodoIdEdificio(edificioId: string): string {
  return `ed:${edificioId}`;
}

function nodoIdPiso(pisoId: string): string {
  return `piso:${pisoId}`;
}

function nodoIdPieza(piezaId: string): string {
  return `pieza:${piezaId}`;
}

function crearNodoEdificio(edificio: Edificio, ahora: number): Nodo {
  return {
    id: nodoIdEdificio(edificio.id),
    tipo: "entidad",
    titulo: truncar40(edificio.nombre),
    formato: "documento",
    ref: `/edificio/${edificio.id}`,
    alcance: "privado",
    dueno: edificio.dueno,
    capas: ["edificio"],
    t_creado: edificio.creadoEn,
    t_actividad: ahora,
    peso: 1.0,
    etiquetas: [],
  };
}

function crearNodoPiso(piso: Piso, ahora: number): Nodo {
  return {
    id: nodoIdPiso(piso.id),
    tipo: "proceso",
    titulo: truncar40(piso.nombre),
    formato: "flujo",
    ref: `/piso/${piso.id}`,
    alcance: "privado",
    dueno: piso.edificioId,
    capas: ["piso", piso.funcion],
    t_creado: piso.creadoEn,
    t_actividad: ahora,
    peso: 0.8,
    etiquetas: [],
  };
}

function crearNodoPieza(pieza: PiezaEjecutable, ahora: number): Nodo {
  return {
    id: nodoIdPieza(pieza.id),
    tipo: "proceso",
    titulo: truncar40(pieza.nombre),
    formato: "flujo",
    ref: `/pieza/${pieza.id}`,
    alcance: "privado",
    dueno: pieza.pisoId,
    capas: ["pieza", pieza.tipo],
    t_creado: pieza.creadoEn,
    t_actividad: ahora,
    peso: 0.6,
    etiquetas: [],
  };
}

function tipoAristaDeVinculo(tipoVinculo: string): string {
  switch (tipoVinculo) {
    case "contiene":
      return "contiene";
    case "sincroniza":
      return "sincroniza";
    case "alimenta":
      return "senal";
    case "ejecuta":
      return "usa";
    case "refleja":
      return "deriva";
    default:
      return tipoVinculo;
  }
}

export function grafoDeEdificio(edificio: Edificio): Grafo4D {
  const ahora = Date.now();
  const grafo = crearGrafo();

  // 1. Nodo raíz del edificio
  const nodoEdificio = crearNodoEdificio(edificio, ahora);
  anadirNodo(grafo, nodoEdificio);

  // Mapa de pisos existentes para validación rápida
  const pisosExistentes = new Set(edificio.pisos.map((p) => p.id));

  // 2. Nodos de pisos y aristas 'contiene' desde la raíz
  for (const piso of edificio.pisos) {
    const nodoPiso = crearNodoPiso(piso, ahora);
    if (anadirNodo(grafo, nodoPiso)) {
      anadirArista(grafo, {
        de: nodoIdEdificio(edificio.id),
        a: nodoIdPiso(piso.id),
        tipo: "contiene",
        t: nodoPiso.t_creado,
        intensidad: 1.0,
      });
    }

    // 3. Nodos de piezas ejecutables y aristas 'contiene' desde su piso
    for (const pieza of piso.piezas) {
      const nodoPieza = crearNodoPieza(pieza, ahora);
      if (anadirNodo(grafo, nodoPieza)) {
        anadirArista(grafo, {
          de: nodoIdPiso(piso.id),
          a: nodoIdPieza(pieza.id),
          tipo: "contiene",
          t: nodoPieza.t_creado,
          intensidad: 1.0,
        });
      }
    }
  }

  // 4. Aristas por vínculos entre pisos (solo si ambos pisos existen)
  for (const vinculo of edificio.vinculos) {
    if (vinculo.origen.tipo === "piso" && vinculo.destino.tipo === "piso") {
      const origenExiste = pisosExistentes.has(vinculo.origen.id);
      const destinoExiste = pisosExistentes.has(vinculo.destino.id);

      if (origenExiste && destinoExiste) {
        anadirArista(grafo, {
          de: nodoIdPiso(vinculo.origen.id),
          a: nodoIdPiso(vinculo.destino.id),
          tipo: tipoAristaDeVinculo(vinculo.tipo),
          t: vinculo.creadoEn,
          intensidad: 1.0,
        });
      }
    }
  }

  return grafo;
}
