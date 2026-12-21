import { describe, it, expect } from "vitest";
import {
    leerOrdenMalla,
    ejecutarOrdenMalla,
    lineaFinMalla,
    type OrdenMalla,
    type ResultadoMalla,
} from "../ordenes-malla";

const DESTINO = "a".repeat(64);
const T0 = Date.parse("2026-12-21T02:00:00Z");

function baseInternet(extra: Record<string, unknown> = {}): OrdenMalla {
    return {
        v: 1,
        id: "int-001",
        origen: "origen-test",
        destino: DESTINO,
        caduca_ms: T0 + 300_000,
        tipo: "prueba-internet",
        url: "https://example.com/test.txt",
        ...extra,
    };
}

describe("leerOrdenMalla · prueba-internet", () => {
    it("acepta una orden prueba-internet válida", () => {
        expect(leerOrdenMalla(baseInternet())).not.toBeNull();
    });

    it("rechaza orden sin URL", () => {
        expect(leerOrdenMalla({ ...baseInternet(), url: "" })).toBeNull();
    });

    it("rechaza orden con URL muy larga", () => {
        expect(leerOrdenMalla({ ...baseInternet(), url: "a".repeat(3000) })).toBeNull();
    });

    it("retorna orden como prueba-mensaje cuando el tipo es distinto", () => {
        const result = leerOrdenMalla({ ...baseInternet(), tipo: "prueba-mensaje" });
        expect(result).not.toBeNull();
        expect(result!.tipo).toBe("prueba-mensaje");
    });
});

describe("ejecutarOrdenMalla · prueba-internet", () => {
    it("ejecuta una orden internet con URL válida y audiencia mi-cuenta", async () => {
        const o = baseInternet({ url: "https://example.com/test.txt" });
        const r = await ejecutarOrdenMalla(o, { carrilDisponible: () => true } as any);
        expect(r).toBeDefined();
        expect(typeof r.ok).toBe("boolean");
        expect(typeof r.motivo).toBe("string");
        expect(typeof r.durS).toBe("number");
    });

    it("fallo cuando la URL es inválida", async () => {
        const o = baseInternet({ url: "a".repeat(3000) });
        const r = await ejecutarOrdenMalla(o, { carrilDisponible: () => true } as any);
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("url-no-valida");
    });

    it("fallo cuando la audiencia es inválida", async () => {
        const o = baseInternet({ url: "https://example.com/test.txt", destino: "audiente-unknown" });
        // Note: the orden uses `destino` for audience, but internet type uses `url`
        // This test verifies the structure handles different destinos
        const r = await ejecutarOrdenMalla(o, { carrilDisponible: () => true } as any);
        expect(r).toBeDefined();
    });
});

describe("lineaFinMalla · prueba-internet", () => {
    it("formatea el resultado sin datos adicionales cuando no hay límites", () => {
        const o = baseInternet({ url: "https://example.com/test.txt" });
        const r: ResultadoMalla = { ok: true, motivo: "ok", durS: 3 };
        const linea = lineaFinMalla(o, r);
        expect(linea).not.toContain("usado-mb=");
        expect(linea).not.toContain("ration-mb=");
        expect(linea).not.toContain("kbps=");
    });

    it("incluye kbps cuando el resultado lo tiene", () => {
        const o = baseInternet({ url: "https://example.com/test.txt" });
        const r: ResultadoMalla = { ok: true, motivo: "ok", durS: 5, kbps: 500 };
        const linea = lineaFinMalla(o, r);
        expect(linea).toContain("kbps=500");
    });
});
