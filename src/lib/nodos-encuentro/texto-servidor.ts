/**
 * texto-servidor — por qué servidor van DE VERDAD las señales y los medios (NEN1222L). Puro.
 * Contrato: `architecture/nodo-encuentro-1222.md` §1: la ventana dice lo medido, no lo elegido.
 * Un relé es «del nodo» o «global» solo si lo dice la URL de su servidor; si no se sabe de quién es, se dice «un servidor de
 * retransmisión». Sirve igual para llamadas (con audio y vídeo) y para estaciones (solo señales).
 */
import type { TipoCanal } from "@/lib/estaciones/sesion-en-vivo";
import { esquemaYHost } from "@/lib/llamadas/resumen-ice";
import { resumenIce } from "@/lib/network/estadisticas-ice";

export const SIN_MEDIR = "Aún sin medir";

/** Un servidor cuyas direcciones se conocen: un nodo de encuentro o, sin `nodo`, el global de StarSeed. */
export interface ServidorConocido { nodo?: { nombre?: string; tuyo?: boolean }; urls: readonly string[] }
export type Camino = { por: "directo" | "global" | "rele" } | { por: "nodo"; nombre?: string; tuyo?: boolean };
/** Un canal de señales. Los de una estación (`foto().canales`) valen tal cual; con `url` se sabe además de quién es el relé. */
export interface CanalVivo { tipo: TipoCanal | "nodo"; abierto: boolean; url?: string | null }
/** `audio`/`video`: `null` = lo hay y no se ha medido; sin indicar = no lo hay (una estación, una llamada sin vídeo). */
export interface Medido { canales: readonly CanalVivo[]; audio?: Camino | null; video?: Camino | null }

const sinParametros = (url: string) => url.trim().toLowerCase().split("?")[0];

function hostDe(url: string): string | null {
  const ice = esquemaYHost(url);
  if (ice) return ice.slice(ice.indexOf(":") + 1).toLowerCase();
  try {
    return new URL(url).hostname.replace(/^\[|\]$/g, "").toLowerCase() || null;
  } catch {
    return null;
  }
}

/** De quién es ese servidor, por su dirección: la exacta manda; si no, la máquina, y solo si no hay dos candidatos. */
export function caminoDeServidor(url: string | null | undefined, conocidos: readonly ServidorConocido[]): Camino {
  const host = url ? hostDe(url) : null;
  if (!url || !host) return { por: "rele" };
  const exactos = conocidos.filter((s) => s.urls.some((u) => sinParametros(u) === sinParametros(url)));
  const posibles = exactos.length ? exactos : conocidos.filter((s) => s.urls.some((u) => hostDe(u) === host));
  if (posibles.length !== 1) return { por: "rele" };
  const { nodo } = posibles[0];
  return nodo ? { por: "nodo", ...nodo } : { por: "global" };
}

/** Por dónde va una conexión según su par ICE elegido (`getStats`). `null` = no hay un par que funcione. */
export function caminoDePar(informe: { forEach(cb: (v: Record<string, unknown>) => void): void }, conocidos: readonly ServidorConocido[]): Camino | null {
  const porId = new Map<unknown, Record<string, unknown>>();
  informe.forEach((v) => porId.set(v.id, v));
  const { parElegido, tipoLocal, tipoRemoto } = resumenIce(Array.from(porId.values()), 0);
  if (!tipoLocal || !tipoRemoto) return null;
  if (tipoLocal === "relay") {
    const url = porId.get(porId.get(parElegido)?.localCandidateId)?.url;
    return caminoDeServidor(typeof url === "string" ? url : null, conocidos);
  }
  // El relé lo puso el otro aparato: se sabe que lo hay, no de quién es.
  return tipoRemoto === "relay" ? { por: "rele" } : { por: "directo" };
}

function caminoDeCanal(c: CanalVivo, conocidos: readonly ServidorConocido[]): Camino {
  if (c.tipo === "local") return { por: "directo" };
  if (c.tipo === "internet") return { por: "global" };
  const camino = caminoDeServidor(c.url, conocidos);
  return c.tipo === "nodo" && camino.por !== "nodo" ? { por: "nodo" } : camino;
}

function nombreNodo(c: { nombre?: string; tuyo?: boolean }): string {
  if (!c.nombre) return c.tuyo ? "tu nodo" : "un nodo de encuentro";
  return `${c.tuyo ? "tu" : "el"} nodo ${c.nombre}`;
}

function porDonde(c: Camino): string {
  if (c.por === "directo") return "por enlace directo entre aparatos";
  if (c.por === "nodo") return `por ${nombreNodo(c)}`;
  return c.por === "global" ? "por el servidor global de StarSeed" : "por un servidor de retransmisión";
}

function textoMedio(que: string, c: Camino | null): string {
  if (!c) return `${que}: ${SIN_MEDIR.toLowerCase()}`;
  if (c.por === "directo") return `${que} directo entre aparatos`;
  const quien = c.por === "nodo" ? `de ${nombreNodo(c)}` : c.por === "global" ? "del servidor global de StarSeed" : "de un servidor de retransmisión";
  return `${que} a través ${quien.replace(/^de el /, "del ")}, cifrado`; // DTLS: quien retransmite no lo puede leer
}

/** «Señales por tu nodo Maggabox · audio directo entre aparatos». Solo cuentan los canales abiertos ahora. */
export function textoServidor(m: Medido, conocidos: readonly ServidorConocido[]): string {
  const senales = Array.from(new Set(m.canales.filter((c) => c.abierto).map((c) => porDonde(caminoDeCanal(c, conocidos)))));
  if (!senales.length && !m.audio && !m.video) return SIN_MEDIR;
  const partes = [senales.length ? `Señales ${senales.join(" y ")}` : textoMedio("Señales", null)];
  const audio = m.audio === undefined ? null : textoMedio("audio", m.audio);
  const video = m.video === undefined ? null : textoMedio("vídeo", m.video);
  if (audio && video && audio.slice("audio".length) === video.slice("vídeo".length)) partes.push(textoMedio("audio y vídeo", m.audio ?? null));
  else partes.push(...[audio, video].filter((t): t is string => t !== null));
  return partes.join(" · ");
}

/** Una línea si con todos va igual; si no, una por persona. */
export function lineasPorParticipante(lista: ReadonlyArray<{ nombre: string; texto: string }>): string[] {
  const iguales = lista.every((l) => l.texto === lista[0].texto);
  return iguales ? lista.slice(0, 1).map((l) => l.texto) : lista.map((l) => `${l.nombre}: ${l.texto}`);
}
