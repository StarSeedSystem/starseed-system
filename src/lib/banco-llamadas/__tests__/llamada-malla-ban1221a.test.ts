/**
 * BAN1221A · la llamada de prueba de la malla espera a que conteste la OTRA punta; no pide «contestar» en la Mac.
 */
import { describe, expect, it } from "vitest";
import { ESPERA_CONTESTA_MS, llamadaDeBanco, TOPE_MARCAR_MS, type EstadoLlamadaBanco, type IoLlamadaBanco } from "../llamada-malla";

function io(guion: (t: number) => EstadoLlamadaBanco, opc: { marcarFalla?: boolean; marcarCuelga?: boolean; marcarNo?: string; marcarTarde?: Promise<void> } = {}) {
    let t = 0;
    const ordenes: string[] = [];
    const x: IoLlamadaBanco & { ordenes: string[] } = {
        ordenes,
        local: async (nombre) => {
            ordenes.push(nombre);
            if (nombre === "llamar" && opc.marcarFalla) throw new Error("otra-llamada");
            if (nombre === "llamar" && opc.marcarCuelga) return new Promise(() => undefined);
            if (nombre === "llamar" && opc.marcarTarde) return opc.marcarTarde.then(() => ({ ok: true }));
            if (nombre === "llamar" && opc.marcarNo) return { ok: false, motivo: opc.marcarNo };
            if (nombre === "contestar") throw new Error("sin-timbre");
            return {};
        },
        estado: async () => guion(t),
        ahora: () => t,
        dormir: async (ms) => {
            t += ms;
        },
        conTope: async (p, ms, porDefecto) => {
            const r = await Promise.race([p, new Promise<typeof porDefecto>((res) => setTimeout(() => res(porDefecto), 0))]);
            if (r === porDefecto) t += ms;
            return r;
        },
    };
    return x;
}

describe("BAN1221A · llamada de prueba de la malla", () => {
    it("contestada por la otra punta: ok, dura lo pedido y nunca pide «contestar» en la Mac", async () => {
        const x = io((t) => ({ activa: true, contestada: t >= 6000, camara: true }));
        const r = await llamadaDeBanco(x, "e0b9faf2", 120_000);
        expect(r.ok).toBe(true);
        expect(r.video).toBeNull(); // PSP1224A: sin medir no se da por buena
        expect(r.contestoTrasS).toBe(6);
        expect(r.durContestadaS).toBeGreaterThanOrEqual(113);
        expect(x.ordenes).not.toContain("contestar");
        expect(x.ordenes[0]).toBe("llamar");
        expect(x.ordenes.at(-1)).toBe("colgar");
    });

    it("PSP1224A · pide a la otra neurona que conteste y mide los dos lados antes de cerrar el micro", async () => {
        let pedida = false;
        const x = io((t) => ({ activa: true, contestada: pedida && t >= 2000 }));
        x.pedirContestar = async () => {
            pedida = true;
            return { ok: true };
        };
        const con = (voz: number, video: number) => ({ enLlamada: true, pares: 1, voz, video });
        x.leerMedios = async () => {
            expect(x.ordenes).not.toContain("micro");
            return [con(x.ahora(), x.ahora()), con(x.ahora(), 0)];
        };
        const r = await llamadaDeBanco(x, "e0b9faf2", 60_000);
        expect(r).toMatchObject({ ok: true, audio: true, video: false, recepcion: { aqui: { audio: true, video: true }, alli: { audio: true, video: false } } });
        expect(x.ordenes).toContain("micro");
    });

    it("PSP1224A · si la orden de contestar no vale, el motivo lo dice", async () => {
        const x = io(() => ({ activa: true, contestada: false }));
        x.pedirContestar = async () => ({ ok: false, motivo: "no-autorizado" });
        expect((await llamadaDeBanco(x, "2f497ab2", 60_000)).motivo).toBe("sin-contestar:no-autorizado");
    });

    it("nadie contesta: cuelga tras la espera y dice «sin-contestar»", async () => {
        const x = io(() => ({ activa: true, contestada: false }));
        const r = await llamadaDeBanco(x, "2f497ab2", 60_000);
        expect(r).toMatchObject({ ok: false, motivo: "sin-contestar" });
        expect(x.ahora()).toBeGreaterThanOrEqual(ESPERA_CONTESTA_MS);
        expect(x.ordenes).toContain("colgar");
    });

    it("la llamada se acaba antes de contestar: «colgada-sin-contestar»", async () => {
        const x = io((t) => ({ activa: t < 3000, contestada: false }));
        const r = await llamadaDeBanco(x, "2f497ab2", 60_000);
        expect(r).toMatchObject({ ok: false, motivo: "colgada-sin-contestar" });
    });

    it("se corta a media llamada: «se-corto» con lo que duró", async () => {
        const x = io((t) => ({ activa: t < 40_000, contestada: t >= 5000, camara: true }));
        const r = await llamadaDeBanco(x, "e0b9faf2", 120_000);
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("se-corto");
        expect(r.durContestadaS).toBe(35);
    });

    it("no se pudo marcar: «sin-marcar»", async () => {
        const x = io(() => ({ activa: false, contestada: false }), { marcarCuelga: true });
        const r = await llamadaDeBanco(x, "e0b9faf2", 60_000);
        expect(r).toMatchObject({ ok: false, motivo: "sin-marcar:tope" });
    });

    it("marcar lanza un error: lo dice y cuelga", async () => {
        const x = io(() => ({ activa: false, contestada: false }), { marcarFalla: true });
        const r = await llamadaDeBanco(x, "e0b9faf2", 60_000);
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("sin-marcar:otra-llamada");
        expect(x.ordenes).toContain("colgar");
    });

    it("BAN1222C · el tope de marcar cabe la espera del enlace (8 s) más la ventana del timbre (30 s)", async () => {
        const { VENTANA_TIMBRE_MS } = await import("@/lib/malla/cola-timbre");
        expect(TOPE_MARCAR_MS).toBeGreaterThan(VENTANA_TIMBRE_MS + 8_000);
    });

    it("BAN1222C · marcar responde { ok:false } sin lanzar: es «sin-marcar» con su motivo, no una espera de 30 s", async () => {
        const x = io(() => ({ activa: false, contestada: false }), { marcarNo: "No se pudo empezar la llamada." });
        const r = await llamadaDeBanco(x, "2f497ab2", 60_000);
        expect(r).toMatchObject({ ok: false, motivo: "sin-marcar:no-marca-no-se-pudo-empezar-la-llamada" });
    });

    it("BAN1222D · marcar que termina tras el tope: se cuelga en cuanto marca (sin llamadas zombi)", async () => {
        let soltar: () => void = () => undefined;
        const tarde = new Promise<void>((r) => (soltar = r));
        const x = io(() => ({ activa: false, contestada: false }), { marcarTarde: tarde });
        const r = await llamadaDeBanco(x, "2f497ab2", 60_000);
        expect(r.motivo).toBe("sin-marcar:tope");
        const antes = x.ordenes.filter((o) => o === "colgar").length;
        soltar();
        await new Promise((r) => setTimeout(r, 0));
        await new Promise((r) => setTimeout(r, 0));
        expect(x.ordenes.filter((o) => o === "colgar").length).toBe(antes + 1);
    });
});
