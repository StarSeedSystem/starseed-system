/**
 * PSP1224A · `prueba-descarga`: baja un archivo grande del OS por las puertas de otras neuronas, quita una cuando va por
 * el 40 % y comprueba que llega entero e igual. La quita es una pérdida SIMULADA: se cierran sus túneles de esta
 * descarga; la neurona sigue encendida. El flujo es puro; `descargaReal` pone la red.
 */

import { ARCHIVO_GRANDE_PRUEBA, type SesionDescarga } from "@/lib/malla/puerta/prueba-internet";
import type { MedidaDescarga } from "./ordenes-dentro";

const PARTE_QUITAR = 0.4;
/** PSP0102H · hasta aquí se espera a poder quitar una que no sea la que más trae; después, la que haya. */
const PARTE_QUITAR_CUALQUIERA = 0.8;

export interface IoDescarga {
    sesion: SesionDescarga;
    pedir(): Promise<Response>;
    quitar(puerta: string): void;
    huella(b: Uint8Array): Promise<string>;
    ahora(): number;
}

export async function descargarQuitandoUna(io: IoDescarga, archivo: { bytes: number; sha256: string } = ARCHIVO_GRANDE_PRUEBA): Promise<MedidaDescarga> {
    const t0 = io.ahora();
    const s = io.sesion;
    const r: MedidaDescarga = { ok: false, motivo: "fallo", ms: 0, bytes: 0, huellaIgual: null, puertas: [], quitada: null };
    const fin = (motivo: string): MedidaDescarga => {
        const puertas = [...s.usadas].map(([id, bytes]) => ({ id: id.slice(0, 8), bytes })).sort((a, b) => b.bytes - a.bytes);
        return { ...r, ok: motivo === "ok", motivo, ms: Math.round(io.ahora() - t0), puertas };
    };
    try {
        const resp = await io.pedir();
        if (resp.status !== 200 || !resp.body) return fin(`http-${resp.status}`);
        const todo = new Uint8Array(archivo.bytes);
        const lector = resp.body.getReader();
        for (;;) {
            const { done, value } = await lector.read();
            if (done) break;
            if (r.bytes + value.length > archivo.bytes) {
                await lector.cancel().catch(() => undefined);
                return fin("tamano-distinto");
            }
            todo.set(value, r.bytes);
            r.bytes += value.length;
            // Se quita una que está bajando ahora, y solo si hay otra que ya haya traído algo. PSP0102H: la que menos lleva.
            // Si se va la rápida y queda un Bluetooth de 26 kb/s, no acaba en el plazo y no se sabe si la retomó bien.
            if (!r.quitada && r.bytes >= archivo.bytes * PARTE_QUITAR && s.usadas.size > 1) {
                const trajo = (p: string): number => s.usadas.get(p) ?? 0;
                const menos = [...s.abiertos].map((t) => t.puerta).filter((p) => s.usadas.has(p)).sort((a, b) => trajo(a) - trajo(b))[0];
                const esLaQueMasTrae = !!menos && [...s.usadas.values()].every((b) => b <= trajo(menos));
                const abierta = esLaQueMasTrae && r.bytes < archivo.bytes * PARTE_QUITAR_CUALQUIERA ? undefined : menos;
                if (abierta) {
                    r.quitada = { id: abierta.slice(0, 8), en: r.bytes };
                    io.quitar(abierta);
                }
            }
        }
        if (r.bytes !== archivo.bytes) return fin("tamano-distinto");
        r.huellaIgual = (await io.huella(todo)) === archivo.sha256;
        if (!r.huellaIgual) return fin("huella-distinta");
        // Llegó bien, pero la prueba es con varias neuronas: con una sola no se comprobó.
        if (s.usadas.size < 2) return fin("una-sola-puerta");
        return fin(r.quitada ? "ok" : "sin-quitar-ninguna");
    } catch (e) {
        return fin(s.error ?? (e instanceof Error && e.name === "AbortError" ? "tiempo-agotado" : "descarga-cortada"));
    }
}

export async function descargaReal(topeMs: number): Promise<MedidaDescarga> {
    const [pi, puerta, puente, trozos] = await Promise.all([
        import("@/lib/malla/puerta/prueba-internet"),
        import("@/lib/malla/puerta/servicio"),
        import("@/lib/malla/puerta/puente-local"),
        import("@/lib/malla/internet-gratuito/descarga-trozos"),
    ]);
    const nada = (motivo: string): MedidaDescarga => ({ ok: false, motivo, ms: 0, bytes: 0, huellaIgual: null, puertas: [], quitada: null });
    const e = puerta.estadoPuerta();
    if (!e.activo || !e.nativo) return nada("puerta-sin-tunel");
    if (puerta.caminosDescarga(pi.HOST_PRUEBA, 443) < 2) {
        return { ...nada("una-sola-puerta"), vistas: e.puertas.slice(0, 6).map((p) => ({ id: p.id.slice(0, 8), enlace: p.enlace, saltos: p.saltos, limitada: p.medida })) };
    }
    const s = pi.abrirSesionDescarga(Date.now() + topeMs);
    const ctl = new AbortController();
    const corte = setTimeout(() => ctl.abort(), topeMs);
    try {
        const local = puente.respaldoFetchLocal(puente.postLocalPorDefecto(), { activo: () => true, hayPuertas: () => true, sinSalida: () => true }, s.token);
        const pedir = trozos.pedirATrozos(local.pedir, {
            caminos: (h, p) => Math.max(1, puerta.caminosDescarga(h, p) - s.excluir.size),
            permiso: () => "si", // la persona ya autorizó la prueba
        });
        return await descargarQuitandoUna({
            sesion: s,
            pedir: () => pedir(`https://${pi.HOST_PRUEBA}${pi.ARCHIVO_GRANDE_PRUEBA.ruta}`, { method: "GET", headers: { "cache-control": "no-cache" }, signal: ctl.signal }),
            quitar: (p) => pi.quitarDeDescarga(s, p),
            huella: async (b) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", b as unknown as BufferSource)), (x) => x.toString(16).padStart(2, "0")).join(""),
            ahora: () => performance.now(),
        });
    } finally {
        clearTimeout(corte);
        pi.cerrarSesionDescarga(s);
    }
}
