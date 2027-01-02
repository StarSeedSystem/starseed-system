/**
 * PSP1224A · `prueba-vpn`: enciende la VPN del aparato, mira si pasa internet y la deja como estaba. Nunca la pone, la
 * quita ni acepta diálogos: si falta el permiso del sistema, lo dice y no toca nada.
 */

import type { EstadoVpnAparato } from "@/lib/network/vpn-aparato";
import type { MedidaVpn } from "./ordenes-dentro";

/** Si la página se recarga a mitad de prueba, esto dice que hay que apagarla. */
export const CLAVE_RESTAURAR = "starseed.banco.vpn-restaurar.v1";
const ESPERA_FASE_MS = 30_000;
const INTENTOS_RESTAURAR = 3;
/** PSP0102B · Al encenderse, el sistema cambia de red y corta lo que había abierto: una sola petición en ese instante no dice nada. */
const ESPERA_INTERNET_MS = 30_000;

export interface IoVpn {
    ver(): Promise<EstadoVpnAparato | null>;
    encender(): Promise<unknown>;
    apagar(): Promise<unknown>;
    /** ¿Contesta internet? */
    internet(): Promise<boolean>;
    /** Marca pendiente de apagarla. */
    pendiente(si: boolean): void;
    ahora(): number;
    dormir(ms: number): Promise<void>;
}

/** Por qué no se puede probar tal como está; null si se puede. */
export function impedimentoVpn(e: EstadoVpnAparato | null): string | null {
    if (!e) return "sin-vpn-en-la-app";
    if (!e.disponible) return "vpn-no-disponible";
    if (e.fase === "sin-poner") return "vpn-sin-poner";
    if (e.vieja) return "vpn-parte-vieja";
    if (e.fase === "conectando") return "vpn-ocupada";
    // En Android, encenderla sin permiso abre una pregunta del sistema que solo contesta la persona.
    if (e.plataforma === "android" && e.permiso !== "concedido") return "falta-permiso-vpn";
    return null;
}

async function esperarFase(io: Pick<IoVpn, "ver" | "ahora" | "dormir">, fase: "encendida" | "apagada"): Promise<EstadoVpnAparato | null> {
    const hasta = io.ahora() + ESPERA_FASE_MS;
    let e = await io.ver();
    while (e?.fase !== fase && io.ahora() < hasta) {
        await io.dormir(1_000);
        e = await io.ver();
    }
    return e;
}

async function apagarDelTodo(io: IoVpn): Promise<EstadoVpnAparato | null> {
    let e: EstadoVpnAparato | null = null;
    for (let i = 0; i < INTENTOS_RESTAURAR; i++) {
        await io.apagar().catch(() => undefined);
        e = await esperarFase(io, "apagada").catch(() => null);
        if (e?.fase === "apagada") {
            io.pendiente(false);
            break;
        }
    }
    return e;
}

export async function pruebaVpn(io: IoVpn, duracionMs: number): Promise<MedidaVpn> {
    const t0 = io.ahora();
    const inicial = await io.ver();
    const r: MedidaVpn = { ok: false, motivo: "fallo", ms: 0, antes: inicial?.fase ?? "sin-vpn", despues: inicial?.fase ?? "sin-vpn", msEncender: null, recibidos: null, enviados: null, internet: null, restaurada: null };
    const no = impedimentoVpn(inicial);
    if (no || !inicial) return { ...r, motivo: no ?? "sin-vpn-en-la-app" };
    const estaba = inicial.fase === "encendida";
    try {
        let a: EstadoVpnAparato | null = inicial;
        if (!estaba) {
            io.pendiente(true);
            const t = io.ahora();
            await io.encender();
            a = await esperarFase(io, "encendida");
            if (a?.fase !== "encendida") throw new Error("vpn-no-enciende");
            r.msEncender = Math.round(io.ahora() - t);
        }
        const tInternet = io.ahora();
        r.internet = await io.internet();
        while (!r.internet && io.ahora() - tInternet < ESPERA_INTERNET_MS) {
            await io.dormir(2_000);
            r.internet = await io.internet();
        }
        if (r.internet) r.msInternet = Math.round(io.ahora() - tInternet);
        await io.dormir(duracionMs);
        const b = await io.ver();
        const delta = (x: number | null | undefined, y: number | null | undefined): number | null => (typeof x === "number" && typeof y === "number" && y >= x ? y - x : null);
        r.recibidos = delta(a?.recibidos, b?.recibidos);
        r.enviados = delta(a?.enviados, b?.enviados);
        r.motivo = b?.fase !== "encendida" ? "vpn-se-corto" : !r.internet ? "vpn-sin-internet" : r.recibidos === 0 ? "vpn-sin-trafico" : "ok";
    } catch (e) {
        r.motivo = e instanceof Error && e.message === "vpn-no-enciende" ? e.message : "vpn-fallo-al-encender";
    } finally {
        const fin = estaba ? await io.ver().catch(() => null) : await apagarDelTodo(io);
        r.despues = fin?.fase ?? "sin-dato";
        if (!estaba) r.restaurada = r.despues === "apagada";
        if (r.restaurada === false) r.motivo = "vpn-no-se-apaga"; // lo primero que hay que saber
    }
    return { ...r, ok: r.motivo === "ok", ms: Math.round(io.ahora() - t0) };
}

function ioReal(): Promise<IoVpn> {
    return import("@/lib/network/vpn-aparato").then(({ vpnAparato }) => ({
        ver: () => vpnAparato.ver(),
        encender: () => vpnAparato.orden("encender"),
        apagar: () => vpnAparato.orden("apagar"),
        internet: async () => {
            try {
                // `no-cors`: solo importa que conteste, sea cual sea la respuesta.
                await fetch(`https://starseed-os.vercel.app/version.json?p=${Date.now()}`, { mode: "no-cors", cache: "no-store", signal: AbortSignal.timeout(8_000) });
                return true;
            } catch {
                return false;
            }
        },
        pendiente: (si) => {
            try {
                if (si) window.localStorage.setItem(CLAVE_RESTAURAR, "1");
                else window.localStorage.removeItem(CLAVE_RESTAURAR);
            } catch {
                /* sin disco: se apaga igual al terminar */
            }
        },
        ahora: () => Date.now(),
        dormir: (ms) => new Promise((f) => setTimeout(f, ms)),
    }));
}

let enMarcha = false;

export async function pruebaVpnReal(duracionMs: number): Promise<MedidaVpn> {
    enMarcha = true;
    try {
        return await pruebaVpn(await ioReal(), duracionMs);
    } finally {
        enMarcha = false;
    }
}

/** Al arrancar la app: si una prueba se quedó a medias con la VPN encendida por ella, se apaga. */
export async function restaurarVpnPendiente(io?: IoVpn): Promise<void> {
    if (enMarcha || window.localStorage.getItem(CLAVE_RESTAURAR) !== "1") return;
    await apagarDelTodo(io ?? (await ioReal()));
}
