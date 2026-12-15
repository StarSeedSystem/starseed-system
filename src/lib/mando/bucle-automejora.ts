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

export interface EstadoBucle {
    fase?: FaseBucle | string;
    motivo?: unknown;
    faseAnterior?: FaseBucle;
    iteracion?: number;
    [key: string]: unknown;
}

export interface VistaBucle {
    fase: FaseBucle | "desconocida";
    titulo: string;
    explicacion: string;
    iteracion: number;
    maxIteraciones: number;
    progreso: number;
    parado: boolean;
    motivoParo: string | null;
    accionDelDueno: string | null;
}

const TITULOS: Record<string, string> = {
    "espera-candidata": "Esperando candidata",
    "promoviendo": "Promoviendo a prueba",
    "actualizando": "Actualizando aparatos",
    "precondiciones": "Verificando precondiciones",
    "probando": "Ejecutando pruebas de la ronda",
    "evaluando": "Evaluando resultados",
    "verde": "Todo en verde",
    "analizando": "Analizando propuestas de mejora",
    "esperando-integracion": "Esperando integración",
};

const EXPLICACIONES: Record<string, string> = {
    "espera-candidata": "Hay una versión nueva disponible; el bucle está revisándola.",
    "promoviendo": "La candidata se publica en el canal de pruebas.",
    "actualizando": "Los aparatos reciben la capa de prueba vía la malla o conexión directa.",
    "precondiciones": "Se comprueban espacio en disco, aparatos con censo vivo y permisos de diagnóstico.",
    "probando": "Las pruebas se lanzan y se espera su resultado.",
    "evaluando": "Se analizan los veredictos de cada prueba y se calcula si hay regresión.",
    "verde": "La versión pasó todas las pruebas; falta tu aprobación.",
    "analizando": "Modelos locales y reglas generan propuestas para arreglar fallos o mejorar.",
    "esperando-integracion":
        "Las tareas de automejora están lista para integrarse en main.",
};

const ACCIONES_DUENO: Record<string, string | null> = {
    "verde": "Revisa y aprueba la versión cuando quieras.",
    "esperando-integracion": "Revisa y aprueba la versión cuando quieras.",
};

const PROGRESO: Record<string, number> = {
    "espera-candidata": 0,
    "promoviendo": 0.1,
    "actualizando": 0.2,
    "precondiciones": 0.3,
    "probando": 0.4,
    "evaluando": 0.5,
    "verde": 0.5,
    "analizando": 0.6,
    "esperando-integracion": 1,
};

export function vistaBucle(estado: unknown): VistaBucle {
    const err: Partial<VistaBucle> = {
        fase: "desconocida",
        titulo: "Sin datos del bucle",
        explicacion: "",
        iteracion: 0,
        maxIteraciones: 8,
        progreso: 0,
        parado: false,
        motivoParo: null,
        accionDelDueno: null,
    };

    if (estado === null || estado === undefined || typeof estado !== "object") {
        return err as VistaBucle;
    }

    const e = estado as Record<string, unknown>;
    const faseRaw = e.fase;

    if (typeof faseRaw !== "string") {
        return err as VistaBucle;
    }

    const iteracionRaw = e.iteracion;
    if (typeof iteracionRaw !== "number" || iteracionRaw < 0) {
        err.iteracion = 0;
    } else {
        err.iteracion = iteracionRaw;
    }

    if (faseRaw === "parado") {
        err.fase = "parado";
        err.parado = true;
        err.motivoParo = typeof e.motivo === "string" && e.motivo.length > 0
            ? e.motivo
            : "Se detuvo el bucle.";
        if (typeof e.faseAnterior === "string" && e.faseAnterior in PROGRESO) {
            err.progreso = PROGRESO[e.faseAnterior as string];
        }
        if (typeof e.motivo === "string" && e.motivo.length > 0) {
            err.titulo = "Bucle detenido";
            err.explicacion = e.motivo;
        }
        return err as VistaBucle;
    }

    if (!(faseRaw in PROGRESO)) {
        return err as VistaBucle;
    }

    err.fase = faseRaw as FaseBucle;
    err.titulo = TITULOS[faseRaw] ?? "Sin datos del bucle";
    err.explicacion = EXPLICACIONES[faseRaw] ?? "";
    err.accionDelDueno = ACCIONES_DUENO[faseRaw] ?? null;
    err.progreso = PROGRESO[faseRaw] ?? 0;

    return err as VistaBucle;
}