/** VEL1222A: un motor muerto no retrasa la conexión y los viajes de red van a la vez. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { comprobarConexion } from "../conexion";
import { sondearMultiples, type MotorCandidato, type SondaMotor } from "../remoto";

const motor = (maquina: string, latido: string | null): MotorCandidato => ({ maquina, url: `https://${maquina}.trycloudflare.com`, tipo: "mac", ultimo_latido: latido });
const NUEVO = "2026-12-22T12:00:00Z";
const VIEJO = "2026-12-22T11:00:00Z";
const tras = <T,>(ms: number, v: T) => new Promise<T>((r) => setTimeout(() => r(v), ms));

describe("sondearMultiples sin esperar a los muertos", () => {
    beforeEach(() => { vi.useFakeTimers({ now: Date.parse(NUEVO) }); });
    afterEach(() => { vi.useRealTimers(); });

    const medir = async (tiempos: Record<string, [number, boolean]>, motores: MotorCandidato[]) => {
        const t0 = Date.now();
        const p = sondearMultiples(motores, "t", (base) => {
            const [ms, ok] = tiempos[new URL(base).hostname.split(".")[0]];
            return tras<SondaMotor>(ms, ok ? { ok: true } : { ok: false, tipo: "sin-respuesta" });
        }).then((r) => ({ r, ms: Date.now() - t0 }));
        await vi.advanceTimersByTimeAsync(20_000);
        return p;
    };

    it("contesta el de latido más reciente: se elige ya", async () => {
        const { r, ms } = await medir({ mac: [300, true], muerto: [8_000, false] }, [motor("muerto", VIEJO), motor("mac", NUEVO)]);
        expect(r.elegido?.maquina).toBe("mac");
        expect(ms).toBe(300);
    });

    it("el más reciente llega dentro de la gracia: gana él", async () => {
        const { r, ms } = await medir({ mac: [900, true], a1: [100, true] }, [motor("a1", VIEJO), motor("mac", NUEVO)]);
        expect(r.elegido?.maquina).toBe("mac");
        expect(ms).toBe(900);
    });

    it("el más reciente no contesta: a los 1,2 s sigue con el otro", async () => {
        const { r, ms } = await medir({ mac: [8_000, false], a1: [100, true] }, [motor("a1", VIEJO), motor("mac", NUEVO)]);
        expect(r.elegido?.maquina).toBe("a1");
        expect(ms).toBe(1_300);
    });

    it("nadie contesta: el tope corta de verdad y la lista de probados sale entera", async () => {
        const { r, ms } = await medir({ mac: [15_000, true], a1: [50, false] }, [motor("a1", VIEJO), motor("mac", NUEVO)]);
        expect(r.elegido).toBeNull();
        expect(r.probados).toHaveLength(2);
        expect(ms).toBe(8_000);
    });

    it("acceso, sonda de la página y lista de motores van a la vez", async () => {
        const t0 = Date.now();
        const p = comprobarConexion({
            hostname: "starseed-os.vercel.app",
            origenPagina: "https://starseed-os.vercel.app",
            hostsExtra: [],
            token: async () => "t",
            acceso: () => tras(500, { miembro: true }),
            leerMotor: async () => ({ ok: true, fila: null }),
            leerMotores: () => tras(500, { ok: true as const, candidatos: [motor("mac", NUEVO)] }),
            sondear: (b) => tras<SondaMotor>(500, b.includes("mac") ? { ok: true } : { ok: false, tipo: "no-es-motor", estado: 404 }),
            ahora: () => Date.now(),
        }).then((r) => ({ r, ms: Date.now() - t0 }));
        await vi.advanceTimersByTimeAsync(10_000);
        const { r, ms } = await p;
        expect(r.fase).toBe("conectado");
        expect(ms).toBe(1_000);
    });
});
