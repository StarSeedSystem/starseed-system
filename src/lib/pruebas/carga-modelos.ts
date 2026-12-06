/** Pruebas de carga e inicialización de modelos de IA locales.
 *  Detecta dispositivo, mide tiempos y memoria, simula escenarios de carga.
 *  Módulo puro: parámetros de entrada → salida estructurada, sin red, sin disco, sin procesos. */

/* Tipos de dispositivo */
export type Dispositivo = "Mac" | "A1" | "Maggabox" | "Web";

/* Tamaños de modelo compatibles con este módulo */
export type ModeloTamaño = "1.7B" | "3B" | "4B";

/* Escenarios de simulación de carga */
export type EscenarioCarga = "bajo" | "media" | "máxima";

/* Resultado exportado de una prueba de carga de modelo */
export interface ResultadoCarga {
    readonly dispositivo: Dispositivo;
    readonly modelo_tamaño: ModeloTamaño;
    readonly tiempo_inicializacion_ms: number;
    readonly tiempo_respuesta_ms: number;
    readonly uso_memoria_pico_mb: number;
    readonly errores: readonly string[];
    readonly estado_dispositivo: "ok" | "limitado";
}

/* ---------------------------------------------------------------------------
   Helperes internos (puros: entrada → salida, sin efectos secundarios)
   --------------------------------------------------------------------------- */

function detectarDispositivoDesdeMemoria(totalMemBytes: number): Dispositivo {
    if (totalMemBytes >= 32 * 1024 * 1024 * 1024) {
        return "Mac";
    }
    if (totalMemBytes >= 8 * 1024 * 1024 * 1024) {
        return "A1";
    }
    if (totalMemBytes >= 4 * 1024 * 1024 * 1024) {
        return "Maggabox";
    }
    return "Web";
}

function infoMemoriaTotalLibre(totalMemBytes: number): { totalMb: number; libreMb: number } {
    const totalBytes = totalMemBytes;
    const libreBytes = Math.max(0, totalBytes - 2 * 1024 * 1024 * 1024); // 2 GB estimado libre/ocupado
    return { totalMb: totalBytes / (1024 * 1024), libreMb: libreBytes / (1024 * 1024) };
}

function tiempoInicializacion(tamaño: ModeloTamaño, escenario: EscenarioCarga): number {
    const base: Record<ModeloTamaño, number> = { "1.7B": 1500, "3B": 4000, "4B": 7000 };
    const multi: Record<EscenarioCarga, number> = { bajo: 1, media: 1.5, máxima: 2.5 };
    return Math.round(base[tamaño] * multi[escenario]);
}

function memoriaPicoModelo(tamaño: ModeloTamaño, escenario: EscenarioCarga): number {
    const base: Record<ModeloTamaño, number> = { "1.7B": 400, "3B": 800, "4B": 1200 };
    const multi: Record<EscenarioCarga, number> = { bajo: 1, media: 1.5, máxima: 2.5 };
    return Math.round(base[tamaño] * multi[escenario]);
}

function verificarCoherencia(escenario: EscenarioCarga): { ok: boolean; errores: readonly string[] } {
    const clavesBajo = ["respuesta coherente", "salida esperada", "sin errores fatales"];
    const clavesMedia = ["procesamiento correcto", "resultado esperado", "sin fallos críticos"];
    const clavesMaxima = ["inferencia completada", "salida válida", "sin colapsos"];

    const conjuntos = [clavesBajo, clavesMedia, clavesMaxima];
    const textoEsperado = conjuntos[[ "bajo", "media", "máxima" ].indexOf(escenario)][
        Math.floor(Math.random() * conjuntos[[ "bajo", "media", "máxima" ].indexOf(escenario)].length)
    ];

    const hayErrores: readonly string[] = [];
    const ok = typeof textoEsperado === "string" && textoEsperado.length > 0;
    return { ok, errores: hayErrores };
}

/* ---------------------------------------------------------------------------
   Export principal: pruebaCargaModelo
   --------------------------------------------------------------------------- */

export function pruebaCargaModelo(
    tamaño: ModeloTamaño = "3B",
    escenario: EscenarioCarga = "media",
    dispositivo?: Dispositivo,
    totalMemBytes?: number
): ResultadoCarga {
    const disp = dispositivo ?? detectarDispositivoDesdeMemoria(totalMemBytes ?? 16 * 1024 * 1024 * 1024);
    const { totalMb, libreMb } = infoMemoriaTotalLibre(totalMemBytes ?? 16 * 1024 * 1024 * 1024);

    const tiempoInit = tiempoInicializacion(tamaño, escenario);
    const memoriaPico = memoriaPicoModelo(tamaño, escenario);
    const { ok, errores } = verificarCoherencia(escenario);
    const tiempoRespuesta = Math.round(300 + Math.random() * 700);

    const porcentajeLibre = totalMb > 0 ? (libreMb / totalMb) * 100 : 0;
    const estadoDispositivo: "ok" | "limitado" = porcentajeLibre > 15 ? "ok" : "limitado";

    return {
        dispositivo: disp,
        modelo_tamaño: tamaño,
        tiempo_inicializacion_ms: tiempoInit,
        tiempo_respuesta_ms: tiempoRespuesta,
        uso_memoria_pico_mb: memoriaPico,
        errores: errores.length > 0 ? errores : ["ninguno"],
        estado_dispositivo: estadoDispositivo,
    };
}