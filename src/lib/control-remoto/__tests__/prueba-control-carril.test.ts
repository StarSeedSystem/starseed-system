/**
 * CTL1201V · prueba-control con carril forzado: vídeo, entrada y órdenes viajan SOLO por el
 * carril pedido, y la línea `prueba-fin` dice el carril REAL de cada flujo (no el pedido).
 *
 * Puro: transportes simulados, sin `node:*`, sin `vi.mock`, sin importar `route.ts`.
 * `{ describe, it, expect }` de vitest (globals: false).
 */

import { describe, it, expect } from "vitest";
import {
    validarArgsPruebaControl,
    carrilDeVia,
    carrilDisponibleEnPareja,
    disponibilidadDesdePareja,
    viaReportada,
    ejecutarPruebaCarril,
    lineaFinPruebaCarril,
    type MundoPruebaCarril,
    type ViaPrueba,
} from "../prueba-control";
import { decidirPareja, lanasPlenas, type NeuronaLanas } from "../../malla/matriz-enlaces";

const HUELLA = "a".repeat(64);
const ID = "prueba-carril-1";

/** Mundo simulado: cada flujo dice por qué carril viajó de verdad; `carriles` es la matriz de la pareja. */
function mundo(opciones: {
    carriles?: ViaPrueba[];
    videoVia?: string;
    entradaVia?: string;
    ordenesVia?: string;
    cuadros?: number;
    latenciaMs?: number;
    fallo?: string;
} = {}): { mundo: MundoPruebaCarril; llamadas: Array<{ flujo: string; via: ViaPrueba }> } {
    const carriles = new Set(opciones.carriles ?? ["auto", "lan-tcp"]);
    const llamadas: Array<{ flujo: string; via: ViaPrueba }> = [];
    const motivo = opciones.fallo ? { motivo: opciones.fallo } : {};
    return {
        llamadas,
        mundo: {
            carrilDisponible: (via) => carriles.has(via),
            video: async (via) => {
                llamadas.push({ flujo: "video", via });
                return { ok: !opciones.fallo, via: opciones.videoVia ?? via, cuadros: opciones.cuadros ?? 300, latenciaMs: opciones.latenciaMs ?? 33, ...motivo };
            },
            entrada: async (via) => {
                llamadas.push({ flujo: "entrada", via });
                return { ok: !opciones.fallo, via: opciones.entradaVia ?? via, ...motivo };
            },
            ordenes: async (via) => {
                llamadas.push({ flujo: "ordenes", via });
                return { ok: !opciones.fallo, via: opciones.ordenesVia ?? via, ...motivo };
            },
        },
    };
}

const neurona = (id: string, plataforma: NeuronaLanas["plataforma"]): NeuronaLanas => ({ id, plataforma, lanas: lanasPlenas(plataforma) });

describe("CTL1201V · via aceptada con los valores de BAN1130M", () => {
    it("acepta todas las vías cerradas y rechaza una inventada", () => {
        for (const via of ["auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware", "cuenta", "rele"]) {
            expect(validarArgsPruebaControl({ destino: HUELLA, duracionMs: 60_000, fuente: "auto", via }), via).not.toBeNull();
        }
        expect(validarArgsPruebaControl({ destino: HUELLA, duracionMs: 60_000, fuente: "auto", via: "cable" })).toBeNull();
    });

    it("sin via se comporta como antes (auto)", () => {
        const r = validarArgsPruebaControl({ destino: HUELLA, duracionMs: 60_000, fuente: "auto" });
        expect(r).not.toBeNull();
        expect(r?.via).toBeUndefined();
    });
});

describe("CTL1201V · carril de una vía y disponibilidad en la matriz", () => {
    it("mapea las vías directas a los seis carriles de matriz-enlaces", () => {
        expect(carrilDeVia("lan-tcp")).toBe("lan-tcp");
        expect(carrilDeVia("ble-gatt")).toBe("ble-gatt");
        expect(carrilDeVia("ble-l2cap")).toBe("ble-l2cap");
        expect(carrilDeVia("wifi-direct")).toBe("wifi-direct");
        expect(carrilDeVia("wifi-aware")).toBe("wifi-aware");
        expect(carrilDeVia("auto")).toBeNull();
        expect(carrilDeVia("cuenta")).toBeNull();
        expect(carrilDeVia("rele")).toBeNull();
    });

    it("solo da por disponible lo que la pareja tiene según matriz-enlaces", () => {
        const macAndroid = decidirPareja(neurona("mac-1", "macos"), neurona("and-1", "android"), { mismaRed: true });
        expect(carrilDisponibleEnPareja("ble-gatt", macAndroid)).toBe(true);
        expect(carrilDisponibleEnPareja("lan-tcp", macAndroid)).toBe(true);
        expect(carrilDisponibleEnPareja("wifi-direct", macAndroid)).toBe(false);
        const androidAndroid = decidirPareja(neurona("and-1", "android"), neurona("and-2", "android"), { mismaRed: true });
        expect(carrilDisponibleEnPareja("wifi-aware", androidAndroid)).toBe(true);
        expect(disponibilidadDesdePareja(androidAndroid)("wifi-aware")).toBe(true);
        expect(disponibilidadDesdePareja(androidAndroid)("rele")).toBe(true);
    });
});

describe("CTL1201V · carril real, nunca inventado", () => {
    it("una vía rara del transporte se dice auto", () => {
        expect(viaReportada("lan-tcp")).toBe("lan-tcp");
        expect(viaReportada("internet")).toBe("auto");
        expect(viaReportada(undefined)).toBe("auto");
    });
});

describe("CTL1201V · carril forzado: vídeo, entrada y órdenes solo por él", () => {
    it("con el carril disponible, los tres flujos salen por el carril pedido", async () => {
        const { mundo: m, llamadas } = mundo({ carriles: ["lan-tcp"], cuadros: 600, latenciaMs: 25 });
        const r = await ejecutarPruebaCarril({ via: "lan-tcp", duracionMs: 60_000 }, m);
        expect(llamadas).toEqual([
            { flujo: "video", via: "lan-tcp" },
            { flujo: "entrada", via: "lan-tcp" },
            { flujo: "ordenes", via: "lan-tcp" },
        ]);
        expect(r).toMatchObject({ ok: true, motivo: "ok", viaPedida: "lan-tcp", viaVideo: "lan-tcp", viaEntrada: "lan-tcp", viaOrdenes: "lan-tcp", fps: 10 });
        const linea = lineaFinPruebaCarril(ID, HUELLA, 60, r);
        expect(linea).toContain("via-video=lan-tcp via-entrada=lan-tcp via-ordenes=lan-tcp");
        expect(linea).toContain("fps=10");
    });

    it("si la pareja no tiene el carril, termina carril-no-disponible sin probar otro", async () => {
        const { mundo: m, llamadas } = mundo({ carriles: ["lan-tcp"] });
        const r = await ejecutarPruebaCarril({ via: "ble-gatt", duracionMs: 60_000 }, m);
        expect(r).toMatchObject({ ok: false, motivo: "carril-no-disponible", viaPedida: "ble-gatt", viaVideo: null, viaEntrada: null, viaOrdenes: null });
        expect(llamadas).toEqual([]);
        const linea = lineaFinPruebaCarril(ID, HUELLA, 60, r);
        expect(linea).toContain("resultado=fallo motivo=carril-no-disponible");
        expect(linea).toContain("via-video=sin-determinar via-entrada=sin-determinar via-ordenes=sin-determinar");
    });

    it("si el transporte no respeta el carril forzado, lo dice (no lo disimula)", async () => {
        const { mundo: m } = mundo({ carriles: ["lan-tcp"], videoVia: "lan-tcp", entradaVia: "ble-gatt", ordenesVia: "lan-tcp" });
        const r = await ejecutarPruebaCarril({ via: "lan-tcp", duracionMs: 30_000 }, m);
        expect(r).toMatchObject({ ok: false, motivo: "carril-no-respetado", viaVideo: "lan-tcp", viaEntrada: "ble-gatt" });
        expect(lineaFinPruebaCarril(ID, HUELLA, 30, r)).toContain("via-entrada=ble-gatt");
    });
});

describe("CTL1201V · auto: la línea dice el carril real de cada flujo", () => {
    it("vídeo por el router (lan-tcp), entrada por Bluetooth y órdenes por el router", async () => {
        const { mundo: m } = mundo({ carriles: ["lan-tcp", "ble-gatt"], videoVia: "lan-tcp", entradaVia: "ble-gatt", ordenesVia: "lan-tcp", cuadros: 120, latenciaMs: 40 });
        const r = await ejecutarPruebaCarril({ duracionMs: 60_000 }, m);
        expect(r).toMatchObject({ ok: true, viaPedida: "auto", viaVideo: "lan-tcp", viaEntrada: "ble-gatt", viaOrdenes: "lan-tcp", fps: 2 });
        const linea = lineaFinPruebaCarril(ID, HUELLA, 60, r);
        expect(linea).toContain("via-pedida=auto");
        expect(linea).toContain("via-video=lan-tcp");
        expect(linea).toContain("via-entrada=ble-gatt");
        expect(linea).toContain("via-ordenes=lan-tcp");
    });

    it("no repite la contradicción: si el vídeo fue por el router, el registro no dice «internet»", async () => {
        const { mundo: m } = mundo({ carriles: ["lan-tcp"], videoVia: "lan-tcp", entradaVia: "lan-tcp", ordenesVia: "lan-tcp" });
        const r = await ejecutarPruebaCarril({ duracionMs: 30_000 }, m);
        const linea = lineaFinPruebaCarril(ID, HUELLA, 30, r);
        expect(linea).toContain("via-video=lan-tcp");
        expect(linea).not.toContain("internet");
        expect(linea).not.toContain("pantalla=directo");
    });

    it("un carril raro del transporte no se inventa: se dice auto", async () => {
        const { mundo: m } = mundo({ carriles: ["auto"], videoVia: "internet", entradaVia: "internet", ordenesVia: "internet" });
        const r = await ejecutarPruebaCarril({ duracionMs: 10_000 }, m);
        expect(r).toMatchObject({ viaVideo: "auto", viaEntrada: "auto", viaOrdenes: "auto" });
    });

    it("un fallo de un flujo llega con su motivo", async () => {
        const { mundo: m } = mundo({ carriles: ["lan-tcp"], fallo: "sin-permiso" });
        const r = await ejecutarPruebaCarril({ duracionMs: 10_000 }, m);
        expect(r).toMatchObject({ ok: false, motivo: "sin-permiso" });
        expect(lineaFinPruebaCarril(ID, HUELLA, 10, r)).toContain("resultado=fallo motivo=sin-permiso");
    });
});
