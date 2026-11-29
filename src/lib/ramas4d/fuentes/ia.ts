import { visiblePara, type Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type {
  AgenteIA, AstrauraCentral, BotIA, ConectorIA, HabilidadIA, LlamadaIA,
} from "../plantillas/ia";

export interface EntradaIAFuente {
  astraura: AstrauraCentral | null;
  agentes: AgenteIA[];
  bots: BotIA[];
  habilidades: HabilidadIA[];
  conectores: ConectorIA[];
  llamadas: LlamadaIA[];
  ahora: number;
}

export const ENTRADA_IA_VACIA: EntradaIAFuente = {
  astraura: null, agentes: [], bots: [], habilidades: [], conectores: [], llamadas: [], ahora: 0,
};

const INTENSIDAD_LLAMADA: Record<LlamadaIA["estado"], number> = {
  "en-curso": 1,
  completada: 0.5,
  fallida: 0.2,
};

const base = (id: string, titulo: string, ahora: number) => ({
  id, titulo, t_creado: ahora, t_actividad: ahora, capas: ["ia"] as string[],
});

/** Grafo de IA: quién llama a quién. Sin endpoints, memoria ni prompts: solo referencias. */
export function construirNodosIA(
  e: EntradaIAFuente,
  observador: Observador,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const agregar = (n: Nodo) => {
    if (visiblePara(n, observador)) nodos.set(n.id, n);
  };
  if (e.astraura) {
    agregar({
      ...base("astraura", e.astraura.titulo, e.astraura.t_actividad), tipo: "agente", formato: "app",
      ref: "/agent", alcance: "publico", dueno: "sistema", peso: 1.5, capas: ["ia", "astraura"],
      etiquetas: ["astraura", e.astraura.estado],
    });
  }
  const duenoDe = new Map<string, AgenteIA>();
  for (const a of e.agentes) {
    duenoDe.set(a.id, a);
    agregar({
      ...base(`agente:${a.id}`, a.titulo, a.t_actividad), tipo: "agente", formato: "app",
      ref: `/agent?agente=${encodeURIComponent(a.id)}`, alcance: a.alcance, dueno: a.dueno,
      peso: a.estado === "activo" ? 1 : 0.6, etiquetas: [a.estado],
    });
  }
  for (const b of e.bots) {
    const padre = duenoDe.get(b.agentePadreId);
    if (!padre) continue;
    agregar({
      ...base(`bot:${b.id}`, b.titulo, b.t_actividad), tipo: "bot", formato: "app",
      ref: `/agent?bot=${encodeURIComponent(b.id)}`, alcance: padre.alcance, dueno: padre.dueno,
      peso: 0.5, t_creado: b.t_inicio, etiquetas: [b.estado],
    });
    aristas.push({ de: `agente:${padre.id}`, a: `bot:${b.id}`, tipo: "contiene", t: b.t_inicio, intensidad: 0.8 });
  }
  const recursos: Array<[string, "habilidad" | "conector", string, string[]]> = [
    ...e.habilidades.map((h): [string, "habilidad", string, string[]] => [h.id, "habilidad", h.titulo, h.agentesQueLaUsan]),
    ...e.conectores.map((c): [string, "conector", string, string[]] => [c.id, "conector", c.titulo, c.agentesQueLoUsan]),
  ];
  for (const [id, tipo, titulo, usuarios] of recursos) {
    const primero = usuarios.map((u) => duenoDe.get(u)).find((a): a is AgenteIA => !!a);
    agregar({
      ...base(`${tipo}:${id}`, titulo, e.ahora), tipo, formato: "flujo", ref: `/agent?${tipo}=${encodeURIComponent(id)}`,
      alcance: primero?.alcance ?? "publico", dueno: primero?.dueno ?? "sistema", peso: 0.5, etiquetas: [tipo],
    });
    for (const u of usuarios) {
      if (duenoDe.has(u)) aristas.push({ de: `agente:${u}`, a: `${tipo}:${id}`, tipo: "usa", t: e.ahora, intensidad: 0.6 });
    }
  }
  for (const l of e.llamadas) {
    aristas.push({ de: idLlamada(l.de), a: idLlamada(l.a), tipo: "usa", t: l.t_inicio, intensidad: INTENSIDAD_LLAMADA[l.estado] });
  }
  return { nodos, aristas: aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a)) };
}

function idLlamada(id: string): string {
  return id === "astraura" || id.includes(":") ? id : `agente:${id}`;
}

export function crearFuenteIA(cargar?: (o: Observador) => Promise<EntradaIAFuente>): Fuente {
  const suscriptores = new Set<(e: { tipo: string; datos: unknown }) => void>();
  return {
    id: "ia",
    capa: "ia",
    leer: async (observador) => {
      const entrada = cargar ? await cargar(observador) : { ...ENTRADA_IA_VACIA, ahora: Date.now() };
      const { nodos, aristas } = construirNodosIA(entrada, observador);
      for (const cb of suscriptores) cb({ tipo: "fuente_leida", datos: { fuenteId: "ia", nodos: nodos.size } });
      return { nodos, aristas };
    },
    suscribir: (cb) => {
      suscriptores.add(cb);
      return () => void suscriptores.delete(cb);
    },
  };
}
