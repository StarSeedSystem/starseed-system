/**
 * extras-llamada — el nodo elegido dentro de una llamada (NEN1222F). Contrato: `architecture/nodo-encuentro-1222.md` §1 y §3.
 * Sin React. El nodo AÑADE un camino (canal de señales y TURN); solo «Únicamente mi nodo» quita el servidor global.
 * Lo directo entre aparatos se conserva siempre. `texto` cuenta lo que se midió al preguntar al nodo: que contestó o que no;
 * nunca que la llamada ya vaya por él.
 */
import { contieneTurn } from "@/lib/llamadas/ice";
import type { ConexionCanal } from "@/lib/llamadas/senalizacion";
import { abrirCanalLlamadaPorNodo, type OpcionesCanalNodo } from "@/lib/nodos-encuentro/canal-llamada-nodo";
import {
  crearInvitacionNodo, leerInvitacionNodo, motivoNoUsable, pedirTurn, probarNodo,
  type AjusteSesion, type InvitacionNodo, type NodoEncuentro, type OpcionesNodo,
} from "@/lib/nodos-encuentro/nodos";

/** Lo que se espera al nodo en total (pase y TURN) antes de seguir sin él. */
export const ESPERA_NODO_MS = 4_000;

export type DepsNodoLlamada = Omit<OpcionesNodo, "timeoutMs"> & Pick<OpcionesCanalNodo, "WebSocketImpl" | "poner" | "quitar" | "ahora">;

interface NodoListo {
  /** Viaja a la otra persona en el timbre o en el adjunto. Lleva un pase, nunca el token. */
  invitacion: InvitacionNodo;
  canal: (sesionId: string, clave: string) => ConexionCanal;
  /** Solo los del nodo (vacío si no retransmite). */
  iceServers: RTCIceServer[];
  soloNodo: boolean;
  texto: string;
}
/** Se pidió un nodo y no se puede usar: con `soloNodo` no se llama; sin él se sigue por lo demás. `texto` dice por qué. */
interface NodoFallido { invitacion: null; canal: null; iceServers: []; soloNodo: boolean; texto: string }
export type NodoLlamada = NodoListo | NodoFallido;

/** Lo que el motor de la llamada necesita saber de sus caminos. */
export interface CaminosLlamada {
  iceServers: RTCIceServer[];
  hayTurn: boolean;
  tema: string | null;
  resolverTema?: () => Promise<string | null>;
  canalesDirectos?: () => ConexionCanal[];
}

const enMinuscula = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function fallido(soloNodo: boolean, motivo: string, noSeHizo: string): NodoFallido {
  const final = soloNodo ? `${noSeHizo}: esta llamada es solo por el nodo.` : "La llamada sigue por los otros caminos.";
  return { invitacion: null, canal: null, iceServers: [], soloNodo, texto: `${motivo} ${final}` };
}

function listo(invitacion: InvitacionNodo, iceServers: RTCIceServer[], deps: DepsNodoLlamada): NodoListo {
  const { WebSocketImpl, poner, quitar, ahora } = deps;
  return {
    invitacion,
    canal: (sesionId, clave) => abrirCanalLlamadaPorNodo({ invitacion, sesionId, clave, WebSocketImpl, poner, quitar, ahora }),
    iceServers,
    soloNodo: invitacion.m === "solo-nodo",
    texto: `El nodo «${invitacion.n}» contesta${iceServers.length ? "" : ", sin retransmisión de audio y vídeo"}.`,
  };
}

/**
 * Quien llama: prepara el nodo de «Servidor de la sesión». `null` = no se eligió ninguno (`auto` o `global`) y no cambia nada.
 * Nunca lanza y no tarda más de `ESPERA_NODO_MS`.
 */
export async function prepararNodoLlamada(ajuste: AjusteSesion, nodos: NodoEncuentro[], deps: DepsNodoLlamada = {}): Promise<NodoLlamada | null> {
  const modo = ajuste.servidor;
  if (modo !== "nodo" && modo !== "solo-nodo") return null;
  const falla = (motivo: string) => fallido(modo === "solo-nodo", motivo, "No se ha llamado");
  const nodo = nodos.find((n) => n.id === ajuste.nodoId);
  if (!nodo) return falla("El nodo elegido ya no está en tu lista.");
  const ahora = deps.ahora ?? Date.now;
  const limite = ahora() + ESPERA_NODO_MS;
  const r = await crearInvitacionNodo(nodo, { modo }, { ...deps, timeoutMs: ESPERA_NODO_MS });
  if (!r.ok) return falla(`El nodo «${nodo.nombre}» no está disponible: ${enMinuscula(r.motivo)}`);
  // Ya contestó: si el TURN no llega a tiempo o no lo ofrece, sigue valiendo para las señales.
  const { u, s, p } = r.invitacion;
  const turn = await pedirTurn(u, s, p, { ...deps, timeoutMs: Math.max(1, limite - ahora()) });
  return listo(r.invitacion, turn.ok ? turn.iceServers : [], deps);
}

/**
 * Quien contesta: usa el nodo de la invitación, sin guardarlo. `null` = no hay invitación válida (una versión anterior no la
 * manda) y se contesta por los caminos de siempre.
 */
export async function nodoDeInvitacion(inv: unknown, deps: DepsNodoLlamada = {}): Promise<NodoLlamada | null> {
  const invitacion = leerInvitacionNodo(inv);
  if (!invitacion) return null;
  const falla = (motivo: string) =>
    fallido(invitacion.m === "solo-nodo", `El nodo «${invitacion.n}» no está disponible: ${enMinuscula(motivo)}`, "No se ha entrado");
  const noUsable = motivoNoUsable(invitacion.u, deps.protocoloPagina);
  if (noUsable) return falla(noUsable);
  const o = { ...deps, timeoutMs: ESPERA_NODO_MS };
  // «No da TURN» y «no contesta» son cosas distintas: solo la segunda deja fuera al nodo.
  const [turn, salud] = await Promise.all([pedirTurn(invitacion.u, invitacion.s, invitacion.p, o), probarNodo(invitacion.u, o)]);
  if (!turn.ok && !salud.ok) return falla(salud.motivo);
  return listo(invitacion, turn.ok ? turn.iceServers : [], deps);
}

/** Suma el nodo a los caminos de la llamada. Sin nodo (o si falló), devuelve los mismos. */
export function conNodo(base: CaminosLlamada, nodo: NodoLlamada | null, sesionId: string, clave: string): CaminosLlamada {
  if (!nodo?.invitacion) return base;
  const { canal, soloNodo } = nodo;
  const iceServers = soloNodo ? nodo.iceServers : [...nodo.iceServers, ...base.iceServers];
  return {
    iceServers,
    hayTurn: contieneTurn(nodo.iceServers) || (!soloNodo && base.hayTurn),
    tema: soloNodo ? null : base.tema,
    resolverTema: soloNodo ? undefined : base.resolverTema,
    // Delante: el motor busca a cada persona desde el último canal, así que un enlace directo gana al nodo; y si hay más
    // enlaces de los que caben, el que sobra no es el nodo.
    canalesDirectos: () => [canal(sesionId, clave), ...(base.canalesDirectos?.() ?? [])],
  };
}
