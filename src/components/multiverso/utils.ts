import type { Grafo4D, Nodo } from "@/lib/ramas4d/modelo";
import type { ResultadoPlantilla } from "@/lib/ramas4d/plantillas/todas";
import { crearGrafo } from "@/lib/ramas4d/modelo";
import { PERSPECTIVAS_DISPONIBLES, type PerspectivaRelativa } from "./perspectiva";

export interface CapaVisible {
  id: string;
  titulo: string;
  activa: boolean;
  sistemas: string[];
  color: string;
}

export function generarCapasDesdeGrafo(grafo: Grafo4D, plantillas: Record<string, ResultadoPlantilla | null>): CapaVisible[] {
  const capasSet = new Set<string>();
  for (const nodo of grafo.nodos.values()) {
    for (const capa of nodo.capas) {
      capasSet.add(capa);
    }
  }

  const coloresCapa: Record<string, string> = {
    educacion: "hsl(200, 70%, 50%)",
    ruta: "hsl(200, 70%, 55%)",
    rama: "hsl(200, 70%, 60%)",
    cerebros: "hsl(280, 70%, 50%)",
    cerebro: "hsl(280, 70%, 55%)",
    carpeta: "hsl(280, 70%, 60%)",
    memoria: "hsl(280, 70%, 65%)",
    creacion: "hsl(45, 90%, 55%)",
    nebulosa: "hsl(45, 90%, 60%)",
    capa: "hsl(45, 90%, 65%)",
    version: "hsl(45, 90%, 70%)",
    recurso: "hsl(45, 90%, 50%)",
    politica: "hsl(0, 70%, 50%)",
    cultura: "hsl(160, 70%, 50%)",
    ia: "hsl(190, 70%, 50%)",
    metagenesis: "hsl(320, 70%, 50%)",
  };

  const sistemasPorCapa: Record<string, string[]> = {};
  for (const [idPlantilla, resultado] of Object.entries(plantillas)) {
    if (!resultado) continue;
    for (const nodo of resultado.grafo.nodos.values()) {
      for (const capa of nodo.capas) {
        if (!sistemasPorCapa[capa]) sistemasPorCapa[capa] = [];
        if (!sistemasPorCapa[capa].includes(idPlantilla)) {
          sistemasPorCapa[capa].push(idPlantilla);
        }
      }
    }
  }

  return Array.from(capasSet)
    .sort()
    .map((id) => ({
      id,
      titulo: id.charAt(0).toUpperCase() + id.slice(1).replace(/-/g, " "),
      activa: true,
      sistemas: sistemasPorCapa[id] ?? [],
      color: coloresCapa[id] ?? "hsl(220, 50%, 50%)",
    }));
}

export function filtrarGrafoPorCapas(grafo: Grafo4D, capasActivas: Set<string>, alcancePermitido: readonly string[]): Grafo4D {
  const grafoFiltrado = crearGrafo();

  for (const [id, nodo] of grafo.nodos) {
    const tieneCapaActiva = nodo.capas.some((c) => capasActivas.has(c));
    const alcanceOK = alcancePermitido.includes(nodo.alcance);
    if (tieneCapaActiva && alcanceOK) {
      grafoFiltrado.nodos.set(id, nodo);
    }
  }

  for (const arista of grafo.aristas) {
    if (grafoFiltrado.nodos.has(arista.de) && grafoFiltrado.nodos.has(arista.a)) {
      grafoFiltrado.aristas.push(arista);
    }
  }

  for (const [padre, hijos] of grafo.ramas) {
    if (!grafoFiltrado.nodos.has(padre)) continue;
    const hijosFiltrados = hijos.filter((h) => grafoFiltrado.nodos.has(h));
    if (hijosFiltrados.length > 0) {
      grafoFiltrado.ramas.set(padre, hijosFiltrados);
    }
  }

  return grafoFiltrado;
}

export function obtenerNodoCentral(grafo: Grafo4D, perspectiva: PerspectivaRelativa, neuronaId?: string): Nodo | null {
  if (perspectiva === "neurona" && neuronaId) {
    const nodoNeurona = grafo.nodos.get(neuronaId);
    if (nodoNeurona) return nodoNeurona;
    for (const nodo of grafo.nodos.values()) {
      if (nodo.id.includes(neuronaId) && nodo.tipo === "neurona") return nodo;
    }
  }

  let mejorNodo: Nodo | null = null;
  let mejorPeso = -1;

  for (const nodo of grafo.nodos.values()) {
    const esRaiz = !grafo.aristas.some((a) => a.a === nodo.id && a.tipo === "contiene");
    const pesoEfectivo = nodo.peso * (esRaiz ? 1.5 : 1);
    if (pesoEfectivo > mejorPeso) {
      mejorPeso = pesoEfectivo;
      mejorNodo = nodo;
    }
  }

  return mejorNodo;
}

export function alcanceParaPerspectiva(perspectiva: PerspectivaRelativa): readonly string[] {
  const opcion = PERSPECTIVAS_DISPONIBLES.find((p) => p.id === perspectiva);
  return opcion?.alcanceIncluido ?? ["privado"];
}