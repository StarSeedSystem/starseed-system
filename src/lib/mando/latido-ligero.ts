/**
 * Latido ligero de Genesis (2026-12-12).
 * ─────────────────────────────────────────────────────────────────────────────
 * QUÉ: devuelve SIEMPRE al instante la última foto de la salud de las colas (o una vacía si aún
 * no hay ninguna) y la refresca por detrás, una sola vez a la vez y como mucho cada `vigenciaMs`.
 *
 * POR QUÉ: `/api/mando/latido` es la sonda del túnel y de la página; leer el progreso (3 MB) y
 * esperar el cálculo bloqueaba la respuesta decenas de segundos con la Mac cargada y los otros
 * aparatos decían «la Mac está apagada». Aquí nadie espera ningún cálculo.
 *
 * Puro (sin `node:*`), con reloj inyectable para las pruebas.
 */

export interface FotoLatido<T> {
    valor: T | null;
    /** Marca de tiempo (ms) de la foto, o null si aún no hay. */
    generadoMs: number | null;
    /** true si el cálculo de refresco sigue en marcha. */
    calculando: boolean;
}

export interface LatidoLigero<T> {
    (): FotoLatido<T>;
    olvidar(): void;
}

export function crearLatidoLigero<T>(
    calcular: () => Promise<T>,
    vigenciaMs: number,
    ahora: () => number = () => Date.now(),
    maxEnMarchaMs = 60_000,
): LatidoLigero<T> {
    let valor: T | null = null;
    let generadoMs: number | null = null;
    let enMarcha = false;
    let desde = 0;
    let ultimoIntento = Number.NEGATIVE_INFINITY;

    const refrescar = () => {
        const t = ahora();
        if (enMarcha && t - desde <= maxEnMarchaMs) return;
        if (!enMarcha && t - ultimoIntento < vigenciaMs) return;
        enMarcha = true;
        desde = t;
        ultimoIntento = t;
        const miDesde = t;
        let promesa: Promise<T>;
        try {
            promesa = calcular();
        } catch {
            enMarcha = false;
            return;
        }
        promesa.then(
            (v) => {
                if (generadoMs === null || miDesde >= generadoMs) {
                    valor = v;
                    generadoMs = ahora();
                }
                if (desde === miDesde) enMarcha = false;
            },
            () => {
                if (desde === miDesde) enMarcha = false;
            },
        );
    };

    const leer = (() => {
        const caduca = generadoMs === null || ahora() - generadoMs >= vigenciaMs;
        if (caduca) refrescar();
        return { valor, generadoMs, calculando: enMarcha };
    }) as LatidoLigero<T>;
    leer.olvidar = () => {
        valor = null;
        generadoMs = null;
        ultimoIntento = Number.NEGATIVE_INFINITY;
    };
    return leer;
}

const MAX_COLAS = 6;

interface ColaMinima {
    estado: string;
    motivo: string;
}

/** Cuerpo del GET: hora, build y la última foto recortada (< 2 KB). */
export function cuerpoLatido<S extends ColaMinima, R, A>(
    foto: FotoLatido<{ saludes: S[]; resumen: R; autocuracion: A }>,
    build: string | undefined | null,
    ahora: number = Date.now(),
) {
    const v = foto.valor;
    const relevantes = (v?.saludes ?? []).filter((s) => s.estado !== "terminada").slice(0, MAX_COLAS);
    return {
        ok: true,
        hora: new Date(ahora).toISOString(),
        build: build ?? null,
        saludes: relevantes.map((s) => ({ ...s, motivo: s.motivo.slice(0, 120) })),
        resumen: v?.resumen ?? null,
        autocuracion: v?.autocuracion ?? null,
        generadoEn: foto.generadoMs === null ? null : new Date(foto.generadoMs).toISOString(),
        calentando: v === null,
    };
}
