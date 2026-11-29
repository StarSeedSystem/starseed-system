/**
 * DIR1129A · «iniciandose» tiene que LLEGAR a quien controla. Lo nativo (Mac/Linux) contesta `pantalla-iniciar` sin
 * esperar al primer cuadro cuando la captura tarda; si el aparato controlado no reenvía ese estado, quien controla
 * no sabe que debe esperar (CTL1128L dejó la espera puesta en un lado y el aviso sin salir del otro).
 */
import { describe, expect, it } from "vitest";
import { OrigenPantalla, type DepsOrigen, type Pintor, type SesionViva } from "../pantalla-origen";
import type { RespuestaOrden } from "../orden";

const SESION: SesionViva = { token: "a".repeat(32), de: "h".repeat(64), nivel: "ver" };
const ctx = () => ({ sobre: { v: 1, carga: "c", firma: "f" }, sesion: { token: SESION.token, nivel: "ver" } });

function origenCon(respuesta: unknown) {
    const pintor: Pintor = { async pintar() { return true; }, pista() { return {}; }, flujo() { return {}; }, liberar() { /* nada */ } };
    return new OrigenPantalla({
        invocar: async (cmd) => {
            if (cmd === "control_pantalla_iniciar") return respuesta;
            if (cmd === "control_pantalla_cuadro") return new Uint8Array(0);
            return null;
        },
        iceServers: async () => [],
        crearPeer: () => { throw new Error("sin peer"); },
        crearPintor: () => pintor,
        sesionViva: () => SESION,
        recibirSobre: async () => ({ tipo: "respuesta", nonce: "", ok: true, motivo: "ok" }) as RespuestaOrden,
        esperar: async (ms) => new Promise<void>((r) => setTimeout(r, Math.min(ms, 3))),
        ahora: () => 1,
        anotar: () => undefined,
        sistemaOperativo: () => "linux",
    } satisfies DepsOrigen);
}

describe("DIR1129A · el estado «iniciandose» viaja a quien controla", () => {
    it("si lo nativo aún no tiene el primer cuadro, la respuesta de la orden lo dice", async () => {
        const origen = origenCon({ ok: true, fuente: "proyeccion", ancho: 0, alto: 0, giro: 0, estado: "iniciandose" });
        expect(await origen.ejecutar("pantalla-iniciar", {}, ctx())).toMatchObject({ ok: true, fuente: "proyeccion", ancho: 0, alto: 0, estado: "iniciandose" });
        await origen.parar("fin");
    });

    it("con el primer cuadro ya servido («lista») no se añade nada: la respuesta de siempre", async () => {
        const origen = origenCon({ ok: true, fuente: "proyeccion", ancho: 1280, alto: 720, giro: 0, estado: "lista" });
        const r = (await origen.ejecutar("pantalla-iniciar", {}, ctx())) as Record<string, unknown>;
        expect(r).toMatchObject({ ok: true, ancho: 1280, alto: 720 });
        expect("estado" in r).toBe(false);
        await origen.parar("fin");
    });

    it("un estado raro de lo nativo no se reenvía (solo viaja la palabra conocida)", async () => {
        const origen = origenCon({ ok: true, fuente: "proyeccion", ancho: 800, alto: 600, giro: 0, estado: "<b>x</b>" });
        const r = (await origen.ejecutar("pantalla-iniciar", {}, ctx())) as Record<string, unknown>;
        expect("estado" in r).toBe(false);
        await origen.parar("fin");
    });
});
