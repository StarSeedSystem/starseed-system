/**
 * BAN1221A · la llamada de prueba de la malla (orden `prueba-llamada`) en la app de la Mac.
 *
 * Antes, `hacerLlamada` marcaba y luego pedía «contestar» EN LA PROPIA MAC: con la llamada saliente ya activa eso
 * nunca funciona («otra-llamada» / «sin-timbre»), así que a los 20 s colgaba y anotaba «sin-timbre» aunque la otra
 * neurona hubiera contestado y los dos vieran el vídeo (21-12, 22:46 UTC: tableta contestada, ICE conectado,
 * vídeo en las dos puntas, y la prueba salió «fallo sin-timbre» tras 6 s de llamada).
 *
 * Ahora: se marca, se ESPERA a que la otra punta conteste (lo dice el motor de la llamada: `contestada`), se
 * mantiene la llamada la duración pedida vigilando que siga viva y se cuelga. Quien contesta es la otra neurona:
 * su dueño, o ella misma cuando le llega la orden firmada «contestar» (PSP1224A). Aquí no se contesta nada.
 *
 * PSP1224A: el sonido y la imagen se MIDEN en los dos lados antes de cerrar el micro. Lo que no se pudo medir va `null`.
 */

import { contestarConReintento, limpiarMotivoGrupo } from "./llamada-grupo-banco";
import { enTodos, medirMedios, SIN_MEDIR, type LecturaMedios } from "./medios-llamada";
import type { RecepcionLlamada } from "./ordenes-malla";

export interface EstadoLlamadaBanco {
    /** Hay una llamada activa en esta app. */
    activa: boolean;
    /** La otra punta contestó (hay alguien presente). */
    contestada: boolean;
    /** La cámara propia va encendida. */
    camara?: boolean;
    /** Por dónde va la llamada, si el motor lo dice. */
    via?: string | null;
}

export interface IoLlamadaBanco {
    local(nombre: string, args: Record<string, unknown>): Promise<unknown>;
    estado(): Promise<EstadoLlamadaBanco>;
    ahora(): number;
    dormir(ms: number): Promise<void>;
    /** Promesa con tope: si no termina en `ms`, vale `porDefecto`. */
    conTope<T>(p: Promise<T>, ms: number, porDefecto: T): Promise<T>;
    /** PSP1224A · pide a la otra neurona que conteste el timbre. */
    pedirContestar?(): Promise<{ ok: boolean; motivo?: string }>;
    /** PSP1224A · lo recibido hasta ahora aquí y en la otra neurona (`null`: no se pudo leer). */
    leerMedios?(): Promise<[LecturaMedios | null, LecturaMedios | null]>;
}

export interface ResultadoLlamadaBanco {
    ok: boolean;
    medio: "enlace-datos";
    audio: boolean | null;
    video: boolean | null;
    recepcion?: RecepcionLlamada;
    reanudacionMs: number;
    motivo?: string;
    /** Segundos que duró contestada (desde que contestaron hasta colgar o cortarse). */
    durContestadaS?: number;
    /** Segundos hasta que contestaron. */
    contestoTrasS?: number;
}

/** BAN1222C · marcar espera el enlace (hasta 8 s) y el acuse del timbre (ventana de 30 s, cola-timbre): con 25 s el tope
 *  tapaba el motivo real («sin acuse») con «sin-marcar». 45 s deja terminar a los dos. */
export const TOPE_MARCAR_MS = 45_000;

/** Un motivo corto y sin espacios, apto para la línea del registro. */
function limpiarMotivo(m: unknown): string {
    const t = String(m ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return t.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "sin-dato";
}
export const ESPERA_CONTESTA_MS = 30_000;
export const PASO_VIGILA_MS = 1_000;

export async function llamadaDeBanco(io: IoLlamadaBanco, destino: string, duracionMs: number): Promise<ResultadoLlamadaBanco> {
    const nada = { medio: "enlace-datos" as const, audio: false, video: false, reanudacionMs: 0 };
    const colgar = () => io.local("colgar", {}).catch(() => undefined);
    const t0 = io.ahora();
    try {
        // BAN1222C · el porqué de no marcar viaja en el motivo («sin-marcar:otra-llamada»): el 22-12 dos pruebas salieron
        // «sin-marcar» en 11 s sin una pista. Y `llamar` puede responder { ok:false, motivo } sin lanzar: eso tampoco es marcar.
        const llamar = io.local("llamar", { neurona: destino, tipo: "video" });
        const marcar = await io.conTope<string>(
            llamar.then(
                (r) => {
                    const o = r as { ok?: unknown; motivo?: unknown } | null | undefined;
                    return o && typeof o === "object" && o.ok === false ? `no-marca-${limpiarMotivo(o.motivo)}` : "";
                },
                (e: unknown) => limpiarMotivo(e instanceof Error ? e.message : e),
            ),
            TOPE_MARCAR_MS,
            "tope",
        );
        if (marcar) {
            // BAN1222D · Si se rindió por tope, la llamada puede empezar DESPUÉS (el 22-12 dos marcaron a los 5 min, al
            // volver la ventana, y la siguiente prueba salió «otra-llamada»): en cuanto termine de marcar, se cuelga.
            if (marcar === "tope") void llamar.then(colgar, () => undefined);
            await colgar();
            return { ok: false, ...nada, motivo: `sin-marcar:${marcar}` };
        }
        let sinOrden = "";
        if (io.pedirContestar) {
            const pedirContestar = io.pedirContestar.bind(io);
            void contestarConReintento({ pedirContestar, ahora: () => io.ahora(), dormir: (ms) => io.dormir(ms) }, destino, io.ahora()).then((r) => {
                if (!r.ok) sinOrden = `:${limpiarMotivoGrupo(r.motivo)}`;
            });
        }
        // Esperar a que la otra punta conteste. Si la llamada se acaba antes, nadie contestó (rechazo o caída).
        let e = await io.estado();
        while (!e.contestada) {
            if (!e.activa) return { ok: false, ...nada, motivo: "colgada-sin-contestar" };
            if (io.ahora() - t0 >= ESPERA_CONTESTA_MS) {
                await colgar();
                return { ok: false, ...nada, motivo: `sin-contestar${sinOrden}` };
            }
            await io.dormir(PASO_VIGILA_MS);
            e = await io.estado();
        }
        const tc = io.ahora();
        const contestoTrasS = Math.round((tc - t0) / 1000);
        // Antes de cerrar el micro y cortar la IP: después ya no llegaría voz que contar.
        const leerMedios = io.leerMedios?.bind(io);
        const [aqui = SIN_MEDIR, alli = SIN_MEDIR] = leerMedios ? await medirMedios({ leer: leerMedios, ahora: () => io.ahora(), dormir: (ms) => io.dormir(ms) }, t0 + duracionMs) : [];
        const medido = { audio: enTodos([aqui.audio, alli.audio]), video: enTodos([aqui.video, alli.video]), ...(leerMedios ? { recepcion: { aqui, alli } } : {}) };
        await io.local("micro", { activo: false }).catch(() => undefined); // mudo
        await io.local("simular-corte-ip", {}).catch(() => undefined);
        const corte = io.ahora();
        await io.local("simular-vuelve-ip", {}).catch(() => undefined);
        const reanudacionMs = io.ahora() - corte;
        // Mantener la llamada la duración pedida (contada desde que se marcó), vigilando que siga viva.
        while (io.ahora() - t0 < duracionMs) {
            await io.dormir(Math.min(PASO_VIGILA_MS, Math.max(0, duracionMs - (io.ahora() - t0))));
            const s = await io.estado();
            if (!s.activa) {
                return {
                    ok: false,
                    medio: "enlace-datos",
                    ...medido,
                    reanudacionMs,
                    motivo: "se-corto",
                    durContestadaS: Math.round((io.ahora() - tc) / 1000),
                    contestoTrasS,
                };
            }
        }
        await colgar();
        return { ok: true, medio: "enlace-datos", ...medido, reanudacionMs, durContestadaS: Math.round((io.ahora() - tc) / 1000), contestoTrasS };
    } catch (err) {
        await colgar();
        return { ok: false, ...nada, motivo: err instanceof Error ? err.message.slice(0, 40) : "fallo" };
    }
}
