/**
 * Ámbitos de Cerebros › Neuronas (CER1128C). PURO: reparte lo que YA existe en cuatro secciones.
 *
 *  - «Mis neuronas»: las filas de `listNeurons()` (la lista es de tu cuenta por RLS) → rol «dueño».
 *  - «Mis nodos privados»: tus cerebros de ámbito cuenta/perfil con sus servidores → «dueño».
 *  - «Públicas que administro»: cerebros de grupo/comunidad/página cuyo dueño eres tú → «administro».
 *  - «Públicas de las que formo parte»: cerebros públicos de otra cuenta compartidos contigo → «participo».
 *
 * Un «nodo» aquí es un cerebro con sus servidores (`Brain`): no hay otro registro de nodos en el repo.
 * Si la fuente de nodos no se ha cargado (`nodos === null`) las tres secciones de nodos salen vacías con
 * `motivo: 'sin fuente todavía'`; nunca se rellena con datos inventados. `enLinea` de un nodo es `null`
 * (no hay presencia de nodos): solo las neuronas lo saben.
 */

import { aparatosDe } from "@/lib/neurons/aparatos-de-neurona";
import { ALCANCES_PRIVADOS, ALCANCES_PUBLICOS } from "@/lib/cerebros/pestanas";
import type { Neuron } from "@/lib/neurons/neurons";

export type Ambito = "mias" | "nodosPrivados" | "publicasAdministro" | "publicasParticipo";
export type Rol = "dueño" | "administro" | "participo";

/** Lo mínimo que se lee de un cerebro (`Brain`); `servers` solo se cuenta. */
export interface NodoFuente {
  id: string;
  name: string;
  scope?: string | null;
  owner?: string | null;
  servers?: readonly unknown[] | null;
}

export interface ElementoAmbito {
  id: string;
  nombre: string;
  tipo: "neurona" | "nodo";
  ambito: Ambito;
  /** `null` = no hay dato de presencia (nodos). */
  enLinea: boolean | null;
  /** Aparatos (neuronas) o servidores (nodos) que se conocen de verdad. */
  aparatos: number;
  rol: Rol;
}

export interface SeccionAmbito {
  items: ElementoAmbito[];
  /** Presente solo cuando la sección está vacía por falta de fuente (no por no haber nada). */
  motivo?: "sin fuente todavía";
}

export type Ambitos = Record<Ambito, SeccionAmbito>;

/** Minúsculas y sin acentos, para buscar «camara» y encontrar «Cámara». */
export const sinAcentos = (t: string): string => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export function agruparPorAmbito(neuronas: readonly Neuron[], nodos: readonly NodoFuente[] | null, yo: string | null): Ambitos {
  const res: Ambitos = {
    mias: { items: [] },
    nodosPrivados: { items: [] },
    publicasAdministro: { items: [] },
    publicasParticipo: { items: [] },
  };
  for (const n of neuronas) {
    res.mias.items.push({ id: n.id, nombre: n.name, tipo: "neurona", ambito: "mias", enLinea: n.online === true, aparatos: aparatosDe(n.capabilities).length, rol: "dueño" });
  }
  if (nodos === null) {
    for (const k of ["nodosPrivados", "publicasAdministro", "publicasParticipo"] as const) res[k].motivo = "sin fuente todavía";
    return res;
  }
  for (const b of nodos) {
    const scope = b.scope ?? "account";
    const esMio = !b.owner || (yo !== null && b.owner === yo);
    const publico = ALCANCES_PUBLICOS.includes(scope);
    const base = { id: b.id, nombre: b.name, tipo: "nodo" as const, enLinea: null, aparatos: b.servers?.length ?? 0 };
    if (esMio && ALCANCES_PRIVADOS.includes(scope)) res.nodosPrivados.items.push({ ...base, ambito: "nodosPrivados", rol: "dueño" });
    else if (esMio && publico) res.publicasAdministro.items.push({ ...base, ambito: "publicasAdministro", rol: "administro" });
    else if (!esMio && publico) res.publicasParticipo.items.push({ ...base, ambito: "publicasParticipo", rol: "participo" });
  }
  return res;
}

/** Filtra las cuatro secciones con una sola búsqueda (nombre y rol, sin acentos ni mayúsculas). */
export function filtrarAmbitos(a: Ambitos, q: string): Ambitos {
  const t = sinAcentos(q);
  if (!t) return a;
  const pasa = (e: ElementoAmbito) => sinAcentos(`${e.nombre} ${e.rol} ${e.tipo}`).includes(t);
  const f = (s: SeccionAmbito): SeccionAmbito => ({ ...s, items: s.items.filter(pasa) });
  return { mias: f(a.mias), nodosPrivados: f(a.nodosPrivados), publicasAdministro: f(a.publicasAdministro), publicasParticipo: f(a.publicasParticipo) };
}
