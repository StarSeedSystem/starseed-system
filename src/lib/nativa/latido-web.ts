/*
 * latido-web — la página le dice a la app nativa que sigue viva (AUT1129, 2026-11-29).
 *
 * Principio del dueño: «no puede ser que falle de tal manera que no pueda usar nada de la app, si es una app
 * autónoma». El 29-11 murió el proceso web de la Maggabox tras un relevo de capa y la ventana se quedó en blanco
 * 3,5 horas. Ahora la página llama a `web_latido` cada 15 s; si deja de hacerlo, la app (native/src-tauri/src/
 * vigia_web.rs) la sondea con `window.__starseedLatidoYa()` y, si tampoco contesta, la recarga (tope: 3 en 10 min).
 *
 * Puro y sin React: el reloj y la llamada se inyectan para probarlo. Nunca lanza. Fuera de la app nativa no hace nada.
 */

export const COMANDO_LATIDO = "web_latido";
export const CADA_MS = 15_000;
/** Nombre global con el que la app sondea la página (vigia_web_logica::GUION_SONDEO). */
export const SONDEO_GLOBAL = "__starseedLatidoYa";

export interface DepsLatido {
  /** ¿Estamos dentro de la app nativa? */
  nativa: () => boolean;
  /** Llama al comando; el resultado no importa (nunca debe lanzar, pero se protege igual). */
  llamar: (cmd: string) => Promise<unknown>;
  cada: (fn: () => void, ms: number) => unknown;
  parar: (id: unknown) => void;
  /** Dónde publicar el sondeo (window). */
  global?: Record<string, unknown>;
}

/** Arranca el latido. Devuelve la función que lo para (y retira el sondeo global). */
export function iniciarLatido(deps: DepsLatido): () => void {
  if (!deps.nativa()) return () => {};
  let enCurso = false;
  const latir = () => {
    if (enCurso) return; // una llamada colgada no apila otras
    enCurso = true;
    let p: Promise<unknown>;
    try {
      p = Promise.resolve(deps.llamar(COMANDO_LATIDO));
    } catch {
      p = Promise.resolve();
    }
    void p.catch(() => undefined).finally(() => {
      enCurso = false;
    });
  };
  latir();
  const id = deps.cada(latir, CADA_MS);
  if (deps.global) deps.global[SONDEO_GLOBAL] = latir;
  return () => {
    deps.parar(id);
    if (deps.global && deps.global[SONDEO_GLOBAL] === latir) delete deps.global[SONDEO_GLOBAL];
  };
}
