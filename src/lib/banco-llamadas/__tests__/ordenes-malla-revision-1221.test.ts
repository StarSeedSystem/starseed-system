/**
 * LAB1221 · revisión adversarial (3, 4, 6 y 7) de las órdenes de la malla:
 *  3 · `prueba-internet` rechaza campos desconocidos y `vetar` (no está hecho: no se finge);
 *  4 · el carril de internet se compara a la granularidad MEDIDA (familia; sin medir no es verde);
 *  6 · un relevo de 8 hex también se comprueba que sea de mi cuenta;
 *  7 · por el motor de relevo sin relevo real, la vía se etiqueta «directo», nunca «rele».
 */
import { describe, it, expect } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla, type MundoMalla } from "../ordenes-malla";
import { carrilDeRelevoForzado } from "@/lib/mensajeria/medios/plan-prueba";
import { viaMedidaDeCarril } from "@/lib/malla/puerta/prueba-internet";

const BOX = "9a543488-0000-4000-8000-000000000002";
const PHONE = "2f497ab2-0000-4000-8000-000000000004";
const T0 = Date.parse("2026-12-21T00:00:00Z");

const internet = (extra: Record<string, unknown> = {}) => ({ v: 1, tipo: "prueba-internet", id: "i-1", origen: "mac", puerta: BOX, caduca_ms: T0 + 60_000, ...extra });

function mundo(o: { via?: string; propias?: string[] } = {}) {
    const preguntas: string[] = [];
    const m: MundoMalla = {
        ahora: () => T0,
        esDeMiCuenta: async (n) => (preguntas.push(n), (o.propias ?? [PHONE, BOX]).includes(n)),
        carrilDisponible: async () => true,
        enviarMensaje: async () => ({ ok: true, acuse: true, via: "lan-tcp", ms: 5 }),
        enviarArchivo: async () => ({ ok: false, huellaOrigen: "", huellaDestino: "", via: "lan-tcp", kbps: 0 }),
        hacerLlamada: async () => ({ ok: false, medio: "webrtc", audio: false, video: false, reanudacionMs: 0 }),
        mismaCuenta: async () => true,
        pedirInternet: async (puerta, _url, opc) => ({ ok: true, estadoHttp: 200, bytes: 19288, msPrimerByte: 5, msTotal: 50, via: o.via ?? "lan-tcp", ruta: { puerta, relevo: opc.relevo ?? null } }),
    };
    return { m, preguntas };
}

describe("3 · prueba-internet estricta", () => {
    it("un campo desconocido rechaza la orden entera", () => {
        expect(leerOrdenMalla(internet())).not.toBeNull();
        expect(leerOrdenMalla(internet({ nota: "x" }))).toBeNull();
        expect(leerOrdenMalla(internet({ plan: { via: "rele" } }))).toBeNull();
    });
    it("`vetar` no está hecho para internet: se rechaza en vez de ignorarse", () => {
        expect(leerOrdenMalla(internet({ vetar: ["directo"] }))).toBeNull();
        expect(leerOrdenMalla(internet({ vetar: ["directo"], relevo: "e0b9faf2" }))).toBeNull();
    });
});

describe("4 · carril de internet medido de verdad", () => {
    it("la vía medida sale del carril real del túnel, sin modo inventado", () => {
        expect(viaMedidaDeCarril("redLocal")).toBe("lan-tcp");
        expect(viaMedidaDeCarril("bluetooth")).toBe("bluetooth");
        expect(viaMedidaDeCarril("wifiP2p")).toBe("wifiP2p");
        expect(viaMedidaDeCarril(null)).toBe("sin-medir");
    });
    it("pedido ble-gatt: medido bluetooth → vale (misma familia); wifiP2p → carril-distinto; sin medir → carril-sin-medir", async () => {
        const o = leerOrdenMalla(internet({ via: "ble-gatt" }))!;
        expect(await ejecutarOrdenMalla(o, mundo({ via: "bluetooth" }).m)).toMatchObject({ ok: true, via: "bluetooth" });
        expect(await ejecutarOrdenMalla(o, mundo({ via: "wifiP2p" }).m)).toMatchObject({ ok: false, motivo: "carril-distinto" });
        expect(await ejecutarOrdenMalla(o, mundo({ via: "sin-medir" }).m)).toMatchObject({ ok: false, motivo: "carril-sin-medir" });
        expect(await ejecutarOrdenMalla(o, mundo({ via: "auto" }).m)).toMatchObject({ ok: false, motivo: "carril-sin-medir" });
    });
    it("pedido lan-tcp: medido lan-tcp → vale; bluetooth → carril-distinto", async () => {
        const o = leerOrdenMalla(internet({ via: "lan-tcp" }))!;
        expect(await ejecutarOrdenMalla(o, mundo({ via: "lan-tcp" }).m)).toMatchObject({ ok: true });
        expect(await ejecutarOrdenMalla(o, mundo({ via: "bluetooth" }).m)).toMatchObject({ ok: false, motivo: "carril-distinto" });
    });
});

describe("6 · relevo de 8 hex de mi cuenta", () => {
    it("se pregunta también por el relevo corto y, si no es mío, otra-cuenta sin enviar nada", async () => {
        const o = leerOrdenMalla({ v: 1, tipo: "prueba-mensaje", id: "m-1", origen: "mac", destino: PHONE, caduca_ms: T0 + 60_000, via: "rele", relevo: "deadbeef" })!;
        const w = mundo();
        expect(await ejecutarOrdenMalla(o, w.m)).toMatchObject({ ok: false, motivo: "otra-cuenta" });
        expect(w.preguntas).toContain("deadbeef");
        const w2 = mundo({ propias: [PHONE, "deadbeef"] });
        expect(await ejecutarOrdenMalla(o, w2.m)).toMatchObject({ ok: true });
    });
    it("INT1221 · con cadena `relevos`, se pregunta por CADA relevo (también los de 8 hex) y uno ajeno → otra-cuenta", async () => {
        const o = leerOrdenMalla({ v: 1, tipo: "prueba-mensaje", id: "m-2", origen: "mac", destino: PHONE, caduca_ms: T0 + 60_000, via: "rele", relevos: [BOX, "deadbeef"] })!;
        expect(o).not.toBeNull();
        const w = mundo();
        expect(await ejecutarOrdenMalla(o, w.m)).toMatchObject({ ok: false, motivo: "otra-cuenta" });
        expect(w.preguntas).toEqual(expect.arrayContaining([PHONE, BOX, "deadbeef"]));
        const w2 = mundo({ propias: [PHONE, BOX, "deadbeef"] });
        expect(await ejecutarOrdenMalla(o, w2.m)).toMatchObject({ ok: true });
    });
});

describe("7 · relevo forzado que acabó directo", () => {
    it("«rele» solo si pasó por un relevo; si no, «directo»", () => {
        expect(carrilDeRelevoForzado("e0b9faf2-0000-4000-8000-000000000003")).toBe("rele");
        expect(carrilDeRelevoForzado(null)).toBe("directo");
        expect(carrilDeRelevoForzado(undefined)).toBe("directo");
        expect(carrilDeRelevoForzado("directo")).toBe("directo");
    });
});
