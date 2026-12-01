/**
 * Reactivador de todos los directores (2026-10-06): tipos y decisiones PURAS del parte, sin
 * nada de Node, para que el botón del navegador las pueda usar. La lectura del disco vive en
 * `reactivador.ts` (solo servidor).
 */
export type EstadoPaso = "ok" | "reparado" | "aviso" | "fallo";

export interface PasoReactivador {
    paso: string;
    estado: EstadoPaso;
    detalle?: string;
}

export interface InformeReactivador {
    t: string;
    origen?: string;
    enMarcha: boolean;
    pasos: PasoReactivador[];
    resumen: string;
    segundos?: number;
    /** Lo pone `informeVigente` cuando un parte «en marcha» lleva demasiado sin acabar. */
    colgado?: boolean;
}

/** Un parte en marcha que pasa de esto sin acabar se da por cortado (el proceso murió). */
export const TOPE_EN_MARCHA_MS = 10 * 60_000;

/** `t` del parte («YYYY-MM-DD HH:MM:SS», hora local de la Mac) en milisegundos. */
export function msDeInforme(t: string): number | null {
    const ms = Date.parse(t.replace(" ", "T"));
    return Number.isFinite(ms) ? ms : null;
}

/** PURA. Si el parte dice «en marcha» pero hace más de TOPE_EN_MARCHA_MS, se marca cortado. */
export function informeVigente(informe: InformeReactivador | null, ahora: number): InformeReactivador | null {
    if (!informe) return null;
    const ms = msDeInforme(informe.t);
    if (informe.enMarcha && ms !== null && ahora - ms > TOPE_EN_MARCHA_MS) {
        return { ...informe, enMarcha: false, colgado: true, resumen: "se cortó a medias: vuelve a lanzarlo" };
    }
    return informe;
}

/** PURA. ¿Se puede lanzar otro? Uno solo a la vez. */
export function puedeLanzar(informe: InformeReactivador | null, ahora: number): boolean {
    const v = informeVigente(informe, ahora);
    return !v?.enMarcha;
}

/** PURA. El tono del parte entero: el peor de sus pasos. */
export function tonoDelInforme(informe: InformeReactivador | null): EstadoPaso | "nada" {
    if (!informe || informe.pasos.length === 0) return "nada";
    const orden: EstadoPaso[] = ["fallo", "aviso", "reparado", "ok"];
    for (const e of orden) if (informe.pasos.some((p) => p.estado === e)) return e;
    return "ok";
}

/** PURA. «hace 3 min», «hace 2 h» o «ahora». */
export function haceCuanto(t: string, ahora: number): string {
    const ms = msDeInforme(t);
    if (ms === null) return "";
    const min = Math.max(0, Math.round((ahora - ms) / 60_000));
    if (min < 1) return "ahora";
    if (min < 60) return `hace ${min} min`;
    return `hace ${Math.round(min / 60)} h`;
}

/** Una fila del medidor honesto de la agenda (DIR1201A). Mide ACTIVIDAD REAL, no botones. */
export interface FilaAgendaDirector {
    director: string;
    ultima_actividad: number | null;
    hace_s: number | null;
    proxima_programada: number | null;
    en_s: number | null;
    causa: string;
    arreglo: string;
    estado: string;
}

/** Agenda de directores que escribe `scripts/puente/agenda_directores.py`. */
export interface AgendaDirectores {
    generado: number;
    directores: FilaAgendaDirector[];
    reactivador_completo: {
        ultima_pasada: number | null;
        hace_s: number | null;
        proxima_programada: number | null;
        es_boton_de_emergencia: boolean;
    };
}

/** PURA. «hace 3 min», «hace 2 h» o «sin actividad registrada». */
export function haceCuantoSegundos(segundos: number | null): string {
    if (segundos === null || !Number.isFinite(segundos)) return "sin actividad registrada";
    const min = Math.max(0, Math.round(segundos / 60));
    if (min < 1) return "ahora";
    if (min < 60) return `hace ${min} min`;
    return `hace ${Math.round(min / 60)} h`;
}

/** PURA. «toca ahora», «en 12 min» o «en 2 h». */
export function enCuanto(segundos: number | null): string {
    if (segundos === null || !Number.isFinite(segundos)) return "sin programar";
    if (segundos <= 0) return "toca ahora";
    const min = Math.max(1, Math.round(segundos / 60));
    if (min < 60) return `en ${min} min`;
    return `en ${Math.round(min / 60)} h`;
}
