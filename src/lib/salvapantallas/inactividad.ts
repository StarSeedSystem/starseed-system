/** Cuándo salta el salvapantallas, cuándo se apaga la pantalla y cuándo se mantiene despierta (SAL1224). Puro. */
import type { TiemposPantalla } from "./config";

export type FasePantalla = "normal" | "salvapantallas" | "apagada";

/** Con «cuando lo decida el aparato», lo que el salvapantallas sigue encendido antes de soltar la pantalla. */
export const RELEVO_MIN = 10;

export interface MomentoPantalla {
    tiempos: TiemposPantalla;
    /** Milisegundos sin uso. */
    quieta: number;
    /** Video, llamada, presentación…: hay algo que mirar aunque nadie toque. */
    ocupada: boolean;
    /** La persona lo pidió con «Ver ahora». */
    aMano: boolean;
}

const MIN = 60_000;

export function decidirFase({ tiempos: t, quieta, ocupada, aMano }: MomentoPantalla): FasePantalla {
    if (ocupada && !aMano) return "normal";
    if (t.bloqueo && t.apagarMin > 0 && quieta >= t.apagarMin * MIN) return "apagada";
    if (aMano || (t.salvapantallas && quieta >= t.esperaMin * MIN)) return "salvapantallas";
    return "normal";
}

/** ¿Pedir al aparato que no apague la pantalla? Es lo que hace que los minutos elegidos se cumplan. */
export function mantenerDespierta({ tiempos: t, quieta, aMano }: MomentoPantalla): boolean {
    if (!t.bloqueo) return true;
    if (t.apagarMin > 0) return quieta < t.apagarMin * MIN;
    if (aMano) return quieta < RELEVO_MIN * MIN;
    return t.salvapantallas && quieta < (t.esperaMin + RELEVO_MIN) * MIN;
}

/** Aviso si el salvapantallas no llegaría a verse, o null. */
export function avisoTiempos(t: TiemposPantalla): string | null {
    return t.salvapantallas && t.bloqueo && t.apagarMin > 0 && t.apagarMin <= t.esperaMin
        ? "La pantalla se apaga antes de que salte el salvapantallas. Dale más tiempo para verlo."
        : null;
}
