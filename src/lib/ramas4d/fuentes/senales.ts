import { visiblePara, type Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type { MallaNeuronasState } from "@/lib/network/malla-neuronas";

/** Neurona propia o de la misma cuenta (aparato). Nunca lleva contenido, solo referencias. */
export interface NeuronaSenal {
  id: string;
  nombre: string;
  plataforma: string;
  online: boolean;
  dueno: string;
  /** Medios por los que se abre el OS en el aparato (wifi, ble, lora, webrtc…). */
  medios: string[];
  t_actividad?: number;
}

/** Faro de una neurona de OTRA cuenta: anónimo, solo se sabe que está cerca. */
export interface FaroSenal {
  id: string;
  hace_ms: number;
  ofreceInternet: boolean;
}

export interface EnlaceSenal {
  de: string;
  a: string;
  estado: "conectado" | "conectando" | "fallido" | "sin-vinculo";
  medio: string;
}

export interface EntradaSenales {
  neuronas: NeuronaSenal[];
  faros: FaroSenal[];
  enlaces: EnlaceSenal[];
  ahora: number;
}

const INTENSIDAD_ENLACE: Record<EnlaceSenal["estado"], number> = {
  conectado: 1,
  conectando: 0.4,
  fallido: 0,
  "sin-vinculo": 0,
};

/** Traduce el estado vivo de la malla a la entrada de la fuente (sin I/O). */
export function entradaDesdeMalla(estado: MallaNeuronasState, observadorId: string, ahora: number): EntradaSenales {
  const neuronas: NeuronaSenal[] = estado.misDispositivos.map((d) => ({
    id: d.neuronId,
    nombre: d.nombre,
    plataforma: d.plataforma,
    online: d.online,
    dueno: observadorId,
    medios: d.enlace.estado === "sin-vinculo" ? [] : ["webrtc"],
    t_actividad: d.ultimoVisto ? Date.parse(d.ultimoVisto) || undefined : undefined,
  }));
  const enlaces: EnlaceSenal[] = estado.misDispositivos
    .filter((d) => !d.esEsteDispositivo)
    .map((d) => {
      const propia = estado.misDispositivos.find((x) => x.esEsteDispositivo);
      return { de: propia?.neuronId ?? "", a: d.neuronId, estado: d.enlace.estado, medio: "webrtc" };
    })
    .filter((e) => e.de !== "");
  const faros: FaroSenal[] = estado.cercanas.map((c) => ({
    id: c.deviceId,
    hace_ms: c.detectadaHaceMs,
    ofreceInternet: c.ofreceInternetPublico,
  }));
  return { neuronas, faros, enlaces, ahora };
}

/** Grafo de señales y malla; el observador solo ve lo que ya puede ver. */
export function construirNodosSenales(
  entrada: EntradaSenales,
  observador: Observador,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const agregar = (n: Nodo) => {
    if (visiblePara(n, observador)) nodos.set(n.id, n);
  };
  for (const n of entrada.neuronas) {
    agregar({
      id: `neu:${n.id}`, tipo: "neurona", titulo: n.nombre, formato: "app",
      ref: `/red-mesh?neurona=${encodeURIComponent(n.id)}`, alcance: "privado", dueno: n.dueno,
      capas: ["senales", "malla"], t_creado: n.t_actividad ?? entrada.ahora,
      t_actividad: n.t_actividad ?? entrada.ahora, peso: n.online ? 1 : 0.4,
      etiquetas: [n.plataforma, n.online ? "online" : "sin_dato"],
    });
    for (const medio of n.medios) {
      agregar({
        id: `medio:${medio}`, tipo: "capa", titulo: medio, formato: "enlace", ref: "/red-mesh",
        alcance: "publico", dueno: "sistema", capas: ["senales", "medios"],
        t_creado: entrada.ahora, t_actividad: entrada.ahora, peso: 0.6, etiquetas: ["medio"],
      });
      aristas.push({ de: `neu:${n.id}`, a: `medio:${medio}`, tipo: "usa", t: entrada.ahora, intensidad: 0.7 });
    }
  }
  for (const f of entrada.faros) {
    agregar({
      id: `faro:${f.id}`, tipo: "neurona", titulo: "Neurona cercana", formato: "enlace", ref: "/red-mesh",
      alcance: "publico", dueno: "red", capas: ["senales", "faros"], t_creado: entrada.ahora - f.hace_ms,
      t_actividad: entrada.ahora - f.hace_ms, peso: 0.3, etiquetas: f.ofreceInternet ? ["internet"] : [],
    });
  }
  for (const e of entrada.enlaces) {
    const intensidad = INTENSIDAD_ENLACE[e.estado];
    if (intensidad > 0) {
      aristas.push({ de: `neu:${e.de}`, a: `neu:${e.a}`, tipo: "sincroniza", t: entrada.ahora, intensidad });
    }
  }
  return { nodos, aristas: aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a)) };
}

export function crearFuenteSenales(
  cargar?: (observador: Observador) => Promise<EntradaSenales>,
): Fuente {
  const suscriptores = new Set<(e: { tipo: string; datos: unknown }) => void>();
  const porDefecto = async (observador: Observador): Promise<EntradaSenales> => {
    const { snapshotMallaNeuronas } = await import("@/lib/network/malla-neuronas");
    return entradaDesdeMalla(snapshotMallaNeuronas(), observador.id, Date.now());
  };
  return {
    id: "senales",
    capa: "senales",
    leer: async (observador) => {
      const { nodos, aristas } = construirNodosSenales(await (cargar ?? porDefecto)(observador), observador);
      for (const cb of suscriptores) cb({ tipo: "fuente_leida", datos: { fuenteId: "senales", nodos: nodos.size } });
      return { nodos, aristas };
    },
    suscribir: (cb) => {
      suscriptores.add(cb);
      return () => void suscriptores.delete(cb);
    },
  };
}
