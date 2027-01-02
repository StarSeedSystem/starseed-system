/**
 * nativa/reloj-fondo — la malla no se duerme cuando la app está detrás (INT1222-AF · 2-1-2027).
 * Contrato: `architecture/internet-gratuito-malla-1222.md` §2 «Con la ventana oculta».
 *
 * Medido en la Mac (2-1-2027) con la ventana tapada o minimizada, WebKit hace dos cosas:
 * 1. Junta los relojes de la página (1 s, 2 s, 4 s… hasta 32 s). Los anuncios de la malla caducan a los 35 s, así que las
 *    vecinas iban y venían y las descargas por ellas se quedaban esperando. Los relojes de un Worker no se juntan (ya los usan
 *    las llamadas, `llamadas/reloj-estable.ts`): uno solo avisa a la página cuando toca y ella corre lo que haya vencido.
 * 2. A los 4 s de lo último que le dijo la parte nativa la para ENTERA, Worker incluido, hasta que le vuelva a hablar. Por
 *    eso, en la Mac, mientras está oculta pide cada segundo que la app le conteste (`sostener`).
 * Con la ventana a la vista no hace nada. Solo se pone en la app de la Mac, que es donde está medido.
 *
 * Para no gastar de más con la app detrás: una espera suelta (`setTimeout`) se cumple a su hora, con 50 ms entre avisos como
 * poco; lo que se repite (`setInterval`) va como mucho una vez por segundo; y lo de 15 s o más, que son latidos y sondeos a la
 * nube, sigue al paso del sistema: no le hace falta a la malla y gastaría peticiones.
 */

/** Entre dos avisos del Worker. */
const ENTRE_AVISOS_MS = 50;
/** Con la app detrás nadie mira: lo que se repite no necesita más. */
const REPETIR_MIN_MS = 1_000;
/** De aquí en adelante no se adelanta nada. */
const LENTO_MS = 15_000;
/** Dos relojes para lo mismo: el de la página no repite lo que acaba de correr por el del Worker. */
const FRACCION_MIN = 0.8;
/** macOS para la página a los 4 s de lo último que le dijo la app: con uno por segundo se pueden perder tres seguidos. */
const SOSTENER_MS = 1_000;

const CODIGO = "let t;onmessage=function(e){clearTimeout(t);if(e.data!==null)t=setTimeout(function(){postMessage(0)},e.data)}";

type Id = ReturnType<typeof setTimeout>;
type Manejador = (...a: unknown[]) => void;

/** Lo que se sustituye: `window`, o uno de mentira en las pruebas. */
export interface Relojes {
  setTimeout: (fn: Manejador, ms?: number, ...a: unknown[]) => Id;
  setInterval: (fn: Manejador, ms?: number, ...a: unknown[]) => Id;
  clearTimeout: (id?: Id) => void;
  clearInterval: (id?: Id) => void;
}

/** Avisa pasados `ms`; con null, calla. */
export interface Despertador {
  pedir(ms: number | null): void;
  cerrar(): void;
}

export interface EstadoRelojFondo {
  oculta: boolean;
  /** Lo más que ha tardado de más una espera desde que la página se ocultó (ms). */
  retrasoMaxMs: number;
}

interface Tarea {
  correr(): void;
  vence: number;
  /** Cada cuánto se repite; null si es de una vez. */
  cada: number | null;
  /** La última vuelta la dio el Worker, a esta hora. */
  porWorker: number | null;
}

function despertadorWorker(alAvisar: () => void): Despertador | null {
  try {
    const url = URL.createObjectURL(new Blob([CODIGO], { type: "text/javascript" }));
    const w = new Worker(url);
    w.onmessage = alAvisar;
    return { pedir: (ms) => w.postMessage(ms), cerrar: () => (w.terminate(), URL.revokeObjectURL(url)) };
  } catch {
    return null; // sin Worker se queda como estaba: manda la página
  }
}

let vivo: (() => EstadoRelojFondo) | null = null;
export const estadoRelojFondo = (): EstadoRelojFondo | null => vivo?.() ?? null;

export interface OpcionesRelojFondo {
  w?: Relojes;
  doc?: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
  despertador?: (alAvisar: () => void) => Despertador | null;
  ahora?: () => number;
  /** Pide a la parte nativa que le hable a la página, para que el sistema no la pare. */
  sostener?: () => void;
}

/** Se instala una vez por página. Devuelve cómo quitarlo; lo que esté esperando se cumple igual. */
export function iniciarRelojFondo(op: OpcionesRelojFondo = {}): () => void {
  if (vivo) return () => undefined;
  const w = op.w ?? (window as unknown as Relojes);
  const doc = op.doc ?? document;
  const ahora = op.ahora ?? (() => Date.now());
  const real = { setTimeout: w.setTimeout, setInterval: w.setInterval, clearTimeout: w.clearTimeout, clearInterval: w.clearInterval };
  const tareas = new Map<Id, Tarea>();
  let oculta = false;
  let despertador: Despertador | null = null;
  let proximo = Infinity;
  let ultimoAviso = 0;
  let retrasoMaxMs = 0;

  const pedir = (vence: number): void => {
    if (!oculta || !despertador) return;
    const t = Math.max(vence, ultimoAviso + ENTRE_AVISOS_MS);
    if (t >= proximo) return;
    proximo = t;
    despertador.pedir(Math.max(0, t - ahora()));
  };
  const pedirLaPrimera = (): void => {
    let primera = Infinity;
    for (const t of tareas.values()) primera = Math.min(primera, t.vence);
    if (primera < Infinity) pedir(primera);
  };
  const alAvisar = (): void => {
    if (!oculta) return;
    const t = (ultimoAviso = ahora());
    proximo = Infinity;
    const vencidas = [...tareas].filter(([, x]) => x.vence <= t).sort((a, b) => a[1].vence - b[1].vence);
    for (const [id, x] of vencidas) {
      if (!tareas.has(id)) continue; // la quitó otra de esta misma vuelta
      retrasoMaxMs = Math.max(retrasoMaxMs, t - x.vence);
      if (x.cada === null) {
        tareas.delete(id);
        real.clearTimeout.call(w, id);
      } else {
        x.porWorker = t;
        x.vence = t + Math.max(x.cada, REPETIR_MIN_MS);
      }
      try {
        x.correr();
      } catch (e) {
        real.setTimeout.call(w, () => { throw e; }); // que se vea como cualquier error, sin dejar a las demás sin correr
      }
    }
    pedirLaPrimera();
  };

  const poner = (fn: Manejador, ms: number | undefined, a: unknown[], repite: boolean): Id => {
    const espera = Math.max(0, Number(ms) || 0);
    if (typeof fn !== "function" || espera >= LENTO_MS) return (repite ? real.setInterval : real.setTimeout).call(w, fn, ms, ...a);
    const correr = (): void => void fn.apply(w, a);
    const tarea: Tarea = { correr, vence: ahora() + espera, cada: repite ? espera : null, porWorker: null };
    const id: Id = repite
      ? real.setInterval.call(w, () => {
          const t = ahora();
          if (tarea.porWorker !== null && t - tarea.porWorker < espera * FRACCION_MIN) return;
          tarea.porWorker = null;
          tarea.vence = t + (oculta ? Math.max(espera, REPETIR_MIN_MS) : espera);
          correr();
        }, ms)
      : real.setTimeout.call(w, () => {
          if (oculta) retrasoMaxMs = Math.max(retrasoMaxMs, ahora() - tarea.vence);
          if (tareas.delete(id)) correr();
        }, ms);
    tareas.set(id, tarea);
    pedir(tarea.vence);
    return id;
  };
  const quitar = (de: (id?: Id) => void) => (id?: Id): void => {
    if (id !== undefined) tareas.delete(id);
    de.call(w, id);
  };

  const mirar = (): void => {
    const antes = oculta;
    oculta = doc.visibilityState === "hidden";
    if (oculta === antes) return;
    proximo = Infinity;
    if (!oculta) return void despertador?.pedir(null);
    retrasoMaxMs = 0;
    despertador ??= (op.despertador ?? despertadorWorker)(alAvisar);
    pedirLaPrimera();
    op.sostener?.();
  };

  w.setTimeout = (fn, ms, ...a) => poner(fn, ms, a, false);
  w.setInterval = (fn, ms, ...a) => poner(fn, ms, a, true);
  w.clearTimeout = quitar(real.clearTimeout);
  w.clearInterval = quitar(real.clearInterval);
  doc.addEventListener("visibilitychange", mirar);
  vivo = () => ({ oculta, retrasoMaxMs });
  const sostener = (): void => {
    if (oculta) op.sostener?.();
  };
  const sosten = op.sostener ? w.setInterval(sostener, SOSTENER_MS) : undefined;
  mirar();

  return () => {
    w.clearInterval(sosten);
    Object.assign(w, real);
    doc.removeEventListener("visibilitychange", mirar);
    oculta = false;
    despertador?.cerrar();
    despertador = null;
    vivo = null;
  };
}

interface EventosTauri {
  listen(evento: string, f: () => void): Promise<unknown>;
  emit(evento: string): Promise<unknown>;
}

/** En la app de la Mac, la página se manda un aviso a sí misma: la app se lo devuelve, y eso la mantiene en marcha. En lo demás, nada. */
export function sostenerPorTauri(w: Window): (() => void) | undefined {
  const ev = (w as unknown as { __TAURI__?: { event?: Partial<EventosTauri> } }).__TAURI__?.event;
  if (!ev?.emit || !ev.listen || !/Macintosh/.test(w.navigator.userAgent)) return undefined;
  const EVENTO = "reloj-fondo";
  void ev.listen(EVENTO, () => undefined).catch(() => undefined); // sin quien lo oiga, la app no lo devuelve
  return () => void ev.emit!(EVENTO).catch(() => undefined);
}

/** El de la app de la Mac; en cualquier otro sitio no toca nada. */
export function iniciarRelojFondoMac(): (() => void) | undefined {
  const sostener = sostenerPorTauri(window);
  return sostener && iniciarRelojFondo({ sostener });
}
