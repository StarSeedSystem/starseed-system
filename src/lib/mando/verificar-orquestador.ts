/**
 * Verificación del orquestador y de Genesis (VER311-001)
 * ─────────────────────────────────────────────────────────────────────────────
 * Une en un solo veredicto las tres comprobaciones que pedía la tarea:
 * 1) que `starseed-enjambre.py` corre en esta máquina (procesos vivos),
 * 2) que Genesis responde HTTP 200 (su propio latido),
 * 3) si hay agentes colgados: más de 300 s sin que sus bytes avancen.
 *
 * Módulo PURO: sin `node:*`, sin red y sin disco. Los datos llegan ya leídos
 * (procesos de `procesos-orquestador`, latidos de `lector-local` y el código
 * HTTP observado por la ruta). Nunca devuelve argumentos de proceso, rutas
 * absolutas ni claves: solo conteos, nombres de cola y el veredicto.
 */

/** Segundos sin avanzar en bytes tras los que un agente activo se da por colgado. */
export const UMBRAL_COLGADO_S = 300;

/** Fases en las que el agente debe estar produciendo bytes; fuera de ellas, estar quieto es normal. */
const FASES_ACTIVAS = new Set(["escribiendo", "tsc", "revision", "revisando", "integrando", "analizando"]);

/** Entrada mínima de un latido para poder juzgar si el agente está colgado. */
export interface EntradaAgenteVerificacion {
    tarea: string;
    fase: string;
    /** Segundos desde el último avance en bytes, si el latido lo trae calculado. */
    quietoSegundos?: number;
    /** Instante del último avance en bytes (epoch en segundos), si viene sin calcular. */
    avance?: number;
    /** Tamaño del registro, en bytes: solo para informar, no decide el cuelgue. */
    bytesLog?: number;
}

/** Un agente colgado, ya despojado de todo dato sensible. */
export interface AgenteColgado {
    tarea: string;
    fase: string;
    quietoSegundos: number;
}

/** Veredicto completo de la verificación; es lo único que sale hacia el cliente. */
export interface VerificacionOrquestador {
    /** Hay al menos un proceso `starseed-enjambre.py` vivo en esta máquina. */
    orquestadorCorriendo: boolean;
    /** Procesos de orquestador encontrados. */
    procesos: number;
    /** Colas que esos procesos atienden (solo el nombre del archivo de cola). */
    colas: string[];
    /** Código HTTP observado en el latido de Genesis, o `null` si no hubo respuesta. */
    genesisHttp: number | null;
    /** Genesis respondió 200. */
    genesisOk: boolean;
    /** Agentes activos con más del umbral sin avanzar en bytes. */
    colgados: AgenteColgado[];
    /** Todo en orden: orquestador vivo y Genesis en 200. */
    ok: boolean;
    /** Frase en español para enseñar tal cual en Genesis. */
    resumen: string;
}

/** Segundos quieto de un agente, venga calculado (`quietoSegundos`) o como instante (`avance`). */
export function segundosQuieto(agente: Pick<EntradaAgenteVerificacion, "quietoSegundos" | "avance">, ahoraS: number): number | null {
    if (typeof agente.quietoSegundos === "number" && Number.isFinite(agente.quietoSegundos)) {
        return Math.max(0, Math.round(agente.quietoSegundos));
    }
    if (typeof agente.avance === "number" && Number.isFinite(agente.avance) && agente.avance > 0) {
        return Math.max(0, Math.round(ahoraS - agente.avance));
    }
    return null;
}

/**
 * Agentes colgados: en fase activa y quietos más del umbral.
 * Sin dato de avance se les cree trabajando: no se acusa de colgado sin medida.
 * El orden es el de mayor quietud primero, para que el aviso enseñe al peor.
 */
export function agentesColgados(
    agentes: EntradaAgenteVerificacion[],
    ahoraS: number,
    umbralS: number = UMBRAL_COLGADO_S,
): AgenteColgado[] {
    const fuera: AgenteColgado[] = [];
    for (const agente of agentes) {
        const fase = (agente.fase ?? "").trim().toLowerCase();
        if (!FASES_ACTIVAS.has(fase)) continue;
        const quieto = segundosQuieto(agente, ahoraS);
        if (quieto === null || quieto <= umbralS) continue;
        fuera.push({ tarea: agente.tarea, fase, quietoSegundos: quieto });
    }
    return fuera.sort((a, b) => b.quietoSegundos - a.quietoSegundos || a.tarea.localeCompare(b.tarea));
}

/** Frase en español del veredicto, con cada problema que haya y sin rutas ni claves. */
export function fraseVerificacion(veredicto: {
    orquestadorCorriendo: boolean;
    procesos: number;
    colas: string[];
    genesisOk: boolean;
    genesisHttp: number | null;
    colgados: AgenteColgado[];
}): string {
    const partes: string[] = [];
    if (veredicto.genesisOk) {
        partes.push("Genesis responde HTTP 200");
    } else if (veredicto.genesisHttp === null) {
        partes.push("Genesis no respondió");
    } else {
        partes.push(`Genesis responde HTTP ${veredicto.genesisHttp}, no 200`);
    }
    if (veredicto.orquestadorCorriendo) {
        const detalle = veredicto.colas.length > 0 ? ` (${veredicto.colas.join(", ")})` : "";
        partes.push(`orquestador vivo con ${veredicto.procesos} proceso${veredicto.procesos === 1 ? "" : "s"}${detalle}`);
    } else {
        partes.push("sin orquestador corriendo en esta máquina");
    }
    if (veredicto.colgados.length > 0) {
        const nombres = veredicto.colgados.map((c) => c.tarea).join(", ");
        partes.push(
            `${veredicto.colgados.length} agente${veredicto.colgados.length === 1 ? "" : "s"} colgado${veredicto.colgados.length === 1 ? "" : "s"} (>300 s sin avanzar en bytes: ${nombres})`,
        );
    }
    return partes.join(" · ") + ".";
}

/**
 * Une las tres comprobaciones en un veredicto.
 * `ok` exige orquestador vivo y Genesis en 200; los colgados se avisan en el
 * resumen pero no tumban `ok`, porque el orquestador puede estar vivo
 * precisamente para cortarlas.
 */
export function verificarOrquestador(entrada: {
    procesos: { cola: string }[];
    genesisHttp: number | null;
    agentes: EntradaAgenteVerificacion[];
    ahoraS: number;
    umbralS?: number;
}): VerificacionOrquestador {
    const colas = [...new Set(entrada.procesos.map((p) => p.cola).filter((c) => c !== ""))].sort();
    const colgados = agentesColgados(entrada.agentes, entrada.ahoraS, entrada.umbralS);
    const genesisOk = entrada.genesisHttp === 200;
    const veredicto = {
        orquestadorCorriendo: entrada.procesos.length > 0,
        procesos: entrada.procesos.length,
        colas,
        genesisHttp: entrada.genesisHttp,
        genesisOk,
        colgados,
        ok: entrada.procesos.length > 0 && genesisOk,
        resumen: "",
    };
    return { ...veredicto, resumen: fraseVerificacion(veredicto) };
}
