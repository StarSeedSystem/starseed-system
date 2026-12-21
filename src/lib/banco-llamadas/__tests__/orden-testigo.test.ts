/**
 * LAB1220E · el bloque «testigo» en las órdenes del banco y el criterio `fragmentosVerificados` de la orden universal.
 * La última prueba corre la orden universal sobre un relevo REAL (A → B → C, cifrado real) con testigo en B y en C.
 */
import { afterEach, describe, expect, it } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla, lineaFinMalla, type MundoMalla, type OrdenMalla, type ResultadoMalla } from "../ordenes-malla";
import { aOrdenMalla, ejecutarOrdenUniversal, evaluarCriterios, leerOrdenUniversal, type OrdenUniversal } from "../orden-universal";
import { comprobarTestigos, crearTestigo, type BloqueTestigo } from "@/lib/malla/testigo-trozos";
import { RedPrueba, sobreDe } from "@/lib/malla/__tests__/ayudas-relevo";

const T0 = Date.now();
const MAC = "62d50afc-0000-4000-8000-000000000001";
const PHONE = "2f497ab2-0000-4000-8000-000000000004";

const bloque = (p: Partial<BloqueTestigo>): BloqueTestigo => ({ estado: "ok", motivo: "ok", porTramo: [], trozos: 4, duplicados: 0, perdidos: 0, claro: 0, relevoSinClave: true, ...p });

function ordenBanco(extra: Record<string, unknown> = {}): OrdenMalla {
    const o = leerOrdenMalla({ v: 1, tipo: "prueba-mensaje", id: "LAB-E-1", origen: "mac", destino: PHONE, caduca_ms: T0 + 600_000, testigo: true, ...extra });
    if (!o) throw new Error("orden no válida");
    return o;
}

function mundo(b: BloqueTestigo | null, armados: string[] = []): MundoMalla {
    return {
        carrilDisponible: () => true,
        enviarMensaje: async () => ({ ok: true, acuse: true, via: "rele", ms: 120 }),
        enviarArchivo: async () => ({ ok: true, huellaOrigen: "a".repeat(64), huellaDestino: "a".repeat(64), via: "rele", kbps: 800 }),
        hacerLlamada: async () => ({ ok: true, medio: "webrtc", audio: true, video: true, reanudacionMs: 0 }),
        armarTestigo: (x) => {
            armados.push(x.orden);
            return true;
        },
        informeTestigo: async () => b,
    };
}

describe("LAB1220E · orden del banco con testigo", () => {
    it("`testigo` solo acepta true", () => {
        expect(leerOrdenMalla({ v: 1, tipo: "prueba-mensaje", id: "x", origen: "mac", destino: PHONE, caduca_ms: T0 + 1000, testigo: "si" })).toBeNull();
        expect(ordenBanco().testigo).toBe(true);
    });

    it("arma el testigo con el id de la orden ANTES de enviar y pone el bloque en el resultado y en la línea final", async () => {
        const armados: string[] = [];
        const r = await ejecutarOrdenMalla(ordenBanco(), mundo(bloque({ trozos: 7, duplicados: 1 }), armados));
        expect(armados).toEqual(["LAB-E-1"]);
        expect(r.ok).toBe(true);
        expect(r.testigo).toMatchObject({ estado: "ok", trozos: 7 });
        expect(lineaFinMalla(ordenBanco(), r)).toContain("testigo=ok trozos=7 dup=1 perdidos=0 claro=0 relevo-sin-clave=si");
    });

    it("un testigo en fallo (en claro) tumba la orden con su motivo", async () => {
        const r = await ejecutarOrdenMalla(ordenBanco(), mundo(bloque({ estado: "fallo", motivo: "en-claro", claro: 2 })));
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("testigo-en-claro");
        expect(lineaFinMalla(ordenBanco(), r)).toMatch(/testigo=fallo .*claro=2/);
    });

    it("sin testigos en el mundo: «sin-medir» (nunca un ok inventado)", async () => {
        const m = mundo(null);
        delete m.armarTestigo;
        const r = await ejecutarOrdenMalla(ordenBanco(), m);
        expect(r.testigo).toMatchObject({ estado: "sin-medir", relevoSinClave: "sin medir" });
        expect(lineaFinMalla(ordenBanco(), r)).toContain("testigo=sin-medir");
    });

    it("una orden caducada no enciende ningún testigo", async () => {
        const armados: string[] = [];
        const m = { ...mundo(bloque({}), armados), ahora: () => T0 + 10_000_000 };
        const r = await ejecutarOrdenMalla(ordenBanco(), m);
        expect(r.motivo).toBe("orden-caducada");
        expect(armados).toEqual([]);
    });

    it("sin `testigo` en la orden, nada cambia (ni se arma ni hay bloque)", async () => {
        const armados: string[] = [];
        const o = leerOrdenMalla({ v: 1, tipo: "prueba-mensaje", id: "LAB-E-2", origen: "mac", destino: PHONE, caduca_ms: T0 + 600_000 })!;
        const r = await ejecutarOrdenMalla(o, mundo(bloque({}), armados));
        expect(armados).toEqual([]);
        expect(r.testigo).toBeUndefined();
        expect(lineaFinMalla(o, r)).not.toContain("testigo=");
    });
});

function universal(criterios: Record<string, unknown>, carga: Record<string, unknown> = { tipo: "mensaje" }): OrdenUniversal {
    const r = leerOrdenUniversal(
        { v: 1, id: "LAB-E-U1", firma: "cuenta", caduca: new Date(T0 + 30 * 60_000).toISOString(), origen: MAC, destino: PHONE, carga, criterios },
        { ahora: T0 },
    );
    if (!r.ok) throw new Error(r.motivo);
    return r.orden;
}

describe("LAB1220E · criterio `fragmentosVerificados` de la orden universal", () => {
    it("se valida como booleano y pide el testigo a la orden del banco", () => {
        expect(leerOrdenUniversal({ v: 1, id: "x1", firma: "cuenta", caduca: new Date(T0 + 60_000).toISOString(), origen: MAC, destino: PHONE, carga: { tipo: "mensaje" }, criterios: { fragmentosVerificados: 1 } }, { ahora: T0 })).toMatchObject({ ok: false });
        const t = aOrdenMalla(universal({ fragmentosVerificados: true }));
        expect(t.ok && t.orden.testigo).toBe(true);
    });

    it("sin datos de testigo → «sin-medir», nunca verde; con testigo ok → verde; con fallo → fallo", () => {
        const u = universal({ acuse: true, fragmentosVerificados: true });
        const base: ResultadoMalla = { ok: true, motivo: "ok", durS: 0.1, ms: 100 };
        expect(evaluarCriterios(u, base)).toMatchObject({ estado: "sin-medir", verde: false, motivo: "sin-medir:fragmentosVerificados" });
        expect(evaluarCriterios(u, { ...base, testigo: bloque({ estado: "sin-medir", motivo: "sin-testigo" }) }).verde).toBe(false);
        expect(evaluarCriterios(u, { ...base, testigo: bloque({}) })).toMatchObject({ estado: "ok", verde: true });
        expect(evaluarCriterios(u, { ...base, testigo: bloque({ estado: "fallo", motivo: "trozos-perdidos", perdidos: 1 }) })).toMatchObject({ estado: "fallo", motivo: "criterio:fragmentosVerificados" });
    });
});

let red: RedPrueba | null = null;
afterEach(() => red?.parar());

describe("LAB1220E · orden universal sobre un relevo real A → B → C con testigos", () => {
    it("el mensaje va sellado por B; B no puede abrirlo; C ve la misma huella → criterio verde", async () => {
        red = new RedPrueba();
        const A = await red.neurona("A", "Mac");
        await red.neurona("B", "Tableta");
        await red.neurona("C", "Telefono");
        red.unir("A", "B", "ble");
        red.unir("B", "C", "ble");
        await red.asentar(150);
        const tB = crearTestigo();
        const tC = crearTestigo();
        red.testigos.set("B", tB);
        red.testigos.set("C", tC);
        const m: MundoMalla = {
            carrilDisponible: () => true,
            enviarMensaje: async () => {
                const r = await A.motor.enviarMensaje("C", sobreDe("m-universal-1", "texto privado"), { plazoMs: 8000, esperaAcuseMs: 800 });
                return { ok: r.ok, acuse: r.confirmado, via: "rele", ms: r.ms, ...(r.relevo ? { relevo: r.relevo } : {}) };
            },
            enviarArchivo: async () => ({ ok: false, huellaOrigen: "", huellaDestino: "sin-medir", via: "", kbps: 0 }),
            hacerLlamada: async () => ({ ok: false, medio: "webrtc", audio: false, video: false, reanudacionMs: 0 }),
            armarTestigo: (x) => [tB, tC].every((t) => t.armar({ orden: x.orden, hastaMs: x.hastaMs, privada: x.privada, par: { origen: "A", destino: "C" } })),
            informeTestigo: async (orden) => comprobarTestigos({ privada: true, testigos: [await tB.informe(orden)], destino: await tC.informe(orden) }),
        };
        const { veredicto, resultado } = await ejecutarOrdenUniversal(universal({ acuse: true, fragmentosVerificados: true }), m);
        expect(resultado?.testigo).toMatchObject({ estado: "ok", relevoSinClave: true, claro: 0, perdidos: 0 });
        expect(veredicto).toMatchObject({ estado: "ok", verde: true });
        expect(tB.volcado()).not.toContain("texto privado");
    }, 20_000);
});
