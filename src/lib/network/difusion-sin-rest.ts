/*
 * difusion-sin-rest — ninguna difusión («broadcast») del navegador sale por REST. (DIR1129C)
 *
 * `channel.send()` de supabase-js, cuando el canal NO puede empujar por el websocket (socket caído o canal sin unir),
 * manda el mensaje por `POST /realtime/v1/api/broadcast`: UNA petición REST por mensaje. Ese envío usa el `fetch` del
 * cliente de tiempo real, no el del cliente de datos: no pasaba por el guardián de consumo, así que ni el presupuesto
 * ni el freno lo paraban. Medido el 29-11-2026: 7.412 de las 26.232 peticiones del día salieron así desde la app de la
 * Mac (el 28 % del presupuesto diario) y siguieron saliendo con el freno puesto.
 *
 * Este `fetch` se le da al cliente de tiempo real. Lo que no es esa ruta pasa tal cual. Una difusión por REST NO sale:
 * se guarda (cola corta) y se entrega por el websocket en cuanto su canal vuelve a estar unido; si en 10 s no lo está,
 * se descarta. A quien envía se le contesta «aceptado» (202), que es lo que significaba antes. Coste en la nube: cero.
 */

export const RUTA_DIFUSION_REST = "/realtime/v1/api/broadcast";
/** Lo que espera un mensaje a que su canal vuelva a estar unido antes de descartarse. */
export const ESPERA_MAX_MS = 10_000;
export const PASO_MS = 400;
export const COLA_MAX = 60;

export interface CanalDifusion {
  topic?: unknown;
  subTopic?: unknown;
  state?: unknown;
  socket?: { isConnected?: () => boolean } | null;
  send(m: { type: "broadcast"; event: string; payload: unknown }): unknown;
}

export interface MensajeDifusion {
  topic: string;
  event: string;
  payload: unknown;
}

export interface ContadoresDifusion {
  diferidas: number;
  entregadas: number;
  descartadas: number;
  enCola: number;
}

export interface DepsFetchDifusion {
  /** El `fetch` de siempre para todo lo que no sea una difusión por REST. */
  base: typeof fetch;
  /** Los canales vivos del cliente (`cliente.getChannels()`). */
  canales: () => CanalDifusion[];
  ahora?: () => number;
  programar?: (fn: () => void, ms: number) => unknown;
}

/** ¿Es el envío de una difusión por REST? (cualquier otro uso de esa ruta pasa tal cual) */
export function esDifusionRest(url: string, metodo: string): boolean {
  if (metodo.toUpperCase() !== "POST") return false;
  const sinConsulta = url.split("?")[0].split("#")[0];
  return sinConsulta.endsWith(RUTA_DIFUSION_REST);
}

/** Los mensajes del cuerpo `{ messages: [{ topic, event, payload }] }`; lo que no encaja se ignora. Pura. */
export function leerMensajes(cuerpo: unknown): MensajeDifusion[] {
  let datos: unknown = cuerpo;
  if (typeof cuerpo === "string") {
    try {
      datos = JSON.parse(cuerpo);
    } catch {
      return [];
    }
  }
  const lista = datos && typeof datos === "object" ? (datos as { messages?: unknown }).messages : null;
  if (!Array.isArray(lista)) return [];
  const salida: MensajeDifusion[] = [];
  for (const m of lista) {
    if (!m || typeof m !== "object") continue;
    const { topic, event, payload } = m as { topic?: unknown; event?: unknown; payload?: unknown };
    if (typeof topic !== "string" || !topic || typeof event !== "string" || !event) continue;
    salida.push({ topic, event, payload });
  }
  return salida;
}

/** ¿El canal puede empujar por el websocket? Unido y, si se puede saber, con el socket conectado. Pura. */
export function canalPuedeEmpujar(c: CanalDifusion | null | undefined): boolean {
  if (!c || String(c.state) !== "joined") return false;
  const conectado = c.socket?.isConnected;
  if (typeof conectado !== "function") return true;
  try {
    return conectado.call(c.socket) === true;
  } catch {
    return false;
  }
}

/** El canal de un tema: el cuerpo REST lleva el tema sin el prefijo `realtime:` que sí lleva `channel.topic`. Pura. */
export function canalDeTema(canales: CanalDifusion[], tema: string): CanalDifusion | null {
  return canales.find((c) => c.subTopic === tema || c.topic === `realtime:${tema}` || c.topic === tema) ?? null;
}

export interface FetchSinDifusionRest {
  fetch: typeof fetch;
  contadores(): ContadoresDifusion;
  /** Para pruebas: una vuelta de entrega ahora mismo. */
  vaciar(): void;
}

export function crearFetchSinDifusionRest(deps: DepsFetchDifusion): FetchSinDifusionRest {
  const ahora = deps.ahora ?? Date.now;
  const programar = deps.programar ?? ((fn: () => void, ms: number) => setTimeout(fn, ms));
  let cola: Array<MensajeDifusion & { t: number }> = [];
  let programado = false;
  const n = { diferidas: 0, entregadas: 0, descartadas: 0 };

  function vaciar(): void {
    programado = false;
    const t = ahora();
    let canales: CanalDifusion[] = [];
    try {
      canales = deps.canales();
    } catch {
      canales = [];
    }
    const quedan: typeof cola = [];
    for (const m of cola) {
      const c = canalDeTema(canales, m.topic);
      if (canalPuedeEmpujar(c)) {
        n.entregadas += 1;
        try {
          void Promise.resolve(c!.send({ type: "broadcast", event: m.event, payload: m.payload })).catch(() => undefined);
        } catch {
          /* entregar nunca lanza */
        }
      } else if (t - m.t >= ESPERA_MAX_MS) {
        n.descartadas += 1;
      } else {
        quedan.push(m);
      }
    }
    cola = quedan;
    if (cola.length > 0) planificar();
  }

  function planificar(): void {
    if (programado) return;
    programado = true;
    programar(vaciar, PASO_MS);
  }

  const elFetch = ((input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : (input as Request).url;
    const metodo = init?.method ?? (typeof input === "object" && !(input instanceof URL) ? (input as Request).method : "GET");
    if (!esDifusionRest(url, metodo ?? "GET")) return deps.base(input, init);
    const t = ahora();
    for (const m of leerMensajes(init?.body)) {
      n.diferidas += 1;
      cola.push({ ...m, t });
    }
    if (cola.length > COLA_MAX) {
      n.descartadas += cola.length - COLA_MAX;
      cola = cola.slice(-COLA_MAX); // se quedan los más nuevos
    }
    if (cola.length > 0) planificar();
    return Promise.resolve(new Response(null, { status: 202 }));
  }) as typeof fetch;

  return { fetch: elFetch, contadores: () => ({ ...n, enCola: cola.length }), vaciar };
}
