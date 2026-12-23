/**
 * ¿Cómo se conecta ESTA página de /metagenesis al motor? (2026-10-10)
 * ─────────────────────────────────────────────────────────────────────────────
 * Puro (todo lo de fuera entra por `deps`), para probarlo sin navegador ni Supabase. Orden:
 *   1. Abierta en la propia Mac (localhost) → «local»: no cambia nada.
 *   2. Sin sesión → «sin-sesion». No miembro → «no-miembro» (explicación y su Genesis).
 *   3. ¿La propia página la sirve la Mac (Wi‑Fi de casa, túnel viejo de Genesis)? Se sondea el
 *      mismo origen con el token: si contesta, «conectado» sin túnel nuevo.
 *   4. Si no, se lee la fila `metagenesis_motor` y se SONDEA la URL publicada con el token
 *      (aunque el latido sea viejo: manda lo medido). 200 → «conectado»; 401/403 →
 *      «rechazado»; sin respuesta → «mac-apagada» con el último latido.
 * SOP: architecture/metagenesis-remoto-tunel.md
 */

import {
    abiertoEnLaMac,
    CANDIDATOS_MOTOR_LOCAL,
    esAppNativaLocal,
    leerFilaMotor,
    motorUrlValida,
    type FilaMotor,
    type LecturaMotor,
    type MotorCandidato,
    type SondaMotor,
    sondearMultiples,
} from "@/lib/metagenesis/remoto";

export type FaseConexion =
    | { fase: "local" }
    | { fase: "sin-sesion" }
    | { fase: "no-miembro" }
    | {
          fase: "conectado";
          base: string;
          /** Por dónde se llegó al motor: el túnel de la Mac, el nodo A1, esta misma página… */
          desde: "tunel" | "a1" | "esta-pagina" | "motor-local" | "entorno-alterno";
          maquina: string | null;
          /** Momento (ms) de la última sonda que contestó: la prueba de vida que se enseña. */
          comprobadoEn: number;
      }
    | { fase: "mac-apagada"; latidoHaceMs: number | null; motivo: string; maquina: string | null }
    | { fase: "rechazado"; estado?: number }
    | { fase: "sin-tabla"; motivo: string }
    | { fase: "error"; motivo: string }
    | {
          fase: "sin-motor";
          /** Lista de motores probados con su último latido y motivo de fallo. */
          probados: Array<{ maquina: string; latidoHaceMs: number | null; motivo: string }>;
      };

export interface DepsConexion {
    hostname: string;
    /** Puerto de la página (`location.port`): el servidor local de la app de escritorio no es la Mac. */
    puerto?: string;
    origenPagina: string;
    hostsExtra: string[];
    /** Motores externos / Oracle / entornos alternos configurados para intentar si falla la Mac. */
    motoresAlternativos?: readonly { base: string; maquina?: string | null }[];
    token: (forzar?: boolean) => Promise<string | null>;
    acceso: () => Promise<{ miembro: boolean } | null>;
    leerMotor: () => Promise<LecturaMotor>;
    leerMotores: (hostsExtra: string[]) => Promise<{ ok: true; candidatos: MotorCandidato[] } | { ok: false; motivo: string; sinTabla?: boolean }>;
    sondear: (base: string, token: string | null) => Promise<SondaMotor>;
    ahora: () => number;
}

/** PURA. Por qué no hay consola ahora mismo, con lo que dice cada fase (nunca un motivo prestado). */
export function motivoSinConsola(fase: FaseConexion): string {
    switch (fase.fase) {
        case "mac-apagada":
        case "error":
        case "sin-tabla":
            return fase.motivo;
        case "sin-motor":
            return `Ningún motor responde: ${fase.probados.map((p) => `${p.maquina} (${p.motivo})`).join("; ")}.`;
        default:
            return "El motor no acepta la sesión.";
    }
}

export async function comprobarConexion(d: DepsConexion): Promise<FaseConexion> {
    if (abiertoEnLaMac(d.hostname, d.puerto)) return { fase: "local" };

    const token = await d.token(false);
    if (!token) return { fase: "sin-sesion" };
    // (2026-12-22) A la vez y no en fila: el acceso, la sonda de esta página y la lista de motores
    // eran tres viajes de red seguidos. Se decide en el mismo orden de siempre.
    const enParalelo = <T,>(p: Promise<T>): Promise<T> => {
        p.catch(() => undefined); // si se sale antes de leerla, su fallo no queda suelto
        return p;
    };
    const sondaAqui = enParalelo(d.sondear(d.origenPagina, token));
    const motores = enParalelo(d.leerMotores(d.hostsExtra));
    const acceso = await d.acceso();
    if (!acceso) return { fase: "error", motivo: "No se pudo comprobar tu acceso a MetaGenesis (sin red o sin la tabla de accesos)." };
    if (!acceso.miembro) return { fase: "no-miembro" };

    // ¿Esta página la sirve la propia Mac? Entonces basta con mandar el token al mismo origen.
    const aqui = await sondaAqui;
    if (aqui.ok) {
        return { fase: "conectado", base: d.origenPagina, desde: "esta-pagina", maquina: null, comprobadoEn: d.ahora() };
    }

    // Si es la app nativa en su servidor local (127.0.0.1:47610..47619 o tauri.localhost),
    // sondeamos directamente el motor local de la misma máquina (:9002) antes del túnel.
    let rechazoLocal: number | undefined;
    if (esAppNativaLocal(d.hostname, d.puerto)) {
        for (const cand of CANDIDATOS_MOTOR_LOCAL) {
            if (cand === d.origenPagina) continue;
            const sLocal = await d.sondear(cand, token);
            if (sLocal.ok) {
                return {
                    fase: "conectado",
                    base: cand,
                    desde: "motor-local",
                    maquina: "esta máquina (local :9002)",
                    comprobadoEn: d.ahora(),
                };
            }
            if (sLocal.tipo === "rechazado" && rechazoLocal === undefined) rechazoLocal = sLocal.estado;
        }
    }

    // 1) Leer la tabla NUEVA de motores múltiples
    const lecturaNueva = await motores;
    const candidatosNuevos = lecturaNueva.ok ? lecturaNueva.candidatos : [];

    // 2) Leer la tabla VIEJA (compatibilidad) si no hay candidatos nuevos
    let filaVieja: MotorCandidato | null = null;
    let filaViejaCruda: FilaMotor | null = null;
    let lecturaViejaOk = false;
    if (candidatosNuevos.length === 0) {
        const lectura = await d.leerMotor();
        lecturaViejaOk = lectura.ok;
        if (lectura.ok && lectura.fila) {
            filaViejaCruda = lectura.fila;
            if (lectura.fila.encendido) {
                const baseVieja = motorUrlValida(lectura.fila.url, { hostsExtra: d.hostsExtra });
                if (baseVieja) {
                    filaVieja = {
                        maquina: lectura.fila.maquina?.trim() || "Mac",
                        url: baseVieja,
                        tipo: "mac",
                        ultimo_latido: lectura.fila.ultimo_latido,
                    };
                }
            }
        }
    }

    // 3) Construir lista completa de candidatos a sondear (nuevos + vieja + alternativos)
    const todosCandidatos: MotorCandidato[] = [...candidatosNuevos];
    if (filaVieja) todosCandidatos.push(filaVieja);
    if (d.motoresAlternativos?.length) {
        for (const m of d.motoresAlternativos) {
            const valida = motorUrlValida(m.base, { hostsExtra: d.hostsExtra, origenPagina: d.origenPagina, permitirLocal: true });
            if (!valida) continue;
            if (todosCandidatos.some((c) => c.url === valida)) continue;
            todosCandidatos.push({
                maquina: m.maquina ?? "entorno-alterno",
                url: valida,
                tipo: "otro",
                ultimo_latido: null,
            });
        }
    }

    // 4) Si no hay ningún candidato, devolver error según corresponda
    if (todosCandidatos.length === 0) {
        if (rechazoLocal !== undefined) return { fase: "rechazado", estado: rechazoLocal };
        if (!lecturaNueva.ok && lecturaNueva.sinTabla && !lecturaViejaOk) {
            return { fase: "sin-tabla", motivo: lecturaNueva.motivo };
        }
        if (!lecturaViejaOk) {
            // La tabla vieja tampoco existe o falló
            const lectura = await d.leerMotor();
            if (!lectura.ok) return lectura.sinTabla ? { fase: "sin-tabla", motivo: lectura.motivo } : { fase: "error", motivo: lectura.motivo };
        }
        // Tabla vieja existe pero fila dice encendido=false: usar su motivo
        if (filaViejaCruda) {
            const resumen = leerFilaMotor(filaViejaCruda, d.ahora(), d.hostsExtra);
            return {
                fase: "mac-apagada",
                latidoHaceMs: resumen.latidoHaceMs,
                motivo: resumen.motivo || "El túnel de la Mac está apagado.",
                maquina: filaViejaCruda.maquina?.trim() || "Mac",
            };
        }
        return { fase: "mac-apagada", latidoHaceMs: null, motivo: "No hay motores de MetaGenesis publicados.", maquina: null };
    }

    // 5) Sondear TODOS a la vez con tope por motor
    const resultado = await sondearMultiples(todosCandidatos, token, d.sondear, 8000);

    // 6) Si alguno contestó OK → conectado
    if (resultado.elegido) {
        const tipo = resultado.elegido.tipo;
        const desde = tipo === "mac"
            ? "tunel"
            : tipo === "a1"
                ? "a1"
                : "entorno-alterno";
        return {
            fase: "conectado",
            base: resultado.elegido.url,
            desde,
            maquina: resultado.elegido.maquina,
            comprobadoEn: d.ahora(),
        };
    }

    // 7) Si hubo rechazo en la app nativa local, priorizar ese rechazo
    if (rechazoLocal !== undefined) return { fase: "rechazado", estado: rechazoLocal };

    // 8) Ninguno contestó → fase "sin-motor" con la lista de lo probado
    const probados = resultado.probados.map((p) => {
        const latidoHaceMs = p.motor.ultimo_latido ? Math.max(0, d.ahora() - Date.parse(p.motor.ultimo_latido)) : null;
        let motivo = "Sin respuesta";
        if (!p.sonda.ok && p.sonda.tipo === "rechazado") motivo = `Rechazado (${p.sonda.estado})`;
        else if (!p.sonda.ok && p.sonda.tipo === "no-es-motor") motivo = `No es motor (${p.sonda.estado})`;
        return { maquina: p.motor.maquina, latidoHaceMs, motivo };
    });

    // Si solo existe la Mac (tabla vieja) y no hay tabla nueva, mantener "mac-apagada" para compatibilidad
    // Pero si la sonda dijo "rechazado", devolver rechazado (comportamiento original)
    const soloMacVieja = !lecturaNueva.ok && lecturaNueva.sinTabla && filaVieja && candidatosNuevos.length === 0 && !d.motoresAlternativos?.length;
    if (soloMacVieja && filaVieja) {
        const sondaMac = resultado.probados.find((p) => p.motor.maquina === filaVieja.maquina)?.sonda;
        if (sondaMac?.ok === false && sondaMac.tipo === "rechazado") {
            return { fase: "rechazado", estado: sondaMac.estado };
        }
        const resumen = leerFilaMotor(lecturaViejaOk ? { ...filaVieja, motivo: null } as any : null, d.ahora(), d.hostsExtra);
        return {
            fase: "mac-apagada",
            latidoHaceMs: resumen.latidoHaceMs,
            motivo: resumen.motivo || "El túnel de la Mac no contesta.",
            maquina: filaVieja.maquina,
        };
    }

    return { fase: "sin-motor", probados };
}
