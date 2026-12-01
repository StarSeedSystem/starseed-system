/**
 * elector-caminos — un solo elector de caminos para el control remoto (y reutilizable por archivos,
 * llamadas, internet compartido y apps en nodos). Mide a la vez todos los carriles disponibles
 * de la pareja (latencia, caudal, pérdidas) y asigna cada función a su mejor carril.
 * ══════════════════════════════════════════════════════════════════════════════════════════════
 * Principio (Maggasukha, 30-11): "la función principal de las capas de conciencia y señales de la
 * malla es el vínculo directo entre los aparatos sin necesidad del router; el router es un nodo más,
 * y la neurona de cada aparato también es un nodo. El autoenrutamiento debe analizar a la vez todas
 * las posibilidades de vínculo directo por cada antena para elegir lo mejor para transmitir y
 * fraccionar la información..., cada antena en su mejor función, lo más directo y eficiente
 * posible; por ejemplo, en el control remoto con neuronas cercanas debe ir directo P2P y no por el
 * router ni por otra capa de internet de StarSeed; multiseñal, simultánea y fraccionada, con el
 * mejor cifrado, como una malla viva".
 *
 * Módulo PURO (sin red, sin DOM, sin reloj propio): lo importan el estado vivo, la interfaz y las
 * pruebas. Nunca lanza, no abre antenas ni permisos.
 */

import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import type { CandidatoMedio } from "@/lib/mensajeria/medios/tipos";
import { medioDeEnlaceUsado } from "@/lib/control-remoto/medio";
import { crearSelectorPonderado, pesosPorCapacidad } from "@/lib/malla/eleccion-enlace";

/** Funciones de una sesión que necesitan carril propio. */
export type FuncionSesion = "ordenes" | "entrada" | "video" | "telemetria" | "archivo";

/** Un carril medido con sus métricas. */
export interface CarrilesMedidos {
    enlaceId: string;
    /** Tipo de enlace original (local, cuenta, nativo, ble, etc.) */
    tipoOriginal: EnlaceDisponible["tipo"];
    /** Medio real clasificado (bluetooth, wifi-directo, red-local, internet, nodo, turn, servidor, lora) */
    medio: "bluetooth" | "wifi-directo" | "red-local" | "internet" | "nodo" | "turn" | "servidor" | "lora";
    /** ¿Es un carril directo (sin router/servidor de por medio)? */
    directo: boolean;
    /** Latencia medida (ms); null = sin medir. */
    rttMs: number | null;
    /** Caudal medido (kbit/s); null = sin medir. */
    capacidadKbps: number | null;
    /** Pérdida medida (0..1); null = sin medir. */
    perdida: number | null;
    /** ¿El carril está abierto y llega al destino? */
    disponible: boolean;
    /** Alcance del enlace (a qué aparato/cuenta llega). */
    alcanza: EnlaceDisponible["alcanza"];
}

/** Decisión del elector para una función concreta. */
export interface DecisionFuncion {
    funcion: FuncionSesion;
    /** Carril elegido (id del enlace). */
    enlaceId: string | null;
    /** Medio del carril elegido. */
    medio: CarrilesMedidos["medio"] | null;
    /** ¿Es directo? */
    directo: boolean;
    /** Métricas del elegido. */
    rttMs: number | null;
    capacidadKbps: number | null;
    perdida: number | null;
    /** Por qué ganó este carril. */
    motivo: string;
    /** Carril de respaldo (si el principal cae). */
    respaldo: string | null;
}

/** Plan completo del elector para una sesión. */
export interface PlanElector {
    /** Una decisión por función. */
    decisiones: DecisionFuncion[];
    /** Todos los carriles medidos (para el registro honesto). */
    carrilesMedidos: CarrilesMedidos[];
    /** Carriles usados para reparto multitrayecto (archivos/video fragmentado). */
    reparto: Array<{ enlaceId: string; funcion: FuncionSesion; peso: number }>;
    /** Resumen legible para la persona. */
    resumen: string;
    /** Marca de tiempo de la decisión (ms epoch). */
    timestamp: number;
}

/** Opciones de configuración del elector. */
export interface OpcionesElector {
    /** Umbral de latencia para considerar "baja latencia" (ms). */
    umbralLatenciaMs: number;
    /** Umbral de caudal para considerar "alto caudal" (kbit/s). */
    umbralCaudalKbps: number;
    /** Histéresis: fracción mínima de mejora para cambiar de carril (0.3 = 30%). */
    histeresisFraccion: number;
    /** Histéresis: ms mínimos de mejora para latencia. */
    histeresisMs: number;
    /** Histéresis: fracción mínima de mejora para caudal. */
    histeresisCaudalFraccion: number;
    /** Tiempo mínimo de permanencia en un carril antes de reevaluar (ms). */
    permanenciaMs: number;
    /** Preferir directo cuando los aparatos están cerca (mismo carril directo disponible). */
    preferirDirecto: boolean;
    /** El router solo gana si es claramente mejor (factor de caudal/latencia). */
    routerSoloSiGanaClaro: number;
}

/** Valores por defecto del elector. */
export const OPCIONES_DEFECTO: OpcionesElector = {
    umbralLatenciaMs: 40,
    umbralCaudalKbps: 2000,
    histeresisFraccion: 0.3,
    histeresisMs: 15,
    histeresisCaudalFraccion: 0.5,
    permanenciaMs: 6000,
    preferirDirecto: true,
    routerSoloSiGanaClaro: 1.5,
};

/** Estado previo para histéresis. */
export interface EstadoPrevioElector {
    /** Última decisión por función (enlaceId). */
    decisiones: Record<FuncionSesion, string | null>;
    /** Desde cuándo está en uso cada carril (ms epoch). */
    desde: Record<string, number>;
    /** Última vez que se midió (ms epoch). */
    ultimaMedida: number;
}

/**
 * Transforma candidatos del transporte a carriles medidos del elector.
 * Puro y determinista.
 */
export function candidatosACarriles(
    candidatos: readonly CandidatoMedio[],
    esWifiDirecto: (id: string) => boolean
): CarrilesMedidos[] {
    const out: CarrilesMedidos[] = [];
    for (const c of candidatos) {
        if (!c.abierto || !c.llega) continue;
        // No filtramos relevo: es un carril de capa válido, solo no es directo

        const real = medioDeEnlaceUsado(
            { enlaceId: c.enlaceId, medio: c.medio, ruta: c.ruta },
            esWifiDirecto
        );

        out.push({
            enlaceId: c.enlaceId,
            tipoOriginal: c.medio,
            medio: real.medio ?? "internet",
            directo: real.camino === "directo",
            rttMs: typeof c.rttMs === "number" && Number.isFinite(c.rttMs) ? c.rttMs : null,
            capacidadKbps: typeof c.capacidadKbps === "number" && c.capacidadKbps > 0 ? c.capacidadKbps : null,
            perdida: typeof c.perdida === "number" && Number.isFinite(c.perdida) ? c.perdida : null,
            disponible: true,
            alcanza: { difusion: false }, // se completará según el destino real
        });
    }
    return out;
}

/**
 * Puntúa un carril para una función concreta.
 * Menor puntuación = mejor.
 * Puro y determinista.
 */
function puntuarCarril(
    carril: CarrilesMedidos,
    funcion: FuncionSesion,
    opciones: OpcionesElector,
    prefieroDirecto: boolean
): number {
    const rtt = carril.rttMs ?? 1000; // sin medir = peor
    const kbps = carril.capacidadKbps ?? 0;
    const perdida = carril.perdida ?? 0;

    let puntuacion = 0;

    switch (funcion) {
        case "ordenes":
        case "entrada":
            // Prioridad absoluta: menor latencia
            puntuacion = rtt;
            // Penalizar pérdidas
            puntuacion += perdida * 1000;
            // Bonus por directo si preferimos directo
            if (prefieroDirecto && carril.directo) puntuacion *= 0.8;
            break;

        case "video":
            // Prioridad: mayor caudal, luego menor latencia
            if (kbps > 0) {
                puntuacion = 10000 / kbps; // inverso del caudal
            } else {
                puntuacion = rtt; // fallback a latencia
            }
            // Penalizar pérdidas fuerte para video
            puntuacion += perdida * 5000;
            if (prefieroDirecto && carril.directo) puntuacion *= 0.9;
            break;

        case "archivo":
            // Para archivos: caudal sostenido, tolera más latencia
            if (kbps > 0) {
                puntuacion = 5000 / kbps;
            } else {
                puntuacion = rtt * 0.5;
            }
            if (prefieroDirecto && carril.directo) puntuacion *= 0.85;
            break;

        case "telemetria":
            // Telemetría: lo que sea, prioridad baja
            puntuacion = rtt * 0.1 + (1 / Math.max(1, kbps)) * 100;
            break;
    }

    // El router (servidor/nodo/turn) solo si gana claramente
    if (!carril.directo) {
        puntuacion *= opciones.routerSoloSiGanaClaro;
    }

    return puntuacion;
}

/**
 * Elige el mejor carril para una función, con histéresis.
 * Puro y determinista.
 */
function elegirParaFuncion(
    carriles: CarrilesMedidos[],
    funcion: FuncionSesion,
    estadoPrevio: EstadoPrevioElector | null,
    opciones: OpcionesElector,
    ahora: number
): DecisionFuncion {
    const disponibles = carriles.filter((c) => c.disponible);
    if (disponibles.length === 0) {
        return {
            funcion,
            enlaceId: null,
            medio: null,
            directo: false,
            rttMs: null,
            capacidadKbps: null,
            perdida: null,
            motivo: "sin carriles disponibles",
            respaldo: null,
        };
    }

    // Pool = todos los disponibles. La preferencia por directo se maneja en el scoring.
    const pool = disponibles;

    // Puntuar todos
    const puntuados = pool.map((c) => ({
        carril: c,
        puntuacion: puntuarCarril(c, funcion, opciones, opciones.preferirDirecto),
    }));

    puntuados.sort((a, b) => a.puntuacion - b.puntuacion);
    const mejor = puntuados[0].carril;

    // Histéresis: si ya teníamos uno y sigue vivo, solo cambiamos si es CLARAMENTE mejor
    const previoId = estadoPrevio?.decisiones[funcion] ?? null;
    const previo = previoId ? pool.find((c) => c.enlaceId === previoId) : null;

    if (previo && previo.enlaceId === mejor.enlaceId) {
        // Sigue siendo el mejor
        return {
            funcion,
            enlaceId: mejor.enlaceId,
            medio: mejor.medio,
            directo: mejor.directo,
            rttMs: mejor.rttMs,
            capacidadKbps: mejor.capacidadKbps,
            perdida: mejor.perdida,
            motivo: "sigue siendo el mejor",
            respaldo: puntuados[1]?.carril.enlaceId ?? null,
        };
    }

    if (previo && estadoPrevio) {
        const desde = estadoPrevio.desde[previo.enlaceId] ?? 0;
        if (ahora - desde < opciones.permanenciaMs) {
            // No ha pasado el tiempo mínimo de permanencia
            return {
                funcion,
                enlaceId: previo.enlaceId,
                medio: previo.medio,
                directo: previo.directo,
                rttMs: previo.rttMs,
                capacidadKbps: previo.capacidadKbps,
                perdida: previo.perdida,
                motivo: "permanencia: no ha pasado el tiempo mínimo",
                respaldo: mejor.enlaceId,
            };
        }

        // Comprobar si el nuevo es CLARAMENTE mejor
        const puntuacionPrevia = puntuarCarril(previo, funcion, opciones, opciones.preferirDirecto);
        const puntuacionMejor = puntuarCarril(mejor, funcion, opciones, opciones.preferirDirecto);

        const mejoraLatencia = previo.rttMs !== null && mejor.rttMs !== null
            ? (previo.rttMs - mejor.rttMs) >= opciones.histeresisMs &&
              (previo.rttMs - mejor.rttMs) >= previo.rttMs * opciones.histeresisFraccion
            : false;

        const mejoraCaudal = previo.capacidadKbps !== null && mejor.capacidadKbps !== null
            ? mejor.capacidadKbps >= previo.capacidadKbps * (1 + opciones.histeresisCaudalFraccion)
            : false;

        const claramenteMejor = funcion === "video" ? mejoraCaudal : mejoraLatencia;

        if (!claramenteMejor) {
            return {
                funcion,
                enlaceId: previo.enlaceId,
                medio: previo.medio,
                directo: previo.directo,
                rttMs: previo.rttMs,
                capacidadKbps: previo.capacidadKbps,
                perdida: previo.perdida,
                motivo: "histeresis: el nuevo no es claramente mejor",
                respaldo: mejor.enlaceId,
            };
        }
    }

    // Cambio justificado
    let motivo = "inicial";
    if (previo) {
        if (funcion === "video") motivo = "mas-caudal";
        else motivo = "mejor-latencia";
    }

    return {
        funcion,
        enlaceId: mejor.enlaceId,
        medio: mejor.medio,
        directo: mejor.directo,
        rttMs: mejor.rttMs,
        capacidadKbps: mejor.capacidadKbps,
        perdida: mejor.perdida,
        motivo,
        respaldo: puntuados[1]?.carril.enlaceId ?? null,
    };
}

/**
 * Planifica el reparto multitrayecto para archivos/video grandes.
 * Usa el selector ponderado de eleccion-enlace.ts.
 * Puro y determinista.
 */
function planificarReparto(
    carriles: CarrilesMedidos[],
    funcion: FuncionSesion
): Array<{ enlaceId: string; funcion: FuncionSesion; peso: number }> {
    // Solo para archivo y video, y solo si hay 2+ carriles directos disponibles
    const directosDisponibles = carriles.filter((c) => c.disponible && c.directo);
    if (directosDisponibles.length < 2) return [];

    // Para video: solo carriles con caudal suficiente
    const candidatosReparto = funcion === "video"
        ? directosDisponibles.filter((c) => (c.capacidadKbps ?? 0) >= 1500) // VIDEO_MIN_KBPS
        : directosDisponibles;

    if (candidatosReparto.length < 2) return [];

    // Simular reparto: peso proporcional a capacidad
    const pesos = pesosPorCapacidad(candidatosReparto.map((c) => ({ id: c.enlaceId, capacidadKbps: c.capacidadKbps })));
    const total = pesos.reduce((s, p) => s + p.peso, 0);

    return pesos.map((p) => ({
        enlaceId: p.id,
        funcion,
        peso: total > 0 ? Math.round((p.peso / total) * 100) : Math.round(100 / pesos.length),
    }));
}

/**
 * Genera un resumen legible del plan.
 * Puro.
 */
function generarResumen(
    decisiones: DecisionFuncion[],
    carrilesMedidos: CarrilesMedidos[],
    reparto: PlanElector["reparto"]
): string {
    const lineas: string[] = [];

    for (const d of decisiones) {
        if (!d.enlaceId) continue;
        const carril = carrilesMedidos.find((c) => c.enlaceId === d.enlaceId);
        const via = carril ? `${carril.medio}${carril.directo ? " (directo)" : " (capa)"}` : "desconocido";
        const metricas = [];
        if (d.rttMs !== null) metricas.push(`${d.rttMs} ms`);
        if (d.capacidadKbps !== null) metricas.push(`${d.capacidadKbps} kbps`);
        if (d.perdida !== null) metricas.push(`${Math.round(d.perdida * 100)}% pérdida`);
        lineas.push(`${d.funcion}: ${via}${metricas.length ? ` [${metricas.join(", ")}]` : ""} — ${d.motivo}`);
    }

    if (reparto.length > 0) {
        const porFuncion = new Map<FuncionSesion, string[]>();
        for (const r of reparto) {
            if (!porFuncion.has(r.funcion)) porFuncion.set(r.funcion, []);
            porFuncion.get(r.funcion)!.push(`${r.enlaceId} (${r.peso}%)`);
        }
        for (const [func, items] of porFuncion) {
            lineas.push(`${func} (reparto): ${items.join(" + ")}`);
        }
    }

    return lineas.join("; ");
}

/**
 * electorCaminos — el elector único de caminos.
 * Mide todos los carriles a la vez y asigna cada función a su mejor carril.
 * Puro y determinista.
 */
export function electorCaminos(
    candidatos: readonly CandidatoMedio[],
    esWifiDirecto: (id: string) => boolean,
    opciones: Partial<OpcionesElector> = {},
    estadoPrevio: EstadoPrevioElector | null = null,
    ahora: number = Date.now()
): PlanElector {
    const opts = { ...OPCIONES_DEFECTO, ...opciones };

    // 1. Transformar candidatos a carriles medidos
    const carriles = candidatosACarriles(candidatos, esWifiDirecto);

    // 2. Orden de prioridad de funciones (como en multicapa-antenas.ts)
    const prioridadFunciones: FuncionSesion[] = ["video", "entrada", "ordenes", "telemetria", "archivo"];

    // 3. Elegir para cada función
    const decisiones: DecisionFuncion[] = [];
    for (const func of prioridadFunciones) {
        const decision = elegirParaFuncion(carriles, func, estadoPrevio, opts, ahora);
        decisiones.push(decision);
    }

    // 4. Planificar reparto multitrayecto para video y archivo
    const repartoVideo = planificarReparto(carriles, "video");
    const repartoArchivo = planificarReparto(carriles, "archivo");
    const reparto = [...repartoVideo, ...repartoArchivo];

    // 5. Generar resumen
    const resumen = generarResumen(decisiones, carriles, reparto);

    // 6. Actualizar estado previo para la próxima evaluación
    const nuevoEstado: EstadoPrevioElector = {
        decisiones: Object.fromEntries(decisiones.map((d) => [d.funcion, d.enlaceId])) as Record<FuncionSesion, string | null>,
        desde: estadoPrevio ? { ...estadoPrevio.desde } : {},
        ultimaMedida: ahora,
    };
    for (const d of decisiones) {
        if (d.enlaceId && (!estadoPrevio?.decisiones[d.funcion] || estadoPrevio.decisiones[d.funcion] !== d.enlaceId)) {
            nuevoEstado.desde[d.enlaceId] = ahora;
        }
    }

    return {
        decisiones,
        carrilesMedidos: carriles,
        reparto,
        resumen,
        timestamp: ahora,
    };
}

/**
 * Genera la línea de registro honesta para una sesión.
 * Cada sesión deja qué carriles había, cuáles se midieron, por qué ganó cada uno y por dónde viajó cada función.
 * Puro.
 */
export function lineaRegistroSesion(plan: PlanElector): string {
    const partes: string[] = [];

    // Carriles disponibles
    const directos = plan.carrilesMedidos.filter((c) => c.directo).map((c) => c.enlaceId);
    const capa = plan.carrilesMedidos.filter((c) => !c.directo).map((c) => c.enlaceId);
    partes.push(`carriles-directos=${directos.join(",") || "ninguno"}`);
    partes.push(`carriles-capa=${capa.join(",") || "ninguno"}`);

    // Mediciones
    const medidos = plan.carrilesMedidos.filter((c) => c.rttMs !== null || c.capacidadKbps !== null).map((c) => c.enlaceId);
    partes.push(`medidos=${medidos.join(",") || "ninguno"}`);

    // Decisiones por función
    for (const d of plan.decisiones) {
        if (d.enlaceId) {
            partes.push(`${d.funcion}=${d.enlaceId}:${d.motivo}`);
        }
    }

    // Reparto
    if (plan.reparto.length > 0) {
        const repartoStr = plan.reparto.map((r) => `${r.funcion}:${r.enlaceId}(${r.peso}%)`).join(";");
        partes.push(`reparto=${repartoStr}`);
    }

    return `control-elector ${partes.join(" ")}`;
}

/**
 * Verifica si un carril ha caído y hay que reevaluar.
 * Puro.
 */
export function carrilCaido(
    plan: PlanElector,
    funcion: FuncionSesion,
    enlaceId: string
): boolean {
    const decision = plan.decisiones.find((d) => d.funcion === funcion);
    return decision?.enlaceId === enlaceId && decision.respaldo !== null;
}

/**
 * Obtiene el carril de respaldo para una función.
 * Puro.
 */
export function carrilRespaldo(plan: PlanElector, funcion: FuncionSesion): string | null {
    const decision = plan.decisiones.find((d) => d.funcion === funcion);
    return decision?.respaldo ?? null;
}