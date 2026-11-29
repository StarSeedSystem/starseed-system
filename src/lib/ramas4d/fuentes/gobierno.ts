import type { Observador } from "../alcance";
import type { AlcanceNodo, Arista, Nodo } from "../modelo";
import type { Fuente } from "./tipos";
import { idNodoEntidad, idNodoObservador, nodoObservador } from "./entidades";

/** Subconjuntos de `Proposal`, `ProposalVote` y `Delegation` (src/lib/governance) que el motor necesita. */
export interface PropuestaEntrada {
  id: string;
  scope: string;
  scope_ref: string | null;
  author: string;
  title: string;
  status: string;
  created_at: string;
  resolved_at?: string | null;
}
export interface VotoEntrada {
  proposal_id: string;
  voter: string;
  weight: number;
}
export interface DelegacionEntrada {
  delegator_user: string;
  delegate_user: string;
  topic: string;
  expires_at: string;
  revoked_at?: string | null;
}
export interface DatosGobierno {
  propuestas: PropuestaEntrada[];
  votos: VotoEntrada[];
  delegaciones: DelegacionEntrada[];
}

function alcanceDe(p: PropuestaEntrada): { alcance: AlcanceNodo; dueno: string } {
  switch (p.scope) {
    case "global":
      return { alcance: "publico", dueno: p.author };
    case "group":
      return p.scope_ref ? { alcance: "grupo", dueno: p.scope_ref } : { alcance: "privado", dueno: p.author };
    case "page":
    case "community":
      return p.scope_ref ? { alcance: "comunidad", dueno: p.scope_ref } : { alcance: "privado", dueno: p.author };
    default:
      // mensaje, cuenta o ámbito desconocido: solo para quien la escribió.
      return { alcance: "privado", dueno: p.author };
  }
}

const PESO_POR_ESTADO: Record<string, number> = { open: 1, passed: 0.8, executed: 0.7, rejected: 0.4, expired: 0.3, failed: 0.3 };

export function mapearPropuestaANodo(p: PropuestaEntrada, votos: number): Nodo {
  const t = Date.parse(p.created_at);
  const tiempo = Number.isFinite(t) ? t : 0;
  const fin = p.resolved_at ? Date.parse(p.resolved_at) : NaN;
  const { alcance, dueno } = alcanceDe(p);
  return {
    id: `prop:${p.id}`,
    tipo: "propuesta",
    titulo: p.title,
    formato: "documento",
    ref: `/gobernanza/propuestas/${p.id}`,
    alcance,
    dueno,
    capas: ["gobierno", p.scope],
    t_creado: tiempo,
    t_actividad: Number.isFinite(fin) ? fin : tiempo,
    peso: PESO_POR_ESTADO[p.status] ?? 0.5,
    tema: p.scope,
    etiquetas: [p.status, `votos:${votos}`],
  };
}

export function construirGobierno(
  datos: DatosGobierno,
  observador: Observador,
  ahora: number
): { nodos: Map<string, Nodo>; aristas: Arista[] } {
  const nodos = new Map<string, Nodo>();
  const aristas: Arista[] = [];
  const yo = idNodoObservador(observador.id);
  const asegurarYo = () => {
    if (!nodos.has(yo)) nodos.set(yo, nodoObservador(observador.id, ahora));
  };
  const conteo = new Map<string, number>();
  for (const v of datos.votos) conteo.set(v.proposal_id, (conteo.get(v.proposal_id) ?? 0) + 1);

  for (const p of datos.propuestas) {
    const nodo = mapearPropuestaANodo(p, conteo.get(p.id) ?? 0);
    nodos.set(nodo.id, nodo);
    if (p.scope_ref && nodo.alcance !== "privado") {
      aristas.push({ de: idNodoEntidad(p.scope_ref), a: nodo.id, tipo: "contiene", t: nodo.t_creado, intensidad: 0.9 });
    }
  }
  // Solo el voto propio: los de otras personas no se dibujan como aristas ni nodos.
  for (const v of datos.votos) {
    if (v.voter !== observador.id || !nodos.has(`prop:${v.proposal_id}`)) continue;
    asegurarYo();
    aristas.push({ de: yo, a: `prop:${v.proposal_id}`, tipo: "vota", t: ahora, intensidad: Math.min(1, Math.max(0.1, v.weight)) });
  }
  // Delegaciones propias activas, hacia un nodo privado del observador.
  for (const d of datos.delegaciones) {
    const vigente = !d.revoked_at && Date.parse(d.expires_at) > ahora;
    if (d.delegator_user !== observador.id || !vigente) continue;
    asegurarYo();
    const id = `delegado:${d.delegate_user}:${d.topic}`;
    nodos.set(id, {
      id,
      tipo: "delegado",
      titulo: "Delegación de voto",
      formato: "enlace",
      ref: "/gobernanza/delegaciones",
      alcance: "privado",
      dueno: observador.id,
      capas: ["gobierno", "delegacion"],
      t_creado: ahora,
      t_actividad: ahora,
      peso: 0.6,
      tema: d.topic,
      etiquetas: ["delegacion"],
    });
    aristas.push({ de: yo, a: id, tipo: "delegacion", t: ahora, intensidad: 0.7 });
  }
  return { nodos, aristas };
}

async function cargarGobiernoDelOS(): Promise<DatosGobierno> {
  const [{ listMyDelegations }, { createClient }] = await Promise.all([
    import("@/lib/governance/delegations"),
    import("@/utils/supabase/client"),
  ]);
  const supabase = createClient();
  // RLS ya limita las propuestas a lo que la persona puede ver; solo se piden sus votos.
  const { data: au } = await supabase.auth.getUser();
  const uid = au?.user?.id;
  const [prop, votos, delegaciones] = await Promise.all([
    supabase
      .from("proposals")
      .select("id, scope, scope_ref, author, title, status, created_at, resolved_at")
      .order("created_at", { ascending: false })
      .limit(200),
    uid
      ? supabase.from("proposal_votes").select("proposal_id, voter, weight").eq("voter", uid)
      : Promise.resolve({ data: [] }),
    listMyDelegations(),
  ]);
  return {
    propuestas: (prop.data as PropuestaEntrada[] | null) ?? [],
    votos: (votos.data as VotoEntrada[] | null) ?? [],
    delegaciones,
  };
}

export function crearFuenteGobierno(
  cargar: () => Promise<DatosGobierno> = cargarGobiernoDelOS
): Fuente {
  const suscriptores = new Set<(evento: { tipo: string; datos: unknown }) => void>();
  return {
    id: "gobierno",
    capa: "gobierno",
    leer: async (observador) => {
      const grafo = construirGobierno(await cargar(), observador, Date.now());
      for (const cb of suscriptores) {
        try {
          cb({ tipo: "fuente_leida", datos: { fuenteId: "gobierno", nodos: grafo.nodos.size } });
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

export const fuenteGobierno = crearFuenteGobierno();
