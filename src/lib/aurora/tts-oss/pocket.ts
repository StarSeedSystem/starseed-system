"use client";

/**
 * Cliente del servidor LOCAL de Pocket TTS (Kyutai), voz sin tarjeta gráfica · REP2-POCKET-TTS.
 * Mismo contrato que `kokoro.ts` (disponible · hablar · parar). La persona instala y arranca
 * `pocket-tts serve`; aquí no se descarga ni se ejecuta nada. Solo voces predefinidas: nunca se
 * envía `voice_wav` ni una URL de voz (nada de clonar). NUNCA lanza.
 * API (README y `main.py`): GET /health · POST /tts (formulario `text`, `voice_url`) → audio/wav.
 */

export const POCKET_BASE = "http://localhost:8000";

/** Idiomas del README. El servidor carga UNO al arrancar (`--language`). */
export const POCKET_LANGUAGES: Record<string, string> = {
  en: "english", fr: "french", de: "german", pt: "portuguese", it: "italian", es: "spanish", nl: "dutch",
};

/** Voz predefinida de cada idioma (el README no nombra ninguna neerlandesa). */
export const POCKET_VOICES: Record<string, string> = {
  en: "alba", fr: "estelle", de: "juergen", pt: "rafael", it: "giovanni", es: "lola",
};

export const POCKET_ATTRIBUTION = "Voz: Pocket TTS, de Kyutai (pesos con licencia CC-BY-4.0).";

/** Lo que se dice ANTES de usarlo. El README no publica el tamaño: la cifra es un cálculo. */
export const POCKET_REQUIREMENTS =
  "Pocket TTS corre en un aparato con Python, sin tarjeta gráfica. Al instalarlo y arrancarlo descarga " +
  "PyTorch y el modelo (estimado: unos 400 MB solo de modelo, 100 millones de parámetros; PyTorch aparte).";

export const POCKET_NO_SERVER =
  "No responde ningún servidor de Pocket TTS. Arráncalo en este aparato o en un servidor propio de tu red " +
  "con «pocket-tts serve --language spanish». Desde el navegador su servidor solo admite localhost:3000: " +
  `desde otra dirección hace falta ponerlo detrás de un proxy propio que lo permita. ${POCKET_REQUIREMENTS}`;

const code = (lang: string) => lang.toLowerCase().split(/[-_]/)[0];
const url = (base: string, path: string) => base.replace(/\/+$/, "") + path;

export function pocketSupportsLanguage(lang: string): boolean {
  return Object.prototype.hasOwnProperty.call(POCKET_LANGUAGES, code(lang));
}

/** ¿Hay un servidor sano en `base`? */
export async function pocketAvailable(base: string = POCKET_BASE): Promise<boolean> {
  try {
    const res = await fetch(url(base, "/health"), { signal: AbortSignal.timeout(2500) });
    return res.ok && (await res.json())?.status === "healthy";
  } catch {
    return false;
  }
}

export interface PocketSpeakOptions {
  base?: string;
  /** Idioma del texto; el servidor debe haberse arrancado con ese mismo. Por defecto "es". */
  lang?: string;
  onStart?: () => void;
  onEnd?: () => void;
  onError?: (message: string) => void;
}

let cancel: (() => void) | null = null;

/** Sintetiza y reproduce; resuelve al terminar. `null` si falló o se cortó. */
export async function pocketSpeak(text: string, opts: PocketSpeakOptions = {}): Promise<HTMLAudioElement | null> {
  stopPocket();
  const abort = new AbortController();
  let audio: HTMLAudioElement | null = null;
  let src = "";
  let release: (ok: boolean) => void = () => {};
  const stop = () => {
    abort.abort();
    audio?.pause();
    release(false);
  };
  cancel = stop;
  try {
    const clean = text.trim();
    if (!clean) return null;
    const lang = code(opts.lang ?? "es");
    if (!pocketSupportsLanguage(lang)) throw new Error(`Pocket TTS no habla el idioma «${lang}».`);
    const form = new FormData();
    form.append("text", clean);
    if (POCKET_VOICES[lang]) form.append("voice_url", POCKET_VOICES[lang]);
    const res = await fetch(url(opts.base ?? POCKET_BASE, "/tts"), { method: "POST", body: form, signal: abort.signal })
      .catch(() => { throw new Error(POCKET_NO_SERVER); });
    if (!res.ok) throw new Error(`Pocket TTS respondió con el error ${res.status}.`);
    const blob = await res.blob();
    if (abort.signal.aborted) return null;
    src = URL.createObjectURL(blob);
    const player = (audio = new Audio(src));
    const played = await new Promise<boolean>((resolve, reject) => {
      release = resolve;
      player.onended = () => resolve(true);
      player.onerror = () => reject(new Error("No se pudo reproducir el audio de Pocket TTS."));
      opts.onStart?.();
      player.play().catch(() => reject(new Error("El navegador bloqueó la reproducción (requiere un gesto).")));
    });
    return played ? player : null;
  } catch (err) {
    if (!abort.signal.aborted) opts.onError?.((err as Error).message);
    return null;
  } finally {
    if (src) URL.revokeObjectURL(src);
    if (cancel === stop) cancel = null;
    opts.onEnd?.();
  }
}

/** Corta la petición o la reproducción en curso. Idempotente. */
export function stopPocket(): void {
  cancel?.();
  cancel = null;
}
