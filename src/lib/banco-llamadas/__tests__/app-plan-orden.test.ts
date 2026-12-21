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
});
