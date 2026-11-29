import type { AlcanceNodo, Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import { idNodoEntidad } from "./entidades";

/** Subconjunto de `NormalizedPost` (src/lib/social-posts.ts) que el motor necesita. */
export interface PublicacionEntrada {
  id: string;
  authorName: string;
  authorHandle?: string;
  title?: string;
  kind: string;
  createdAt: string;
  likes: number;
  commentsCount: number;
  media: { kind: string } | null;
  tags?: string[];
  entidad?: { tipo: string; id: string };
}

const FORMATO_POR_MEDIO: Record<string, string> = {
  image: "imagen",
  gallery: "imagen",
  video: "video",
  audio: "audio",
  pdf: "documento",
  file: "documento",
  link: "enlace",
  text: "texto",
};

function alcanceDe(p: PublicacionEntrada): { alcance: AlcanceNodo; dueno: string } {
  if (!p.entidad || p.entidad.tipo === "red") {
    return { alcance: "publico", dueno: p.authorHandle ?? p.authorName };
  }
  // Dentro de una entidad se ve por pertenencia: el dueño es la entidad.
  const alcance: AlcanceNodo = p.entidad.tipo === "grupo" ? "grupo" : "comunidad";
  return { alcance, dueno: p.entidad.id };
}

export function mapearPublicacionANodo(p: PublicacionEntrada): Nodo {
  const t = Date.parse(p.createdAt);
  const tiempo = Number.isFinite(t) ? t : 0;
  const { alcance, dueno } = alcanceDe(p);
  return {
    id: `post:${p.id}`,
    tipo: "publicacion",
    // Nunca el cuerpo: solo el título o una referencia al autor.
    titulo: p.title?.trim() || `Publicación de ${p.authorName}`,
    formato: FORMATO_POR_MEDIO[p.media?.kind ?? "text"] ?? "texto",
    ref: `/publicacion/${p.id}`,
    alcance,
    dueno,
    capas: ["social", p.kind],
    t_creado: tiempo,
    t_actividad: tiempo,
    peso: Math.min(1, 0.4 + Math.log10(1 + p.likes + p.commentsCount * 2) / 4),
    etiquetas: [p.kind, ...(p.tags ?? [])],
  };
}

export function construirSocial(
  posts: readonly PublicacionEntrada[]
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  for (const p of posts) {
    const nodo = mapearPublicacionANodo(p);
    nodos.set(nodo.id, nodo);
    if (p.entidad && p.entidad.tipo !== "red") {
      aristas.push({
        de: idNodoEntidad(p.entidad.id),
        a: nodo.id,
        tipo: "contiene",
        t: nodo.t_creado,
        intensidad: 0.8,
      });
    }
  }
  return { nodos, aristas };
}

async function cargarPublicacionesDelOS(): Promise<PublicacionEntrada[]> {
  const { getFallbackPosts } = await import("@/lib/social-posts");
  return getFallbackPosts();
}

export function crearFuenteSocial(
  cargar: () => Promise<PublicacionEntrada[]> = cargarPublicacionesDelOS
): Fuente {
  const suscriptores = new Set<(evento: { tipo: string; datos: unknown }) => void>();
  return {
    id: "social",
    capa: "social",
    leer: async () => {
      const grafo = construirSocial(await cargar());
      for (const cb of suscriptores) {
        try {
          cb({ tipo: "fuente_leida", datos: { fuenteId: "social", nodos: grafo.nodos.size } });
        } catch {
          // un suscriptor roto no frena la lectura
        }
      }
      return grafo;
    },
    suscribir: (callback) => {
      suscriptores.add(callback);
      return () => {
        suscriptores.delete(callback);
      };
    },
  };
}

export const fuenteSocial = crearFuenteSocial();
