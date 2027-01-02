/**
 * fetch-con-tope: leer un archivo sin quedarse esperando para siempre.
 *
 * El tope es de 15 s SIN RECIBIR NADA y se renueva con cada trozo que llega: una descarga grande o una red
 * lenta que avanza nunca se corta; solo se corta la que se ha quedado parada.
 */

export const FETCH_TOPE_MS = 15_000;

export const MENSAJE_TIEMPO_AGOTADO = "Tiempo de espera agotado: el servidor no respondió a tiempo (15 s).";

/** El servidor dejó de responder (distinto de un fallo de red o de una cancelación de la persona). */
export class TiempoAgotadoError extends Error {
  constructor() {
    super(MENSAJE_TIEMPO_AGOTADO);
    this.name = "TiempoAgotadoError";
  }
}

async function leerConTope(url: string, init: RequestInit, topeMs: number): Promise<Uint8Array<ArrayBuffer>> {
  const control = new AbortController();
  const externa = init.signal;
  const cancelar = () => control.abort(externa?.reason);
  if (externa?.aborted) cancelar();
  else externa?.addEventListener("abort", cancelar, { once: true });

  let reloj: ReturnType<typeof setTimeout> | undefined;
  let rechazar: (e: Error) => void = () => {};
  // La carrera asegura el aviso aunque la lectura no haga caso de la señal.
  const parado = new Promise<never>((_, no) => { rechazar = no; });
  parado.catch(() => {});
  const renovar = () => {
    clearTimeout(reloj);
    reloj = setTimeout(() => {
      rechazar(new TiempoAgotadoError());
      control.abort();
    }, topeMs);
  };

  try {
    renovar();
    const res = await Promise.race([fetch(url, { ...init, signal: control.signal }), parado]);
    if (!res.ok) throw new Error(`El servidor respondió ${res.status}.`);
    renovar();
    if (!res.body) return new Uint8Array(await Promise.race([res.arrayBuffer(), parado]));

    const lector = res.body.getReader();
    const trozos: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await Promise.race([lector.read(), parado]);
      if (done) break;
      renovar();
      trozos.push(value);
      total += value.byteLength;
    }
    const todo = new Uint8Array(total);
    let pos = 0;
    for (const t of trozos) {
      todo.set(t, pos);
      pos += t.byteLength;
    }
    return todo;
  } finally {
    clearTimeout(reloj);
    externa?.removeEventListener("abort", cancelar);
  }
}

/** Texto del archivo. Lanza `TiempoAgotadoError` si se queda parado, o el error de red tal cual. */
export async function fetchTextoConTope(url: string, init: RequestInit = {}, topeMs = FETCH_TOPE_MS): Promise<string> {
  return new TextDecoder().decode(await leerConTope(url, init, topeMs));
}

/** Bytes del archivo, con las mismas reglas. */
export async function fetchArrayBufferConTope(url: string, init: RequestInit = {}, topeMs = FETCH_TOPE_MS): Promise<ArrayBuffer> {
  return (await leerConTope(url, init, topeMs)).buffer;
}
