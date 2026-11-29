import { visiblePara, type Observador } from "../alcance";
import type { Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import type { ProyectoCreacion } from "../plantillas/creacion";
import type { Canvas } from "@/lib/canvas/canvas";

const CAPA_BASE = "creacion";

/** Un lienzo del OS como proyecto: capas por grupo, recursos por bloque. Sin el contenido de los bloques. */
export function proyectoDesdeLienzo(c: Canvas, observadorId: string): ProyectoCreacion {
  const grupos = [...new Set(c.blocks.map((b) => b.group).filter((g): g is string => !!g))];
  return {
    id: c.id,
    titulo: c.title,
    dueno: c.owner ?? observadorId,
    alcance: c.shared ? "contactos" : "privado",
    capas: grupos.map((g) => ({ id: `${c.id}:${g}`, titulo: g })),
    recursos: c.blocks.map((b) => ({
      id: b.id, titulo: b.title ?? b.kind, formato: b.kind, ref: `/crear?lienzo=${encodeURIComponent(c.id)}`,
      capaId: b.group ? `${c.id}:${b.group}` : "", versionId: "",
    })),
    versiones: [],
    colaboradores: [],
  };
}

export function construirNodosCreacion(
  proyectos: readonly ProyectoCreacion[],
  observador: Observador,
  ahora: number,
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const arista = (de: string, a: string, tipo: string, intensidad: number) =>
    aristas.push({ de, a, tipo, t: ahora, intensidad });
  for (const p of proyectos) {
    const hijo = (id: string, tipo: string, titulo: string, formato: string, ref: string, peso: number): Nodo => ({
      id, tipo, titulo, formato, ref, alcance: p.alcance, dueno: p.dueno, capas: [CAPA_BASE, tipo],
      t_creado: ahora, t_actividad: ahora, peso, etiquetas: [tipo],
    });
    const raiz = hijo(`proy:${p.id}`, "proyecto", p.titulo, "pizarra", `/crear?proyecto=${encodeURIComponent(p.id)}`, 1.2);
    if (!visiblePara(raiz, observador)) continue;
    nodos.set(raiz.id, raiz);
    for (const c of p.capas) {
      nodos.set(`capa:${c.id}`, hijo(`capa:${c.id}`, "capa", c.titulo, "flujo", raiz.ref, 0.6));
      arista(c.padreId ? `capa:${c.padreId}` : raiz.id, `capa:${c.id}`, "contiene", 0.8);
    }
    for (const v of p.versiones) {
      nodos.set(`ver:${v.id}`, hijo(`ver:${v.id}`, "proyecto", v.titulo, "flujo", raiz.ref, 0.7));
      arista(v.padreId ? `ver:${v.padreId}` : raiz.id, `ver:${v.id}`, v.padreId ? "variacion" : "contiene", 0.8);
    }
    for (const r of p.recursos) {
      nodos.set(`rec:${r.id}`, hijo(`rec:${r.id}`, "archivo", r.titulo, r.formato, r.ref, 0.5));
      const dueño = r.versionId ? `ver:${r.versionId}` : r.capaId ? `capa:${r.capaId}` : raiz.id;
      arista(dueño, `rec:${r.id}`, "contiene", 0.6);
    }
    for (const col of p.colaboradores) {
      const nodo: Nodo = {
        ...hijo(`col:${col.id}`, "neurona", col.nombre, "enlace", `/profile/${encodeURIComponent(col.id)}`, 0.5),
        alcance: col.alcance ?? p.alcance, dueno: col.id, etiquetas: [col.rol],
      };
      if (visiblePara(nodo, observador)) {
        nodos.set(nodo.id, nodo);
        arista(nodo.id, raiz.id, "participa", 0.7);
      }
    }
  }
  return { nodos, aristas: aristas.filter((a) => nodos.has(a.de) && nodos.has(a.a)) };
}

export function crearFuenteCreacion(
  cargar?: (o: Observador) => Promise<ProyectoCreacion[]>,
): Fuente {
  const suscriptores = new Set<(e: { tipo: string; datos: unknown }) => void>();
  const porDefecto = async (o: Observador): Promise<ProyectoCreacion[]> => {
    const { listCanvases } = await import("@/lib/canvas/canvas");
    return (await listCanvases()).map((c) => proyectoDesdeLienzo(c, o.id));
  };
  return {
    id: "creacion",
    capa: "creacion",
    leer: async (observador) => {
      const proyectos = await (cargar ?? porDefecto)(observador);
      const { nodos, aristas } = construirNodosCreacion(proyectos, observador, Date.now());
      for (const cb of suscriptores) cb({ tipo: "fuente_leida", datos: { fuenteId: "creacion", nodos: nodos.size } });
      return { nodos, aristas };
    },
    suscribir: (cb) => {
      suscriptores.add(cb);
      return () => void suscriptores.delete(cb);
    },
  };
}
