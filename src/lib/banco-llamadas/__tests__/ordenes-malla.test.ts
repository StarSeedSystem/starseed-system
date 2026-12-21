/**
 * BAN1130M · tests de las tres órdenes hermanas de prueba-control (mensaje, archivo, llamada).
 * Puro, sin `node:*`, sin `vi.mock`, sin importar `route.ts`. Usa { describe, it, expect } de vitest.
 * El transporte va simulado por `MundoMalla`: acuse que llega / no llega, huella distinta, carril no disponible.
 */
import { describe, it, expect } from "vitest";
import {
    leerOrdenMalla,
    ejecutarOrdenMalla,
    lineaFinMalla,
    esViaMalla,
    conTope,
    BYTES_DEFECTO,
    type MundoMalla,
    type OrdenMalla,
    type ViaMalla,
} from "../ordenes-malla";

const DESTINO = "a".repeat(64);
const T0 = Date.parse("2026-11-30T00:00:00Z");

function base(extra: Record<string, unknown> = {}) {
    return { v: 1, id: "m-001", origen: "origen-test", destino: DESTINO, caduca_ms: T0 + 300_000, ...extra };
}

/** Mundo simulado: cada método devuelve lo que diga el test; `carriles` dice qué carriles existen. */
function mundo(o: {
    carriles?: string[];
    mensaje?: Partial<Awaited<ReturnType<MundoMalla["enviarMensaje"]>>>;
    archivo?: Partial<Awaited<ReturnType<MundoMalla["enviarArchivo"]>>>;
    llamada?: Partial<Awaited<ReturnType<MundoMalla["hacerLlamada"]>>>;
    viaRele?: boolean;
} = {}): MundoMalla {
    const carriles = new Set(o.carriles ?? ["auto", "lan-tcp", "cuenta", "rele"]);
    const usarRele = o.viaRele ?? false;
    let callCount = 0;
    return {
        carrilDisponible: (via: ViaMalla, orden?: OrdenMalla) => {
            const result = via === "rele" ? (!!orden?.relevo && !!orden?.destino) : carriles.has(via);
            console.log(`[mundo.carrilDisponible] via=${via}, orden.relevo=${orden?.relevo}, orden.destino=${orden?.destino}, result=${result}`);
            return result;
        },
        enviarMensaje: async () => {
            callCount++;
            console.log(`[mundo.enviarMensaje] call #${callCount}, usarRele=${usarRele}`);
            if (usarRele) return { ok: true, acuse: true, via: "rele", ms: 42, ...o.mensaje };
            return { ok: true, acuse: true, via: "lan-tcp", ms: 42, ...o.mensaje };
        },
        enviarArchivo: async () => ({ ok: true, huellaOrigen: "f".repeat(64), huellaDestino: "f".repeat(64), via: usarRele ? "rele" : "lan-tcp", kbps: 1000, ...o.archivo }),
        hacerLlamada: async () => ({ ok: true, medio: "webrtc", audio: true, video: true, reanudacionMs: 1200, ...o.llamada }),
    };
}

describe("leerOrdenMalla · validación", () => {
    it("acepta las tres órdenes con via opcional", () => {
        expect(leerOrdenMalla(base({ tipo: "prueba-mensaje" }))).not.toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-archivo" }))).not.toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-llamada", duracion_ms: 30_000 }))).not.toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-mensaje", via: "wifi-direct" }))).not.toBeNull();
    });

    it("rechaza tipo desconocido, via inválida y destino que no es huella ni UUID", () => {
        expect(leerOrdenMalla(base({ tipo: "prueba-control" }))).toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-mensaje", via: "cable" }))).toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-mensaje", destino: "corto" }))).toBeNull();
    });

    it("archivo: bytes por defecto 1 MB y tope 100 MB", () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-archivo" })) as Extract<OrdenMalla, { tipo: "prueba-archivo" }>;
        expect(o.bytes).toBe(BYTES_DEFECTO);
        expect(leerOrdenMalla(base({ tipo: "prueba-archivo", bytes: 104_857_601 }))).toBeNull();
        expect(leerOrdenMalla(base({ tipo: "prueba-archivo", bytes: 2_000_000 }))).not.toBeNull();
    });

    it("esViaMalla reconoce la lista cerrada", () => {
        expect(esViaMalla("auto")).toBe(true);
        expect(esViaMalla("rele")).toBe(true);
        expect(esViaMalla("cable")).toBe(false);
    });
});

describe("prueba-mensaje", () => {
    it("acuse que llega → ok con via y ms", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-mensaje" }))!;
        const r = await ejecutarOrdenMalla(o, mundo());
        expect(r).toMatchObject({ ok: true, motivo: "ok", via: "lan-tcp", ms: 42 });
        const linea = lineaFinMalla(o, r);
        expect(linea).toBe(`prueba-fin id=m-001 resultado=ok motivo=ok destino=aaaaaaaa dur=0 via=lan-tcp ms=42`);
    });

    it("acuse que no llega → fallo sin-acuse", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-mensaje" }))!;
        const r = await ejecutarOrdenMalla(o, mundo({ mensaje: { acuse: false } }));
        expect(r).toMatchObject({ ok: false, motivo: "sin-acuse" });
        expect(lineaFinMalla(o, r)).toContain("resultado=fallo motivo=sin-acuse");
    });

    it("carril pedido no disponible → fallo carril-no-disponible sin intentar otro", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-mensaje", via: "ble-gatt" }))!;
        const r = await ejecutarOrdenMalla(o, mundo({ carriles: ["auto", "lan-tcp"] }));
        expect(r).toMatchObject({ ok: false, motivo: "carril-no-disponible", via: "ble-gatt" });
    });
});

describe("prueba-archivo", () => {
    it("huellas coinciden → ok con huellas, via y kbps", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-archivo", bytes: 2_000_000 }))!;
        const r = await ejecutarOrdenMalla(o, mundo());
        expect(r.ok).toBe(true);
        expect(r.huellaOrigen).toBe(r.huellaDestino);
        const linea = lineaFinMalla(o, r);
        expect(linea).toContain("huella-origen=");
        expect(linea).toContain("huella-destino=");
        expect(linea).toContain("via=lan-tcp");
        expect(linea).toContain("kbps=1000");
    });

    it("huella distinta → fallo huella-distinta", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-archivo" }))!;
        const r = await ejecutarOrdenMalla(o, mundo({ archivo: { huellaDestino: "e".repeat(64) } }));
        expect(r).toMatchObject({ ok: false, motivo: "huella-distinta" });
    });

    it("carril no disponible → fallo carril-no-disponible", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-archivo", via: "wifi-aware" }))!;
        const r = await ejecutarOrdenMalla(o, mundo({ carriles: ["auto"] }));
        expect(r).toMatchObject({ ok: false, motivo: "carril-no-disponible" });
    });

    it("via 'rele' con neurona destino y orden completa → disponible", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-mensaje", via: "rele", destino: DESTINO, relevo: "B" }))!;
        const r = await ejecutarOrdenMalla(o, mundo({ carriles: ["auto", "rele"], viaRele: true }));
        expect(r).toMatchObject({ ok: true, via: "rele" });
    });

    it("via 'rele' sin neurona destino → no disponible", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-mensaje", via: "rele", destino: DESTINO }))!;
        const r = await ejecutarOrdenMalla(o, mundo({ carriles: ["auto", "rele"] }));
        expect(r).toMatchObject({ ok: false, motivo: "carril-no-disponible", via: "rele" });
    });
});

describe("prueba-llamada", () => {
    it("ok → anota medio, audio, video y reanudación", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-llamada", duracion_ms: 30_000 }))!;
        const r = await ejecutarOrdenMalla(o, mundo());
        expect(r.ok).toBe(true);
        const linea = lineaFinMalla(o, r);
        expect(linea).toContain("medio=webrtc");
        expect(linea).toContain("audio=si");
        expect(linea).toContain("video=si");
        expect(linea).toContain("reanudacion_ms=1200");
        expect(linea).toContain("dur=30");
    });

    it("fallo del otro lado llega tal cual", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-llamada" }))!;
        const r = await ejecutarOrdenMalla(o, mundo({ llamada: { ok: false, motivo: "sin-permiso" } }));
        expect(r).toMatchObject({ ok: false, motivo: "sin-permiso" });
    });

    it("BAN1220C · una llamada que se cuelga se corta con tiempo-agotado y se contesta", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-llamada", duracion_ms: 1000 }))!;
        const colgado: MundoMalla = { ...mundo(), hacerLlamada: () => new Promise(() => undefined) };
        const r = await ejecutarOrdenMalla(o, colgado, { topeLlamadaExtraMs: 20 });
        expect(r).toMatchObject({ ok: false, motivo: "tiempo-agotado" });
        expect(lineaFinMalla(o, r)).toContain("resultado=fallo motivo=tiempo-agotado");
    });

    it("BAN1220C · conTope devuelve el valor si llega a tiempo y el motivo si no", async () => {
        expect(await conTope(Promise.resolve(7), 50, 0)).toBe(7);
        expect(await conTope(new Promise<number>(() => undefined), 10, -1)).toBe(-1);
    });

    it("carril no disponible → fallo carril-no-disponible", async () => {
        const o = leerOrdenMalla(base({ tipo: "prueba-llamada", via: "rele" }))!;
        const r = await ejecutarOrdenMalla(o, mundo({ carriles: ["auto", "lan-tcp"] }));
        expect(r).toMatchObject({ ok: false, motivo: "carril-no-disponible", via: "rele" });
    });
});