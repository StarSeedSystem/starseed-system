/**
 * GRP1222A · la llamada de GRUPO de prueba de la malla (orden `prueba-llamada` con `grupo`) en la app de la Mac.
 *
 * Hasta el 22-12 el banco solo marcaba llamadas 1 a 1 y no había ninguna prueba de llamadas grupales. Esta marca una
 * llamada de grupo sin servidor (malla completa, GRP1107A) con las neuronas pedidas, pide a cada una que conteste por el
 * control entre neuronas (si esa neurona aceptó a esta Mac; si no, contesta su dueño a mano), espera a que estén todas
 * dentro, la mantiene la duración pedida vigilando que siga viva y cuelga.
 *
 * Verde solo si llegaron a estar dentro a la vez tantas como se pidieron. Quién falta se dice con lo que se sabe: las que
 * no tenían enlace para invitarlas y, si faltan más, las que no aceptaron la orden de contestar. Pura salvo lo inyectado.
 */

import { medirMedios, SIN_MEDIR, type LecturaMedios } from "./medios-llamada";
import type { ResultadoGrupoMundo } from "./ordenes-malla";

export interface EstadoGrupoBanco {
    /** Hay una llamada activa en esta app. */
    activa: boolean;
    /** Participantes dentro que no son esta Mac. */
    otros: number;
    /** La cámara propia va encendida. */
    camara?: boolean;
}

export interface IoGrupoBanco {
    /** Marca la llamada de grupo. `invitadas`: las neuronas a las que salió la invitación (ids en minúsculas). */
    empezar(destinos: string[]): Promise<{ ok: boolean; motivo?: string; invitadas: string[] }>;
    /** Pide a esa neurona, por el control entre neuronas, que conteste el timbre. */
    pedirContestar(neurona: string): Promise<{ ok: boolean; motivo?: string }>;
    estado(): Promise<EstadoGrupoBanco>;
    colgar(): Promise<void>;
    /**
     * PSP0102J · saca a esa neurona de la llamada de prueba en la que siga. `desdeMs`: cuándo empezó esta prueba; sin él
     * solo suelta las que se declaran del banco. Nunca la de una persona.
     */
    soltar?(neurona: string, desdeMs: number | null): Promise<unknown>;
    /** PSP1224A · lo recibido hasta ahora en esta neurona. */
    leerMedios?(): Promise<LecturaMedios | null>;
    ahora(): number;
    dormir(ms: number): Promise<void>;
    anotar?(detalle: string): void;
}

/** La invitación de grupo dura 45 s (ESPERA_INVITACION_MS); se espera un poco más a que entren todas. */
export const ESPERA_GRUPO_MS = 60_000;
export const PASO_GRUPO_MS = 1_000;
/** El timbre tarda en llegar: «sin-timbre» se reintenta cada 2 s durante este rato. */
export const ESPERA_ORDEN_CONTESTAR_MS = 20_000;
/** PSP0102I · motivos que se pasan solos: aún no suena, o el enlace con esa neurona todavía se está abriendo. */
const CONTESTAR_PASAJEROS: ReadonlySet<string> = new Set(["sin-timbre", "sin-enlace", "sin-respuesta", "orden-sin-respuesta"]);

/** Un motivo corto y sin espacios, apto para la línea del registro. */
export function limpiarMotivoGrupo(m: unknown): string {
    const t = String(m ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    return t.replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "sin-dato";
}

/** Quién falta, con lo que se sabe. Pura. */
export function quienFalta(e: { pedidas: string[]; invitadas: Set<string>; sinOrden: Set<string>; maxOtros: number }): string[] {
    const sinEnlace = e.pedidas.filter((d) => !e.invitadas.has(d));
    const corto = Math.max(0, e.invitadas.size - e.maxOtros);
    if (!corto) return sinEnlace;
    const dudosas = [...e.pedidas.filter((d) => e.invitadas.has(d) && e.sinOrden.has(d)), ...e.pedidas.filter((d) => e.invitadas.has(d) && !e.sinOrden.has(d))];
    return [...sinEnlace, ...dudosas.slice(0, corto)];
}

export async function contestarConReintento(io: Pick<IoGrupoBanco, "pedirContestar" | "ahora" | "dormir">, neurona: string, t0: number): Promise<{ ok: boolean; motivo?: string }> {
    let ultimo: { ok: boolean; motivo?: string } = { ok: false, motivo: "sin-timbre" };
    while (io.ahora() - t0 < ESPERA_ORDEN_CONTESTAR_MS) {
        try {
            ultimo = await io.pedirContestar(neurona);
        } catch (e) {
            ultimo = { ok: false, motivo: e instanceof Error ? e.message : String(e) };
        }
        if (ultimo.ok || !CONTESTAR_PASAJEROS.has(limpiarMotivoGrupo(ultimo.motivo))) return ultimo;
        await io.dormir(2_000);
    }
    return ultimo;
}

export async function llamadaGrupoDeBanco(io: IoGrupoBanco, destinos: string[], duracionMs: number): Promise<ResultadoGrupoMundo> {
    const pedidas = Array.from(new Set(destinos.map((d) => d.toLowerCase())));
    const nada = { medio: "enlace-datos" as const, audio: false, video: false, reanudacionMs: 0, presentes: 0 };
    // En grupo, si se va quien llamó, las demás siguen hablando entre ellas: el 02-01 los dos Android se quedaron dentro
    // y todo lo siguiente salió «en-llamada». Quien las metió en la prueba las saca.
    const soltar = (desdeMs: number | null) => Promise.all(io.soltar ? pedidas.map((d) => io.soltar?.(d, desdeMs).catch(() => undefined)) : []);
    await soltar(null);
    const t0 = io.ahora();
    const colgar = async () => {
        await io.colgar().catch(() => undefined);
        await soltar(t0);
    };
    try {
        const inicio = await io.empezar(pedidas);
        if (!inicio.ok) {
            await colgar();
            return { ok: false, ...nada, faltan: pedidas, motivo: `sin-marcar:${limpiarMotivoGrupo(inicio.motivo)}` };
        }
        const invitadas = new Set(inicio.invitadas.map((d) => d.toLowerCase()).filter((d) => pedidas.includes(d)));
        io.anotar?.(`grupo marca pedidas=${pedidas.length} invitadas=${invitadas.size}${pedidas.some((d) => !invitadas.has(d)) ? ` sin-enlace=${pedidas.filter((d) => !invitadas.has(d)).map((d) => d.slice(0, 8)).join(",")}` : ""}`);
        if (!invitadas.size) {
            await colgar();
            return { ok: false, ...nada, faltan: pedidas, motivo: "sin-enlace-con-ninguna" };
        }
        // Que contesten: por orden de control (en paralelo); quien no la acepta puede contestar a mano.
        const sinOrden = new Set<string>();
        await Promise.all(
            Array.from(invitadas).map(async (d) => {
                const r = await contestarConReintento(io, d, io.ahora());
                if (!r.ok) {
                    sinOrden.add(d);
                    io.anotar?.(`grupo contestar-por-orden neurona=${d.slice(0, 8)} motivo=${limpiarMotivoGrupo(r.motivo)}`);
                }
            }),
        );
        let maxOtros = 0;
        const mirar = (s: EstadoGrupoBanco) => {
            maxOtros = Math.max(maxOtros, s.otros);
        };
        let e = await io.estado();
        mirar(e);
        while (e.otros < invitadas.size) {
            if (!e.activa) break;
            if (io.ahora() - t0 >= ESPERA_GRUPO_MS) break;
            await io.dormir(PASO_GRUPO_MS);
            e = await io.estado();
            mirar(e);
        }
        if (!e.activa && maxOtros === 0) {
            await soltar(t0);
            return { ok: false, ...nada, faltan: pedidas, motivo: "colgada-sin-contestar" };
        }
        if (maxOtros === 0) {
            await colgar();
            return { ok: false, ...nada, faltan: pedidas, motivo: "nadie-contesto" };
        }
        const tc = io.ahora();
        io.anotar?.(`grupo dentro otros=${e.otros}/${invitadas.size} tras_s=${Math.round((tc - t0) / 1000)}`);
        // PSP1224A · lo que llega aquí, sumado entre todas: no distingue de quién.
        const leer = io.leerMedios?.bind(io);
        const [medido = SIN_MEDIR] = leer ? await medirMedios({ leer: async () => [await leer()], ahora: () => io.ahora(), dormir: (ms) => io.dormir(ms) }, t0 + duracionMs) : [];
        // Mantener la duración pedida (contada desde que se marcó), vigilando que siga viva.
        while (io.ahora() - t0 < duracionMs) {
            await io.dormir(Math.min(PASO_GRUPO_MS, Math.max(0, duracionMs - (io.ahora() - t0))));
            const s = await io.estado();
            mirar(s);
            if (!s.activa) {
                await soltar(t0);
                return {
                    ok: false,
                    medio: "enlace-datos",
                    ...medido,
                    reanudacionMs: 0,
                    presentes: maxOtros,
                    faltan: quienFalta({ pedidas, invitadas, sinOrden, maxOtros }),
                    motivo: "se-corto",
                };
            }
        }
        await colgar();
        return { ok: true, medio: "enlace-datos", ...medido, reanudacionMs: 0, presentes: maxOtros, faltan: quienFalta({ pedidas, invitadas, sinOrden, maxOtros }) };
    } catch (err) {
        await colgar();
        return { ok: false, ...nada, faltan: pedidas, motivo: limpiarMotivoGrupo(err instanceof Error ? err.message : err) };
    }
}
