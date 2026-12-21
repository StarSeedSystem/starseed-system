/**
 * LAB1220A · las órdenes de la malla fuerzan carril y ruta: `relevo` y `vetar` se validan estrictos, el plan de la orden
 * llega al transporte (el mundo lo recibe), la disponibilidad mira ESE destino, la orden caducada o de otra cuenta se
 * rechaza sin enviar nada y el resultado dice el relevo y el carril de cada tramo. Sin `node:*`, sin `vi.mock`.
 */
import { describe, it, expect } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla, lineaFinMalla, planDeOrden, type MundoMalla, type OrdenMalla } from "../ordenes-malla";
import { relevoForzadoDe, type PlanPrueba } from "@/lib/mensajeria/medios/plan-prueba";

const DESTINO = "2f497ab2-0000-4000-8000-000000000001";
const RELEVO = "e0b9faf2-0000-4000-8000-000000000002";
const T0 = Date.parse("2026-12-21T00:00:00Z");

function base(extra: Record<string, unknown> = {}) {
    return { v: 1, tipo: "prueba-mensaje", id: "lab-001", origen: "mac", destino: DESTINO, caduca_ms: T0 + 600_000, ...extra };
}

interface Espia {
    mensajes: Array<{ destino: string; plan: PlanPrueba }>;
    archivos: Array<{ destino: string; bytes: number; plan: PlanPrueba }>;
    disponibles: Array<{ via: string; destino: string; plan: PlanPrueba }>;
}

function mundo(o: { disponible?: boolean | { ok: boolean; motivo?: string }; propias?: string[]; ahora?: number } = {}) {
    const e: Espia = { mensajes: [], archivos: [], disponibles: [] };
    const m: MundoMalla = {
        ahora: () => o.ahora ?? T0,
        esDeMiCuenta: async (n) => (o.propias ?? [DESTINO, RELEVO]).includes(n),
        carrilDisponible: async (via, destino, plan) => {
            e.disponibles.push({ via, destino, plan });
            return o.disponible ?? true;
        },
        enviarMensaje: async (destino, plan) => {
            e.mensajes.push({ destino, plan });
            return {
                ok: true,
                acuse: true,
                via: "rele",
                ms: 120,
                relevo: RELEVO,
                tramos: [
                    { de: "62d50afc", a: "e0b9faf2", carril: "ble", fuente: "propio" },
                    { de: "e0b9faf2", a: "2f497ab2", carril: "nativo", fuente: "anunciado" },
                ],
            };
        },
        enviarArchivo: async (destino, bytes, plan) => {
            e.archivos.push({ destino, bytes, plan });
            return { ok: true, huellaOrigen: "f".repeat(64), huellaDestino: "f".repeat(64), via: "lan-tcp", kbps: 900 };
        },
        hacerLlamada: async () => ({ ok: true, medio: "webrtc", audio: true, video: true, reanudacionMs: 0 }),
    };
    return { m, e };
}

describe("leerOrdenMalla · relevo y vetar", () => {
    it("acepta rele con relevo (uuid o prefijo de 8) y vetar ['directo']", () => {
        const a = leerOrdenMalla(base({ via: "rele", relevo: RELEVO.toUpperCase(), vetar: ["directo"] }));
        expect(a).toMatchObject({ via: "rele", relevo: RELEVO, vetar: ["directo"] });
        expect(leerOrdenMalla(base({ via: "rele", relevo: "e0b9faf2" }))).toMatchObject({ relevo: "e0b9faf2" });
        expect(leerOrdenMalla(base({ via: "rele", vetar: ["directo"] }))).toMatchObject({ vetar: ["directo"] });
    });

    it("rechaza relevo y vetar malformados o fuera de via rele", () => {
        for (const malo of [
            { via: "rele", relevo: "Maggaboard" },
            { via: "rele", relevo: "e0b9faf" },
            { via: "rele", relevo: "e0b9faf2x" },
            { via: "rele", relevo: 12345678 },
            { via: "rele", vetar: "directo" },
            { via: "rele", vetar: [] },
            { via: "rele", vetar: ["router"] },
            { via: "rele", vetar: ["directo", "directo"] },
            { via: "lan-tcp", relevo: RELEVO },
            { via: "auto", vetar: ["directo"] },
            { relevo: RELEVO },
        ]) {
            expect(leerOrdenMalla(base(malo)), JSON.stringify(malo)).toBeNull();
        }
    });
});

describe("planDeOrden y ejecutarOrdenMalla · el plan llega al transporte", () => {
    it("planDeOrden lleva via, relevo, vetar y la caducidad de la orden", () => {
        const o = leerOrdenMalla(base({ via: "rele", relevo: RELEVO, vetar: ["directo"] }))!;
        expect(planDeOrden(o)).toEqual({ via: "rele", relevo: RELEVO, vetar: ["directo"], hasta: T0 + 600_000 });
        expect(planDeOrden(leerOrdenMalla(base())!)).toEqual({ via: "auto", hasta: T0 + 600_000 });
    });

    it("mensaje rele: el mundo recibe el plan entero y la disponibilidad mira ESE destino", async () => {
        const { m, e } = mundo();
        const o = leerOrdenMalla(base({ via: "rele", relevo: RELEVO, vetar: ["directo"] }))!;
        const r = await ejecutarOrdenMalla(o, m);
        expect(r.ok).toBe(true);
        expect(e.disponibles).toEqual([{ via: "rele", destino: DESTINO, plan: planDeOrden(o) }]);
        expect(e.mensajes).toEqual([{ destino: DESTINO, plan: planDeOrden(o) }]);
        expect(r.relevo).toBe(RELEVO);
        expect(r.tramos?.map((t) => t.carril)).toEqual(["ble", "nativo"]);
    });

    it("archivo con carril fijo: el plan llega a enviarArchivo", async () => {
        const { m, e } = mundo();
        const o = leerOrdenMalla(base({ tipo: "prueba-archivo", via: "lan-tcp", bytes: 4096 }))!;
        await ejecutarOrdenMalla(o, m);
        expect(e.archivos).toEqual([{ destino: DESTINO, bytes: 4096, plan: { via: "lan-tcp", hasta: T0 + 600_000 } }]);
    });

    it("carril no disponible para ese destino: no envía nada y dice el motivo", async () => {
        const { m, e } = mundo({ disponible: { ok: false, motivo: "relevo-sin-alcance" } });
        const o = leerOrdenMalla(base({ via: "rele", relevo: RELEVO, vetar: ["directo"] }))!;
        const r = await ejecutarOrdenMalla(o, m);
        expect(r).toMatchObject({ ok: false, motivo: "relevo-sin-alcance" });
        expect(e.mensajes).toEqual([]);
        const r2 = await ejecutarOrdenMalla(leerOrdenMalla(base({ via: "ble-l2cap" }))!, mundo({ disponible: false }).m);
        expect(r2).toMatchObject({ ok: false, motivo: "carril-no-disponible", via: "ble-l2cap" });
    });

    it("orden caducada → rechazada sin enviar", async () => {
        const { m, e } = mundo({ ahora: T0 + 600_001 });
        const r = await ejecutarOrdenMalla(leerOrdenMalla(base({ via: "rele", vetar: ["directo"] }))!, m);
        expect(r).toMatchObject({ ok: false, motivo: "orden-caducada" });
        expect(e.mensajes.length + e.disponibles.length).toBe(0);
    });

    it("destino o relevo de otra cuenta → rechazada sin enviar", async () => {
        const otra = mundo({ propias: [RELEVO] });
        expect(await ejecutarOrdenMalla(leerOrdenMalla(base())!, otra.m)).toMatchObject({ ok: false, motivo: "otra-cuenta" });
        expect(otra.e.mensajes).toEqual([]);
        const relevoAjeno = mundo({ propias: [DESTINO] });
        const r = await ejecutarOrdenMalla(leerOrdenMalla(base({ via: "rele", relevo: RELEVO }))!, relevoAjeno.m);
        expect(r).toMatchObject({ ok: false, motivo: "otra-cuenta" });
        expect(relevoAjeno.e.mensajes).toEqual([]);
    });
});

describe("lineaFinMalla · relevo y tramos", () => {
    it("dice el relevo, los tramos y la ruta con lo que se sabe; lo anunciado se marca", async () => {
        const { m } = mundo();
        const o: OrdenMalla = leerOrdenMalla(base({ via: "rele", relevo: RELEVO, vetar: ["directo"] }))!;
        const linea = lineaFinMalla(o, await ejecutarOrdenMalla(o, m));
        expect(linea).toContain("via=rele");
        expect(linea).toContain("relevo=e0b9faf2");
        expect(linea).toContain("tramos=ble,nativo~anunciado");
        expect(linea).toContain("ruta=62d50afc>ble>e0b9faf2>nativo~anunciado>2f497ab2");
    });

    it("un tramo sin dato sale «sin-medir», nunca inventado", () => {
        const o = leerOrdenMalla(base({ via: "rele" }))!;
        const linea = lineaFinMalla(o, {
            ok: true,
            motivo: "ok",
            durS: 0,
            via: "rele",
            relevo: RELEVO,
            tramos: [
                { de: "62d50afc", a: "e0b9faf2", carril: "ble", fuente: "propio" },
                { de: "e0b9faf2", a: "2f497ab2", carril: "", fuente: "desconocido" },
            ],
        });
        expect(linea).toContain("tramos=ble,sin-medir");
    });
});

/* ══════════════ LAB1220C · cadena de relevos (multisalto) en la orden del banco ══════════════ */

const RELEVO2 = "9a543488-0000-4000-8000-000000000003";

describe("LAB1220C · leerOrdenMalla · relevos (cadena)", () => {
    it("acepta `relevos` (uuid o 8 hex) con via rele; uno solo queda como `relevo` (compatibilidad)", () => {
        expect(leerOrdenMalla(base({ via: "rele", relevos: [RELEVO, RELEVO2.slice(0, 8).toUpperCase()], vetar: ["directo"] }))).toMatchObject({
            via: "rele",
            relevo: RELEVO,
            relevos: [RELEVO, "9a543488"],
            vetar: ["directo"],
        });
        const uno = leerOrdenMalla(base({ via: "rele", relevos: [RELEVO] }))!;
        expect(uno).toMatchObject({ relevo: RELEVO });
        expect("relevos" in uno).toBe(false);
    });

    it("rechaza cadenas malformadas, repetidas, con el destino, más largas que el tope o junto a `relevo`", () => {
        const malas: Array<Record<string, unknown>> = [
            { via: "rele", relevos: [] },
            { via: "rele", relevos: "e0b9faf2" },
            { via: "rele", relevos: [RELEVO, RELEVO] },
            { via: "rele", relevos: [RELEVO, "e0b9faf2"] },
            { via: "rele", relevos: [RELEVO, "Maggabox"] },
            { via: "rele", relevos: [RELEVO, DESTINO.slice(0, 8)] },
            { via: "rele", relevos: ["11111111", "22222222", "33333333", "44444444", "55555555"] },
            { via: "rele", relevo: RELEVO, relevos: [RELEVO, RELEVO2] },
            { via: "lan-tcp", relevos: [RELEVO, RELEVO2] },
            { relevos: [RELEVO, RELEVO2] },
        ];
        for (const m of malas) expect(leerOrdenMalla(base(m)), JSON.stringify(m)).toBeNull();
        expect(leerOrdenMalla(base({ via: "rele", relevos: ["11111111", "22222222", "33333333", "44444444"] }))).not.toBeNull();
    });

    it("planDeOrden y el forzado del motor llevan la cadena entera", () => {
        const o = leerOrdenMalla(base({ via: "rele", relevos: [RELEVO, RELEVO2], vetar: ["directo"] }))!;
        const plan = planDeOrden(o);
        expect(plan).toEqual({ via: "rele", relevo: RELEVO, relevos: [RELEVO, RELEVO2], vetar: ["directo"], hasta: T0 + 600_000 });
        expect(relevoForzadoDe(plan)).toEqual({ relevo: RELEVO, relevos: [RELEVO, RELEVO2], vetarDirecto: true, hasta: T0 + 600_000 });
    });

    it("un relevo de la cadena de otra cuenta → rechazada sin enviar", async () => {
        const { m, e } = mundo({ propias: [DESTINO, RELEVO] });
        const r = await ejecutarOrdenMalla(leerOrdenMalla(base({ via: "rele", relevos: [RELEVO, RELEVO2] }))!, m);
        expect(r).toMatchObject({ ok: false, motivo: "otra-cuenta" });
        expect(e.mensajes).toEqual([]);
    });
});

describe("LAB1220C · lineaFinMalla · ruta entera con ms por tramo", () => {
    it("ruta=A>carril>B>carril>C>carril>D, los relevos, la fuente y los ms de cada tramo (sin medir si no se midió)", () => {
        const o = leerOrdenMalla(base({ via: "rele", relevos: [RELEVO, RELEVO2] }))!;
        const linea = lineaFinMalla(o, {
            ok: true,
            motivo: "ok",
            durS: 0,
            via: "rele",
            ms: 140,
            relevo: RELEVO,
            tramos: [
                { de: "62d50afc", a: "e0b9faf2", carril: "ble", fuente: "propio", ms: 40 },
                { de: "e0b9faf2", a: "9a543488", carril: "lan-tcp", fuente: "declarado", ms: 8 },
                { de: "9a543488", a: "2f497ab2", carril: "ble", fuente: "declarado", ms: null },
            ],
        });
        expect(linea).toContain("ruta=62d50afc>ble>e0b9faf2>lan-tcp>9a543488>ble>2f497ab2");
        expect(linea).toContain("relevo=e0b9faf2");
        expect(linea).toContain("relevos=e0b9faf2,9a543488");
        expect(linea).toContain("fuentes=propio,declarado,declarado");
        expect(linea).toContain("ms_tramos=40,8,sin-medir");
    });
});
