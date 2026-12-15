/**
 * grafo4d — Construcción de Grafo 4D a partir de un Edificio (EDF1214A).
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

export function grafoDeEdificio(edificio: Edificio): Grafo4D {
  const grafo = crearGrafo();
  const ahora = Date.now();

  // Nodo raíz del edificio
  const idRaiz = `ed:${edificio.id}`;
  const nodoRaiz: Nodo = {
    id: idRaiz,
    tipo: "entidad",
    titulo: truncar(edificio.nombre, 40),
    formato: "documento",
    ref: `/edificio/${edificio.id}`,
    alcance: "privado",
    dueno: edificio.dueno,
    capas: ["edificio"],
    t_creado: edificio.creadoEn,
    t_actividad: edificio.actualizadoEn,
    peso: 1.0,
    etiquetas: [],
  };
  anadirNodo(grafo, nodoRaiz);

  // Mapa de pisos por ID para búsqueda rápida
  const pisosMap = new Map<string, Piso>(edificio.pisos.map((p) => [p.id, p]));

  // Nodos de pisos y aristas raíz → piso
  for (const piso of edificio.pisos) {
    const idPiso = `piso:${piso.id}`;
    const nodoPiso: Nodo = {
      id: idPiso,
      tipo: "capa",
      titulo: truncar(piso.nombre, 40),
      formato: "carpeta",
      ref: `/edificio/${edificio.id}/piso/${piso.id}`,
      alcance: "privado",
      dueno: edificio.dueno,
      capas: ["piso", piso.funcion],
      t_creado: piso.creadoEn,
      t_actividad: piso.actualizadoEn,
      peso: 0.8,
      etiquetas: [piso.funcion],
    };
    if (anadirNodo(grafo, nodoPiso)) {
      anadirArista(grafo, {
        de: idRaiz,
        a: idPiso,
        tipo: "contiene",
        t: piso.creadoEn,
        intensidad: 1.0,
      });
    }
  }

  // Nodos de piezas ejecutables y aristas piso → pieza
  for (const piso of edificio.pisos) {
    const idPiso = `piso:${piso.id}`;
    for (const pieza of piso.piezas) {
      const idPieza = `pieza:${piso.id}:${pieza.id}`;
      const nodoPieza: Nodo = {
        id: idPieza,
        tipo: "proceso",
        titulo: truncar(pieza.nombre, 40),
        formato: "flujo",
        ref: `/edificio/${edificio.id}/piso/${piso.id}/pieza/${pieza.id}`,
        alcance: "privado",
        dueno: edificio.dueno,
        capas: ["pieza", pieza.tipo],
        t_creado: pieza.creadoEn,
        t_actividad: pieza.creadoEn,
        peso: 0.5,
        etiquetas: [pieza.tipo],
      };
      if (anadirNodo(grafo, nodoPieza)) {
        anadirArista(grafo, {
          de: idPiso,
          a: idPieza,
          tipo: "contiene",
          t: pieza.creadoEn,
          intensidad: 1.0,
        });
      }
    }
  }

  // Aristas por vínculos entre pisos (ignorar vínculos con pisos inexistentes)
  for (const vinculo of edificio.vinculos) {
    if (vinculo.origen.tipo === "piso" && vinculo.destino.tipo === "piso") {
      const origenExiste = pisosMap.has(vinculo.origen.id);
      const destinoExiste = pisosMap.has(vinculo.destino.id);

      if (origenExiste && destinoExiste) {
        const idOrigen = `piso:${vinculo.origen.id}`;
        const idDestino = `piso:${vinculo.destino.id}`;

        // Solo añadir si ambos nodos existen en el grafo
        if (grafo.nodos.has(idOrigen) && grafo.nodos.has(idDestino)) {
          anadirArista(grafo, {
            de: idOrigen,
            a: idDestino,
            tipo: vinculo.tipo,
            t: vinculo.creadoEn,
            intensidad: 1.0,
          });
        }
      }
    }
  }

  return grafo;
}

function truncar(texto: string, max: number): string {
  return texto.length > max ? texto.slice(0, max) : texto;
}
