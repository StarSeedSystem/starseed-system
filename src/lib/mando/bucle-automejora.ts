export type FaseBucle =
    | "espera-candidata"
    | "promoviendo"
    | "actualizando"
    | "precondiciones"
    | "probando"
    | "evaluando"
    | "verde"
    | "analizando"
    | "esperando-integracion"
    | "parado";

export interface VistaBucle {
    fase: FaseBucle | "desconocida";
    titulo: string;
    explicacion: string;
    iteracion: number;
    maxIteraciones: 8;
    progreso: number;
    parado: boolean;
    motivoParo: string | null;
    accionDelDueno: string | null;
}

const ORDEN_FELIZ: FaseBucle[] = [
    "espera-candidata",
    "promoviendo",
    "actualizando",
    "precondiciones",
    "probando",
    "evaluando",
    "verde",
    "analizando",
    "esperando-integracion",
];

const FASES_VALIDAS: ReadonlySet<FaseBucle> = new Set([
    ...ORDEN_FELIZ,
    "parado",
]);

const TITULOS: Record<FaseBucle, string> = {
    "espera-candidata": "Espera candidata",
    "promoviendo": "Promoviendo a prueba",
    "actualizando": "Actualizando aparatos",
    "precondiciones": "Comprobando precondiciones",
    "probando": "Ejecutando pruebas",
    "evaluando": "Evaluando resultados",
    "verde": "Todo en verde",
    "analizando": "Analizando fallos",
    "esperando-integracion": "Esperando integración",
    "parado": "Bucle parado",
};

const EXPLICACIONES: Record<FaseBucle, string> = {
    "espera-candidata": "El bucle espera a que aparezca una versión candidata nueva para probar.",
    "promoviendo": "Se está promoviendo la build candidata al anillo de prueba.",
    "actualizando": "Los aparatos de prueba están descargando y aplicando la nueva capa.",
    "precondiciones": "Se verifican disco, diagnóstico encendido y aparatos listos antes de probar.",
    "probando": "La batería de pruebas se está ejecutando en los aparatos de la malla.",
    "evaluando": "Se recogen los registros y se evalúan métricas contra los umbrales.",
    "verde": "La versión pasó todas las pruebas; falta tu aprobación.",
    "analizando": "Hay fallos; la IA local propone arreglos que el enjambre escribirá.",
    "esperando-integracion": "Los arreglos propuestos se integraron; hay nueva candidata lista.",
    "parado": "Se detuvo el bucle.",
};

const ACCIONES_DUENO: Record<FaseBucle, string | null> = {
    "espera-candidata": null,
    "promoviendo": null,
    "actualizando": null,
    "precondiciones": null,
    "probando": null,
    "evaluando": null,
    "verde": "Revisa y aprueba la versión cuando quieras.",
    "analizando": null,
    "esperando-integracion": "Revisa y aprueba la versión cuando quieras.",
    "parado": null,
};

function normalizarIteracion(v: unknown): number {
    const n = typeof v === "number" && Number.isFinite(v) ? v : 0;
    return n < 0 ? 0 : Math.floor(n);
}

function esFaseValida(f: unknown): f is FaseBucle {
    return typeof f === "string" && FASES_VALIDAS.has(f as FaseBucle);
}

function calcularProgreso(fase: FaseBucle | "desconocida", faseAnterior?: unknown): number {
    if (fase === "desconocida") return 0;
    if (fase === "parado") {
        if (typeof faseAnterior === "string" && FASES_VALIDAS.has(faseAnterior as FaseBucle)) {
            const faseAnt = faseAnterior as FaseBucle;
            let idx = ORDEN_FELIZ.indexOf(faseAnt);
            if (faseAnt === "analizando") idx = ORDEN_FELIZ.indexOf("evaluando");
            if (idx === -1) return 0;
            return idx / (ORDEN_FELIZ.length - 1);
        }
        return 0;
    }
    let idx = ORDEN_FELIZ.indexOf(fase);
    if (fase === "analizando") idx = ORDEN_FELIZ.indexOf("evaluando");
    if (idx === -1) return 0;
    return idx / (ORDEN_FELIZ.length - 1);
}

export function vistaBucle(estado: unknown): VistaBucle {
    const iteracion = normalizarIteracion(
        estado && typeof estado === "object" && "iteracion" in estado
            ? (estado as Record<string, unknown>).iteracion
            : undefined
    );

    const faseRaw = estado && typeof estado === "object" && "fase" in estado
        ? (estado as Record<string, unknown>).fase
        : undefined;

    const fase = esFaseValida(faseRaw) ? faseRaw : "desconocida";

    const motivoRaw = estado && typeof estado === "object" && "motivo" in estado
        ? (estado as Record<string, unknown>).motivo
        : undefined;

    const faseAnteriorRaw = estado && typeof estado === "object" && "faseAnterior" in estado
        ? (estado as Record<string, unknown>).faseAnterior
        : undefined;

    const progreso = calcularProgreso(fase, faseAnteriorRaw);
    const parado = fase === "parado";
    const motivoParo = parado && typeof motivoRaw === "string" && motivoRaw.length > 0
        ? motivoRaw
        : parado
        ? "Se detuvo el bucle."
        : null;

    return {
        fase,
        titulo: fase === "desconocida" ? "Sin datos del bucle" : TITULOS[fase],
        explicacion: fase === "desconocida" ? "No hay información del estado del bucle de automejora." : EXPLICACIONES[fase],
        iteracion,
        maxIteraciones: 8,
        progreso,
        parado,
        motivoParo,
        accionDelDueno: fase === "desconocida" ? null : ACCIONES_DUENO[fase],
    };
}