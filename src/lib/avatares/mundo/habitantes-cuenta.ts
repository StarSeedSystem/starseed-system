"use client";

/**
 * Lee los habitantes REALES de la cuenta (Ola 1025U · U1): personalidades de la cuenta + bots de las
 * entidades en las que la persona gestiona + agentes de grupo (agentes suyos atados a un grupo o página
 * en un ámbito público). Si una fuente no responde (sin sesión, sin red), las demás siguen y se dice
 * cuál falló; nunca se rellena con gente inventada.
 *
 * Lo que toca la red o la base (Supabase, la tabla de bots) se carga con `import()`: esto cuelga del
 * mundo, no del layout raíz.
 */
import type { AgenteMundoRef } from "./agente-mundo";
import { habitantesDeFuentes, type FuenteAgenteGrupo, type FuenteBot } from "./habitantes";
import { registrarFallo } from "@/lib/avatares/movimiento/daemon";
import { listPersonalityProfiles } from "@/lib/aurora/personalities";
import { listBindings, listPersonalAgents } from "@/lib/agents/store";
import { esBindingPrivado } from "@/lib/agents/agentes-grupo";

export interface EntidadMundo {
  tipo: "grupo" | "pagina";
  id: string;
  nombre: string;
}

/** Lo que el lector necesita del exterior; cada pieza se puede sustituir en las pruebas. */
export interface ServiciosHabitantes {
  personalidades: () => Array<{ id: string; name: string }>;
  /** `null` = sin sesión (no se pueden saber las entidades). */
  entidades: () => Promise<EntidadMundo[] | null>;
  botsDeEntidad: (e: EntidadMundo) => Promise<FuenteBot[]>;
  agentesGrupo: () => FuenteAgenteGrupo[];
  cuentaId: () => Promise<string>;
}

export interface HabitantesLeidos {
  agentes: AgenteMundoRef[];
  /** Entidades que gestiona la persona (para elegir el grupo de un escenario). */
  entidades: EntidadMundo[];
  /** Frases para la interfaz: qué fuente no se pudo leer y por qué. */
  avisos: string[];
  sinSesion: boolean;
}

/** Tope de entidades cuyos bots se leen de una vez (cada una es una consulta). */
const MAX_ENTIDADES = 20;

/** Sin respuesta en este tiempo se devuelve lo local: el mundo no se queda «Poblando…». */
const TIEMPO_MAXIMO_MS = 2500;

export interface OpcionesLecturaHabitantes {
  /** Tiempo máximo por fuente antes de seguir con lo que haya (por defecto 2500 ms). */
  tiempoMaximoMs?: number;
}

const TIEMPO_AGOTADO = Symbol("tiempo-agotado");

/** Corre `f` sin pasar de `ms`; al agotarse resuelve el centinela en vez de esperar para siempre. */
function conTiempoMaximo<T>(p: Promise<T>, ms: number): Promise<T | typeof TIEMPO_AGOTADO> {
  if (!Number.isFinite(ms) || ms <= 0) return p;
  return new Promise((resolver, rechazar) => {
    const reloj = setTimeout(() => resolver(TIEMPO_AGOTADO), ms);
    p.then(
      (valor) => {
        clearTimeout(reloj);
        resolver(valor);
      },
      (error) => {
        clearTimeout(reloj);
        rechazar(error);
      },
    );
  });
}

type Lectura<T> = { ok: true; valor: T } | { ok: false; motivo: "tiempo" | "fallo" };

async function leerConTiempo<T>(f: () => T | Promise<T>, contexto: string, ms: number): Promise<Lectura<T>> {
  try {
    const r = await conTiempoMaximo(Promise.resolve().then(f), ms);
    if (r === TIEMPO_AGOTADO) return { ok: false, motivo: "tiempo" };
    return { ok: true, valor: r as T };
  } catch (error) {
    registrarFallo(contexto, error);
    return { ok: false, motivo: "fallo" };
  }
}

/** Aviso honesto según se haya agotado el tiempo o fallado la fuente. */
function avisoDeFuente(lectura: Lectura<unknown>, que: string): string {
  return lectura.ok || lectura.motivo === "fallo"
    ? `No se pudieron leer ${que}.`
    : `No se pudieron leer ${que} a tiempo: se sigue con lo que hay en este aparato.`;
}

const SERVICIOS_REALES: ServiciosHabitantes = {
  personalidades: () => listPersonalityProfiles().map((p) => ({ id: p.id, name: p.name })),
  entidades: async () => {
    const { misEntidades } = await import("@/lib/genesis/entidades");
    const r = await misEntidades();
    if (!r.ok) return null;
    return r.lista.map((e) => ({ tipo: e.tipo, id: e.id, nombre: e.nombre }));
  },
  botsDeEntidad: async (e) => {
    const [{ createClient }, { botDeFila }] = await Promise.all([
      import("@/utils/supabase/client"),
      import("@/components/astraura-bots/bots-entidad"),
    ]);
    const r = await createClient().from("astraura_bots").select("*").eq("dueno_tipo", e.tipo).eq("dueno_id", e.id).limit(50);
    if (r.error) throw new Error(r.error.message);
    const filas = (r.data ?? []) as Record<string, unknown>[];
    return filas.map((f) => {
      const { bot } = botDeFila(f, { tipo: e.tipo, id: e.id, slug: e.id, nombre: e.nombre }, false);
      return { id: bot.id, nombre: bot.nombre, dueno: bot.dueno, activo: bot.activo, cuerpo: { avatarRef: bot.cuerpo.avatarRef } };
    });
  },
  agentesGrupo: () => {
    const agentes = new Map(listPersonalAgents().map((a) => [a.id, a] as const));
    const salida: FuenteAgenteGrupo[] = [];
    for (const b of listBindings()) {
      if ((b.targetType !== "group" && b.targetType !== "page") || esBindingPrivado(b)) continue;
      const a = agentes.get(b.agentId);
      if (!a) continue;
      salida.push({ id: a.id, name: a.name, grupoId: b.targetId, entidadTipo: b.targetType === "page" ? "pagina" : "grupo" });
    }
    return salida;
  },
  cuentaId: async () => {
    const { createClient } = await import("@/utils/supabase/client");
    const { data } = await createClient().auth.getSession();
    return data.session?.user?.id ?? "local";
  },
};

export async function leerHabitantesDeCuenta(
  servicios: Partial<ServiciosHabitantes> = {},
  opciones: OpcionesLecturaHabitantes = {},
): Promise<HabitantesLeidos> {
  const s: ServiciosHabitantes = { ...SERVICIOS_REALES, ...servicios };
  const avisos: string[] = [];
  const ms = opciones.tiempoMaximoMs ?? TIEMPO_MAXIMO_MS;

  const [rCuenta, rPersonalidades, rAgentes, rEntidades] = await Promise.all([
    leerConTiempo(() => s.cuentaId(), "mundo.cuenta", ms),
    leerConTiempo(() => s.personalidades(), "mundo.personalidades", ms),
    leerConTiempo(() => s.agentesGrupo(), "mundo.agentes-grupo", ms),
    leerConTiempo(() => s.entidades(), "mundo.entidades", ms),
  ]);

  const cuentaId = rCuenta.ok ? rCuenta.valor : "local";
  const personalidades = rPersonalidades.ok ? rPersonalidades.valor : [];
  const agentesGrupo = rAgentes.ok ? rAgentes.valor : [];
  if (!rPersonalidades.ok) avisos.push(avisoDeFuente(rPersonalidades, "las personalidades de este aparato"));
  if (!rAgentes.ok) avisos.push(avisoDeFuente(rAgentes, "tus agentes de grupo"));
  if (!rEntidades.ok) avisos.push(avisoDeFuente(rEntidades, "tus grupos y páginas"));

  // `null` significa «sin sesión»; si la lectura falló o se agotó el tiempo no lo sabemos, así que no se finge.
  const sinSesion = rEntidades.ok && rEntidades.valor === null;
  const entidades = (rEntidades.ok ? (rEntidades.valor ?? []) : []).slice(0, MAX_ENTIDADES);
  if (sinSesion && !avisos.some((a) => a.includes("grupos y páginas"))) {
    avisos.push("Sin sesión: solo se ven las personalidades y los agentes de este aparato. Inicia sesión para traer los bots de tus grupos y páginas.");
  }

  const botsLeidos = await conTiempoMaximo(Promise.allSettled(entidades.map((e) => s.botsDeEntidad(e))), ms);
  const bots: FuenteBot[] = [];
  if (botsLeidos === TIEMPO_AGOTADO) {
    avisos.push("No se pudieron leer los bots de tus entidades a tiempo: se sigue con las personalidades y los agentes de grupo.");
  } else {
    let fallidas = 0;
    botsLeidos.forEach((r) => {
      if (r.status === "fulfilled") bots.push(...r.value);
      else {
        fallidas += 1;
        registrarFallo("mundo.bots-entidad", r.reason);
      }
    });
    if (fallidas > 0) {
      avisos.push(`No se pudieron leer los bots de ${fallidas} ${fallidas === 1 ? "entidad" : "entidades"}.`);
    }
  }

  return {
    agentes: habitantesDeFuentes({ cuentaId, personalidades, bots, agentesGrupo }),
    entidades,
    avisos,
    sinSesion,
  };
}

/** Los habitantes de la cuenta como lista de `AgenteMundoRef`. */
export async function habitantesDeCuenta(servicios: Partial<ServiciosHabitantes> = {}): Promise<AgenteMundoRef[]> {
  return (await leerHabitantesDeCuenta(servicios)).agentes;
}
