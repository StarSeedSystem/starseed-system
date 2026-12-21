// @vitest-environment jsdom
/**
 * CTL1220A · la orden real F4-MB-MX-cuenta de punta a punta en el ejecutor (`ejecutarEnApp("prueba-control")`).
 *
 * Caso real de la ronda del 20-12 (0.6.1-prueba.88): Mac → Maggabox por «cuenta», destino el UUID de la neurona, la
 * Maggabox en la MISMA red local (enlace nativo y canal de la cuenta abiertos, ningún relevo por otra neurona) y el
 * permiso de control concedido (el interruptor nativo encendido). Antes:
 *   1. el permiso se leía SOLO de la copia web (localStorage); si esa copia se había perdido, `espera-permiso`;
 *   2. «cuenta» se forzaba como «por nodos» y, sin relevo, la orden acababa en `medio-no-disponible`.
 * Solo se simula lo de fuera de la app (transporte, nativo, pantalla); el medio, el ejecutor y el permiso son reales.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const MAC = "62d50afc-1111-4222-8333-444455556666";
const MAGGABOX = "9a543488-1c2d-4e5f-8a9b-0c1d2e3f4a5b";
const SYNC_MX = "5b0e7c1a-aaaa-4bbb-8ccc-000000000001";

const e = vi.hoisted(() => ({
    lineas: [] as string[],
    envios: [] as Array<{ neuronDeviceId?: string; enlaceId?: string }>,
    interruptor: true as boolean | null,
}));

vi.mock("@/lib/nativa/puente", () => ({
    esAppNativa: () => true,
    puenteNativo: () => ({
        llamar: async (cmd: string) => (cmd === "control_neuronas_estado" && e.interruptor !== null ? { ok: true, valor: { interruptor: e.interruptor } } : { ok: false, motivo: "no" }),
    }),
}));
vi.mock("@/lib/llamadas/store", () => ({ leerLlamadas: () => ({ activa: null, timbres: [] }) }));
vi.mock("@/lib/malla/lanas-propias", () => ({ lanasDeVecina: () => null, lanasPropiasYa: () => [], comoNeuronaLanas: (id: string) => ({ id, plataforma: "macos", lanas: [] }) }));
vi.mock("@/lib/neurons/neurons", () => ({ listNeurons: async () => [], thisDeviceId: () => MAC }));
// Lo que hay de verdad entre la Mac y la Maggabox: red local nativa, el canal de la cuenta (ruta: misma red) y el relé.
vi.mock("@/lib/malla/transporte-universal", () => ({
    enlacesDisponibles: async () => [
        { id: "nativo:10.0.0.9", tipo: "nativo", etiqueta: "Maggabox", alcanza: { neuronDeviceId: MAGGABOX }, abierto: true, sinInternet: true, rttMs: 4, admite: { mensaje: true, archivo: true, flujo: false } },
        { id: `cuenta:${SYNC_MX}`, tipo: "cuenta", etiqueta: "Maggabox", alcanza: { syncDeviceId: SYNC_MX, neuronDeviceId: MAGGABOX, uid: "cuenta-maggasukha" }, abierto: true, sinInternet: true, ruta: "misma-red-local", rttMs: 9, admite: { mensaje: true, archivo: true, flujo: false } },
        { id: "rele", tipo: "rele", etiqueta: "Relé cifrado del servidor", alcanza: { difusion: true }, abierto: true, sinInternet: false, admite: { mensaje: true, archivo: false, flujo: false } },
    ],
    enviarMensaje: async (d: { neuronDeviceId?: string; enlaceId?: string }) => {
        e.envios.push(d);
        return { ok: true, confirmado: true, enlace: d.enlaceId ? { id: d.enlaceId, tipo: d.enlaceId.split(":")[0], etiqueta: "x" } : { id: "nativo:10.0.0.9", tipo: "nativo", etiqueta: "x" }, intentos: [], descartados: [] };
    },
}));
vi.mock("@/lib/malla/enlace-wifi-orquestacion", () => ({ enlaceWifiDe: () => null, esEnlaceWifiDirecto: () => false }));
vi.mock("@/lib/llamadas/ice", () => ({ contieneTurn: () => false, obtenerIceServidores: async () => ({ iceServers: [] }) }));
vi.mock("@/lib/malla/relevo/real", () => ({ estadoRelevo: () => ({ destinos: [] }) })); // nadie hace de relevo
vi.mock("@/lib/network/lan-sync", () => ({ getSharedMesh: () => ({ getPeers: () => [] }) }));

/** La pantalla y la sesión mandan sus órdenes por el MISMO camino que `mandarOrden` (el medio de la prueba). */
async function mandarPorMedio(para: string): Promise<{ ok: boolean; motivo?: string }> {
    const [t, m] = await Promise.all([import("@/lib/malla/transporte-universal"), import("../medio-estado")]);
    return m.enviarOrdenPorMedio(t as never, para, "control-neuronas", { sellado: true });
}
vi.mock("../pantalla-destino", () => ({
    crearPantallaDestino: (neurona: string) => {
        let snap: { estado: string; motivo?: string; cuadrosRecibidos: number } = { estado: "conectando", cuadrosRecibidos: 0 };
        return {
            iniciar: async () => {
                const r = await mandarPorMedio(neurona); // abrir-sesion
                snap = r.ok ? { estado: "en-vivo", cuadrosRecibidos: 120 } : { estado: "cerrada", motivo: r.motivo, cuadrosRecibidos: 0 };
            },
            instantanea: () => snap,
            cerrar: async () => undefined,
        };
    },
}));
vi.mock("../canal", async (orig) => {
    const real = await orig<typeof import("../canal")>();
    class SesionHacia {
        constructor(readonly para: string) {}
        async orden() {
            const r = await mandarPorMedio(this.para);
            return { tipo: "respuesta", nonce: "n", ok: r.ok, ...(r.ok ? {} : { motivo: r.motivo }) };
        }
    }
    return { ...real, SesionHacia };
});

import { ejecutarEnApp } from "../ejecutores";
import { CLAVE_PERMISO } from "../canal";
import { CLAVE_MEDIO } from "../medio";
import { __olvidarMedio } from "../medio-estado";
import { fijarSumideroDiagnostico } from "@/lib/llamadas/voz-datos/diagnostico";

const ORDEN_F4_CUENTA = { destino: MAGGABOX, duracionMs: 15_000, fuente: "auto", via: "cuenta" };

function permisoWeb(encendido: boolean) {
    window.localStorage.setItem(CLAVE_PERMISO, JSON.stringify({ encendido, nivel: "controlar", controladores: [], pendientes: [] }));
}

async function esperarFin(): Promise<string> {
        const t0 = performance.now();
    while (performance.now() - t0 < 15_000) {
        const fin = e.lineas.find((l) => l.startsWith("prueba-fin ") && l.includes("via-pedida="));
        if (fin) return fin;
        // Solo el reloj de pared es simulado: cada vuelta corre un segundo «de la prueba».
        vi.setSystemTime(Date.now() + 1000);
        await new Promise((r) => setTimeout(r, 300));
    }
    throw new Error(`sin línea prueba-fin; líneas: ${e.lineas.join(" | ")}`);
}

beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    window.localStorage.clear();
    __olvidarMedio();
    e.lineas.length = 0;
    e.envios.length = 0;
    e.interruptor = true;
    // El registro real de la app (lo que acaba en enlaces.log): se oye por su sumidero.
    fijarSumideroDiagnostico((l) => void e.lineas.push(l.detalle));
});
afterEach(() => {
    fijarSumideroDiagnostico(null);
    vi.useRealTimers();
});

describe("CTL1220A · F4-MB-MX-cuenta en el ejecutor real", () => {
    it("con el permiso concedido en el interruptor nativo y la copia web perdida, NO dice espera-permiso", async () => {
        permisoWeb(false);
        const r = await ejecutarEnApp("prueba-control", ORDEN_F4_CUENTA, { cuentaPropia: "cuenta-maggasukha" });
        expect(r).toMatchObject({ estado: "aceptada" });
        await esperarFin();
    });

    it("de verdad apagado (también en el nativo) sigue siendo espera-permiso y no se enciende nada", async () => {
        permisoWeb(false);
        e.interruptor = false;
        await expect(ejecutarEnApp("prueba-control", ORDEN_F4_CUENTA, { cuentaPropia: "cuenta-maggasukha" })).rejects.toThrow("espera-permiso");
        expect(JSON.parse(window.localStorage.getItem(CLAVE_PERMISO) ?? "{}").encendido).toBe(false);
    });

    it("la orden por «cuenta» hacia la Maggabox en la misma red sale por el canal de la cuenta y acaba ok", async () => {
        permisoWeb(true);
        await ejecutarEnApp("prueba-control", ORDEN_F4_CUENTA, { cuentaPropia: "cuenta-maggasukha" });
        const fin = await esperarFin();
        expect(fin).not.toContain("medio-no-disponible");
        expect(fin).toContain("resultado=ok");
        expect(fin).toContain("via-pedida=cuenta");
        expect(fin).toContain("via-ordenes=cuenta");
        expect(e.envios.length).toBeGreaterThan(0);
        expect(e.envios.every((d) => d.enlaceId === `cuenta:${SYNC_MX}`)).toBe(true);
        // El forzado vivió solo en la orden: las preferencias guardadas de la persona no cambian.
        expect(window.localStorage.getItem(CLAVE_MEDIO)).toBeNull();
    });
});
