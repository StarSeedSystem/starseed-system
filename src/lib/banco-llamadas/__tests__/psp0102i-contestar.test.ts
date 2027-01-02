/** PSP0102I · la orden de contestar espera a que se abra el enlace, y la orden de control pide abrir el de la cuenta. */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { contestarConReintento, ESPERA_ORDEN_CONTESTAR_MS } from "../llamada-grupo-banco";
import { __olvidarMedio, enviarOrdenPorMedio } from "@/lib/control-remoto/medio-estado";

const TAB = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7";

function io(motivos: string[]) {
    let t = 0;
    let n = 0;
    return {
        veces: () => n,
        ahora: () => t,
        dormir: async (ms: number) => void (t += ms),
        pedirContestar: async () => {
            const m = motivos[Math.min(n++, motivos.length - 1)];
            return m === "ok" ? { ok: true } : { ok: false, motivo: m };
        },
    };
}

describe("PSP0102I · contestar por orden", () => {
    it("reintenta mientras el enlace se abre", async () => {
        const w = io(["sin-enlace", "orden-sin-respuesta", "sin-timbre", "ok"]);
        expect(await contestarConReintento(w, TAB, 0)).toEqual({ ok: true });
        expect(w.veces()).toBe(4);
    });
    it("un rechazo de verdad no se repite", async () => {
        const w = io(["nivel-insuficiente", "ok"]);
        expect((await contestarConReintento(w, TAB, 0)).motivo).toBe("nivel-insuficiente");
        expect(w.veces()).toBe(1);
    });
    it("si el enlace no llega, acaba con su motivo", async () => {
        const w = io(["sin-enlace"]);
        expect((await contestarConReintento(w, TAB, 0)).motivo).toBe("sin-enlace");
        expect(w.ahora()).toBeGreaterThanOrEqual(ESPERA_ORDEN_CONTESTAR_MS);
    });
});

describe("PSP0102I · orden de control sin ningún enlace", () => {
    beforeEach(() => __olvidarMedio());
    it("abre el canal de la cuenta y la manda una vez más", async () => {
        const enviarMensaje = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValue({ ok: true });
        const prepararEnlaceCuenta = vi.fn(async () => ({ estado: "abierto" }));
        expect((await enviarOrdenPorMedio({ enviarMensaje, prepararEnlaceCuenta } as never, TAB, "c", {})).ok).toBe(true);
        expect(enviarMensaje).toHaveBeenCalledTimes(2);
    });
    it("si no se abre, dice «sin-enlace» sin repetir el envío", async () => {
        const enviarMensaje = vi.fn(async () => ({ ok: false }));
        const r = await enviarOrdenPorMedio({ enviarMensaje, prepararEnlaceCuenta: async () => ({ estado: "sin-respuesta" }) } as never, TAB, "c", {});
        expect(r).toEqual({ ok: false, motivo: "sin-enlace" });
        expect(enviarMensaje).toHaveBeenCalledTimes(1);
    });
    it("con enlace no abre nada", async () => {
        const prepararEnlaceCuenta = vi.fn();
        await enviarOrdenPorMedio({ enviarMensaje: async () => ({ ok: true }), prepararEnlaceCuenta } as never, TAB, "c", {});
        expect(prepararEnlaceCuenta).not.toHaveBeenCalled();
    });
});
