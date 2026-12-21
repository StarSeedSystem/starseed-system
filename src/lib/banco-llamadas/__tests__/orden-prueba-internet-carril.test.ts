/**
 * Integración LAB1220A + LAB1220D · `prueba-internet` con carril fijo usa la comprobación real de A
 * (`carrilDisponible(via, destino, plan)`): con ESE carril hacia la puerta si es directa, hacia el relevo si va en
 * cadena. El relevo se valida igual que en las demás órdenes (uuid o 8 hex) y la línea fin no repite «relevo=».
 */
import { describe, it, expect } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla, lineaFinMalla, type MundoMalla, type PlanPrueba } from "../ordenes-malla";

const BOX = "9a543488-0000-4000-8000-000000000002";
const BOARD = "e0b9faf2-0000-4000-8000-000000000003";
const T0 = Date.parse("2026-12-21T00:00:00Z");

function orden(extra: Record<string, unknown> = {}) {
    return leerOrdenMalla({ v: 1, tipo: "prueba-internet", id: "i-carril", origen: "mac", puerta: BOX, caduca_ms: T0 + 60_000, ...extra });
}

function mundo(disp: { ok: boolean; motivo?: string } = { ok: true }) {
    const preguntas: Array<[string, string, PlanPrueba]> = [];
    let pedidas = 0;
    const m: MundoMalla = {
        carrilDisponible: async (via, destino, plan) => {
            preguntas.push([via, destino, plan]);
            return disp;
        },
        enviarMensaje: async () => ({ ok: true, acuse: true, via: "auto", ms: 1 }),
        enviarArchivo: async () => ({ ok: true, huellaOrigen: "", huellaDestino: "", via: "auto", kbps: 0 }),
        hacerLlamada: async () => ({ ok: true, medio: "webrtc", audio: true, video: true, reanudacionMs: 0 }),
        mismaCuenta: async () => true,
        pedirInternet: async (puerta, _url, opc) => {
            pedidas++;
            return { ok: true, estadoHttp: 200, bytes: 19288, msPrimerByte: 100, msTotal: 400, via: opc.via ?? "lan-tcp", ruta: { puerta, relevo: opc.relevo ?? null } };
        },
    };
    return { m, preguntas, pedidas: () => pedidas };
}

describe("prueba-internet · carril fijo con la comprobación real de LAB1220A", () => {
    it("directa: se pregunta por ESE carril hacia la puerta, con el plan de la orden y sin relevo de motor", async () => {
        const o = orden({ via: "ble-gatt" })!;
        const w = mundo();
        const r = await ejecutarOrdenMalla(o, w.m);
        expect(w.preguntas).toEqual([["ble-gatt", BOX, { via: "ble-gatt", hasta: T0 + 60_000 }]]);
        expect(r).toMatchObject({ ok: true, via: "ble-gatt" });
    });

    it("en cadena: el primer salto es hacia el relevo, así que se pregunta por el carril hacia el relevo", async () => {
        const o = orden({ via: "wifi-direct", relevo: BOARD })!;
        const w = mundo();
        await ejecutarOrdenMalla(o, w.m);
        expect(w.preguntas.map(([v, d]) => [v, d])).toEqual([["wifi-direct", BOARD]]);
    });

    it("carril no vivo: falla con el motivo real y no pide nada por la puerta", async () => {
        const o = orden({ via: "lan-tcp" })!;
        const w = mundo({ ok: false, motivo: "carril-sin-enlace" });
        const r = await ejecutarOrdenMalla(o, w.m);
        expect(r).toMatchObject({ ok: false, motivo: "carril-sin-enlace", via: "lan-tcp", puerta: BOX });
        expect(w.pedidas()).toBe(0);
    });

    it("auto: no se pregunta por carril", async () => {
        const w = mundo();
        await ejecutarOrdenMalla(orden()!, w.m);
        expect(w.preguntas).toEqual([]);
    });
});

describe("prueba-internet · relevo validado igual que en las demás órdenes", () => {
    it("acepta uuid o 8 hex (minúsculas) y rechaza otra forma o el prefijo de la propia puerta", () => {
        expect(orden({ relevo: BOARD.toUpperCase() })).toMatchObject({ relevo: BOARD });
        expect(orden({ relevo: "E0B9FAF2" })).toMatchObject({ relevo: "e0b9faf2" });
        expect(orden({ relevo: "e0b9faf" })).toBeNull();
        expect(orden({ relevo: "b".repeat(64) })).toBeNull();
        expect(orden({ relevo: "9a543488" })).toBeNull(); // es la puerta
    });

    it("la línea fin de una cadena lleva un solo «relevo=»", async () => {
        const o = orden({ relevo: BOARD })!;
        const r = await ejecutarOrdenMalla(o, mundo().m);
        const linea = lineaFinMalla(o, r);
        expect(linea.match(/ relevo=/g)).toHaveLength(1);
        expect(linea).toContain("puerta=9a543488 relevo=e0b9faf2");
    });
});
