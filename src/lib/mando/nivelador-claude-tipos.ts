/**
 * Nivelador «Potencia de Claude» · tipos y validación, sin Node (los usan la API y la pantalla).
 * La verdad vive en `scripts/puente/nivelador_claude.py`; aquí solo se valida lo que llega y se nombra lo que se ve.
 */

export const NIVELES_CLAUDE = ["apagado", "ahorro", "equilibrado", "alto", "maximo"] as const;
export type NivelClaude = (typeof NIVELES_CLAUDE)[number];

export const ELECCIONES_MODELO = ["auto", "haiku", "sonnet", "opus", "fable"] as const;
export type EleccionModelo = (typeof ELECCIONES_MODELO)[number];

export const NOMBRE_MODELO: Readonly<Record<EleccionModelo, string>> = {
    auto: "Automático",
    haiku: "Haiku",
    sonnet: "Sonnet",
    opus: "Opus",
    fable: "Fable",
};

export interface LecturaPlan {
    t?: string;
    sesion_pct?: number | null;
    sesion_reinicio?: string | null;
    semana_pct?: number | null;
    semana_reinicio?: string | null;
}

export interface EstadoNivelador {
    nivel: NivelClaude | null;
    desde: string | null;
    por: string | null;
    nota: string | null;
    niveles: { id: NivelClaude; nombre: string; resumen: string; semana: number; sesion: number }[];
    puede: boolean | null;
    motivo: string;
    lectura: LecturaPlan | null;
    especialistas: { id: string; nombre: string; predeterminado: EleccionModelo; elegido: EleccionModelo | null }[];
    modelos: Record<string, string>;
}

/** Lo que pide la pantalla → los argumentos del guion, o el motivo por el que no vale. */
export function argumentosNivelador(cuerpo: unknown): { args: string[] } | { error: string } {
    const c = (cuerpo && typeof cuerpo === "object" ? cuerpo : {}) as Record<string, unknown>;
    if (c.nivel !== undefined) {
        if (!NIVELES_CLAUDE.includes(c.nivel as NivelClaude)) return { error: "Ese nivel no existe." };
        return { args: ["poner", c.nivel as string, "--por", "MetaGenesis"] };
    }
    const id = c.especialista;
    if (typeof id === "string" && /^[a-z]{2,20}$/.test(id)) {
        if (!ELECCIONES_MODELO.includes(c.modelo as EleccionModelo)) return { error: "Ese modelo no existe." };
        return { args: ["modelo", id, c.modelo as string] };
    }
    return { error: "Falta el nivel o el especialista." };
}

/** «2.1» no; «78 %» sí. Sin dato, se dice. */
export function porcentaje(n: number | null | undefined): string {
    return typeof n === "number" && Number.isFinite(n) ? `${Math.round(n)} %` : "sin dato";
}
