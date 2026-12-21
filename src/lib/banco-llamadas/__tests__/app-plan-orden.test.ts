/**
 * LAB1220A · app.ts DEBE pasar via, relevo y vetar hasta el transporte (lo que el enjambre no hizo). Se monta el mundo
 * real de la app con sus costuras de E/S sustituidas y se mira qué recibe `enviarANeurona` / `enviarArchivosANeurona`.
 * Sin `node:*`, sin `vi.mock`.
 */
import { describe, it, expect } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla } from "../ordenes-malla";
import type { EnvioNeurona } from "@/lib/mensajeria/neuronas/buzon";

const DESTINO = "2f497ab2-0000-4000-8000-000000000001";
const RELEVO = "e0b9faf2-0000-4000-8000-000000000002";
const T0 = Date.parse("2026-12-21T00:00:00Z");

function orden(extra: Record<string, unknown>) {
    return leerOrdenMalla({ v: 1, tipo: "prueba-mensaje", id: "lab-app-1", origen: "mac", destino: DESTINO, caduca_ms: T0 + 60_000, ...extra })!;
}

describe("app.ts · mundoMallaReal pasa el plan de la orden al transporte", () => {
    it("rele con relevo y directo vetado: enviarANeurona recibe el plan entero y la vía real vuelve en el resultado", async () => {
        const { mundoMallaReal } = await import("../app");
        const recibidos: EnvioNeurona[] = [];
        const mundo = mundoMallaReal({
            ahora: () => T0,
            esDeMiCuenta: async () => true,
            disponibilidad: async () => ({ ok: true }),
            enviarANeurona: async (e) => {
                recibidos.push(e);
                return {
                    id: "x",
                    clave: e.clave,
                    dir: "sale",
                    texto: e.texto,
                    at: T0,
                    estado: "confirmado",
                    via: {
                        medio: "bluetooth",
                        direccion: "sale",
                        enlaceId: `relevo:${RELEVO}`,
                        confirmado: true,
                        latenciaMs: 80,
                        carril: "rele",
                        relevo: { neurona: RELEVO, nombre: "Maggaboard" },
                        tramos: [
                            { de: "62d50afc", a: RELEVO, carril: "ble", fuente: "propio" },
                            { de: RELEVO, a: DESTINO, carril: "nativo", fuente: "anunciado" },
                        ],
                    },
                };
            },
        });
        const o = orden({ via: "rele", relevo: RELEVO, vetar: ["directo"] });
        const r = await ejecutarOrdenMalla(o, mundo);
        expect(recibidos).toHaveLength(1);
        expect(recibidos[0].plan).toEqual({ via: "rele", relevo: RELEVO, vetar: ["directo"], hasta: T0 + 60_000 });
        expect(r).toMatchObject({ ok: true, via: "rele", relevo: RELEVO });
        expect(r.tramos?.map((t) => `${t.carril}:${t.fuente}`)).toEqual(["ble:propio", "nativo:anunciado"]);
    });

    it("carril fijo: la disponibilidad se pregunta para ESE destino y el archivo lleva el plan", async () => {
        const { mundoMallaReal } = await import("../app");
        const preguntas: Array<[string, string]> = [];
        let planArchivo: unknown = null;
        const mundo = mundoMallaReal({
            ahora: () => T0,
            esDeMiCuenta: async () => true,
            disponibilidad: async (via, destino) => {
                preguntas.push([via, destino]);
                return { ok: true };
            },
            enviarArchivosANeurona: async (e) => {
                planArchivo = e.plan;
                return [];
            },
        });
        const o = leerOrdenMalla({ v: 1, tipo: "prueba-archivo", id: "lab-app-2", origen: "mac", destino: DESTINO, caduca_ms: T0 + 60_000, via: "lan-tcp", bytes: 2048 })!;
        await ejecutarOrdenMalla(o, mundo);
        expect(preguntas).toEqual([["lan-tcp", DESTINO]]);
        expect(planArchivo).toEqual({ via: "lan-tcp", hasta: T0 + 60_000 });
    });

    it("auto y cuenta siguen disponibles sin mirar enlaces", async () => {
        const { mundoMallaReal } = await import("../app");
        const mundo = mundoMallaReal({ disponibilidad: async () => ({ ok: false, motivo: "no-deberia-llamarse" }) });
        expect(await mundo.carrilDisponible("auto", DESTINO, { via: "auto" })).toMatchObject({ ok: true });
        expect(await mundo.carrilDisponible("cuenta", DESTINO, { via: "cuenta" })).toMatchObject({ ok: true });
    });

    it("integración A+B · archivo: el transporte recibe plan Y esperarAcuseMs, y la huella de destino es la que DEVUELVE el destino", async () => {
        const { mundoMallaReal } = await import("../app");
        const { calcularSha256 } = await import("@/lib/malla/huella-archivo");
        const pedidos: Array<{ plan: unknown; esperarAcuseMs: unknown }> = [];
        const mundoQue = (huellaDelDestino: (f: File) => Promise<string | null>) =>
            mundoMallaReal({
                ahora: () => T0,
                esDeMiCuenta: async () => true,
                disponibilidad: async () => ({ ok: true }),
                enviarArchivosANeurona: async (e) => {
                    pedidos.push({ plan: e.plan, esperarAcuseMs: e.esperarAcuseMs });
                    return [
                        {
                            ok: true,
                            mensaje: { id: "f", clave: e.clave, dir: "sale", texto: "", at: T0, estado: "enviado", via: { medio: "wifi-local" as const, direccion: "sale" as const, enlaceId: "lan:1", confirmado: true, carril: "lan-tcp" as const } },
                            fin: { fase: "completada", acuse: { huella: await huellaDelDestino(e.archivos[0]), bytes: 2048, msTrozos: 4, via: "misma-red-local", relevo: false } },
                        },
                    ];
                },
            });
        const o = leerOrdenMalla({ v: 1, tipo: "prueba-archivo", id: "lab-app-3", origen: "mac", destino: DESTINO, caduca_ms: T0 + 60_000, via: "lan-tcp", bytes: 2048 })!;
        // El «destino» mide el archivo que recibió de verdad.
        const bien = await ejecutarOrdenMalla(o, mundoQue(async (f) => calcularSha256(f)));
        expect(pedidos[0].plan).toEqual({ via: "lan-tcp", hasta: T0 + 60_000 });
        expect(typeof pedidos[0].esperarAcuseMs).toBe("number");
        expect(bien).toMatchObject({ ok: true, motivo: "ok", via: "lan-tcp", viaDestino: "misma-red-local", relevoDestino: false, msDestino: 4 });
        expect(bien.huellaDestino).toBe(bien.huellaOrigen);
        // Un destino que devuelve otra huella NO se iguala a la de origen.
        const mal = await ejecutarOrdenMalla(o, mundoQue(async () => "3".repeat(64)));
        expect(mal).toMatchObject({ ok: false, motivo: "huella-distinta", huellaDestino: "3".repeat(64) });
        // Un destino que no midió → sin-huella-destino, nunca verde.
        const sin = await ejecutarOrdenMalla(o, mundoQue(async () => null));
        expect(sin).toMatchObject({ ok: false, motivo: "sin-huella-destino", huellaDestino: "sin-medir" });
    });
});
