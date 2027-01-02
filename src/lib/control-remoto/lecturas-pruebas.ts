/**
 * PSP1224A · lo que otra neurona de la cuenta puede LEER de este aparato para una prueba: permisos, VPN y medios de la
 * llamada. No cambia nada ni abre ningún aviso del sistema. Contrato: `architecture/control-remoto-entre-neuronas.md`, PSP1224A.
 */

import type { QueLectura } from "@/lib/banco-llamadas/ordenes-dentro";

export async function leerPermisosAparato(): Promise<Record<string, unknown>> {
    const { esAppNativa } = await import("@/lib/nativa/puente");
    if (!esAppNativa()) throw new Error("sin-app-nativa");
    const [{ depsReales, plataformaDeLaApp }, { leerEstadosSistema }, { catalogoDe, sistemaDeAsistente }] = await Promise.all([
        import("@/lib/nativa/permisos-inicio-real"),
        import("@/lib/nativa/permisos-inicio-ejecutor"),
        import("@/lib/nativa/permisos-inicio"),
    ]);
    const deps = { ...depsReales(), pedirMedio: null, pedirNotificaciones: null }; // solo leer
    const plataforma = await plataformaDeLaApp();
    let sistema = sistemaDeAsistente(plataforma);
    let l = await leerEstadosSistema(sistema, deps);
    if (l.sesion && sistemaDeAsistente(plataforma, l.sesion) !== sistema) {
        sistema = sistemaDeAsistente(plataforma, l.sesion);
        l = await leerEstadosSistema(sistema, deps);
    }
    if (!sistema) throw new Error("sistema-desconocido");
    // Lo que el sistema no deja leer se dice, no se calla.
    const estados = Object.fromEntries(catalogoDe(sistema).map((d) => [d.id, l.estados[d.id] ?? "sin-dato"]));
    return { sistema, visible: document.visibilityState === "visible", estados };
}

export async function leerVpnAparato(): Promise<Record<string, unknown>> {
    const { vpnAparato } = await import("@/lib/network/vpn-aparato");
    const e = await vpnAparato.ver();
    if (!e) throw new Error("sin-vpn-en-la-app");
    // Nada de `nombre` ni `error`: pueden llevar datos del servidor.
    return { plataforma: e.plataforma, disponible: e.disponible, fase: e.fase, permiso: e.permiso ?? null, automatica: e.automatica, vieja: e.vieja, recibidos: e.recibidos, enviados: e.enviados };
}

export async function leerMediosLlamada(): Promise<Record<string, unknown>> {
    const [{ leerLlamadas }, { sumarMedios }] = await Promise.all([import("@/lib/llamadas/store"), import("@/lib/banco-llamadas/medios-llamada")]);
    const a = leerLlamadas().activa;
    return { ...sumarMedios(a ? await a.motor.mediosRecibidos() : null) };
}

/** PSP0102K · para medir el gasto con la app detrás: dos lecturas separadas en el tiempo y se restan. */
export async function leerBateriaAparato(): Promise<Record<string, unknown>> {
    const b = await (navigator as Navigator & { getBattery?: () => Promise<{ level?: number; charging?: boolean }> }).getBattery?.();
    if (typeof b?.level !== "number") throw new Error("sin-dato-de-bateria");
    return { pct: Math.round(b.level * 100), cargando: b.charging === true, visible: document.visibilityState === "visible" };
}

export const LECTURAS: Record<QueLectura, () => Promise<Record<string, unknown>>> = {
    permisos: leerPermisosAparato,
    vpn: leerVpnAparato,
    medios: leerMediosLlamada,
    bateria: leerBateriaAparato,
};
