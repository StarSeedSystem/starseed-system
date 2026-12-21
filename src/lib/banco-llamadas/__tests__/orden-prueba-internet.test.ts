/**
 * LAB1220D · orden `prueba-internet`: una neurona sin internet pide una URL de prueba (lista cerrada) por la puerta
 * de otra neurona, directa o en cadena (`relevo`). Puro: la E/S real va simulada por `MundoMalla`.
 */
import { describe, it, expect } from "vitest";
import { leerOrdenMalla, ejecutarOrdenMalla, lineaFinMalla, type MundoMalla, type OrdenMalla, type RespuestaInternetMalla } from "../ordenes-malla";
import { URLS_PRUEBA_INTERNET, RECURSOS_PRUEBA_INTERNET, urlDeRecurso } from "@/lib/malla/puerta/prueba-internet";

const MAC = "62d50afc-0000-4000-8000-000000000001";
const BOX = "9a543488-0000-4000-8000-000000000002";
const BOARD = "e0b9faf2-0000-4000-8000-000000000003";
const AJENA = "deadbeef-0000-4000-8000-000000000009";
const T0 = Date.parse("2026-12-21T00:00:00Z");

function orden(extra: Record<string, unknown> = {}) {
    return { v: 1, tipo: "prueba-internet", id: "i-001", origen: "conductor", puerta: BOX, caduca_ms: T0 + 300_000, ...extra };
}

type Peticion = { puerta: string; url: string; relevo?: string; via?: string };

function mundo(o: { respuesta?: Partial<RespuestaInternetMalla>; cuentas?: Record<string, boolean | null>; carriles?: string[]; sinInternet?: boolean } = {}) {
    const pedidas: Peticion[] = [];
    const carriles = new Set(o.carriles ?? ["auto", "lan-tcp", "ble-gatt", "wifi-direct"]);
    const m: MundoMalla = {
        carrilDisponible: (via) => carriles.has(via),
        enviarMensaje: async () => ({ ok: true, acuse: true, via: "lan-tcp", ms: 1 }),
        enviarArchivo: async () => ({ ok: true, huellaOrigen: "", huellaDestino: "", via: "lan-tcp", kbps: 1 }),
        hacerLlamada: async () => ({ ok: true, medio: "webrtc", audio: true, video: true, reanudacionMs: 0 }),
        mismaCuenta: async (n) => (o.cuentas && n in o.cuentas ? o.cuentas[n] : true),
        ...(o.sinInternet
            ? {}
            : {
                  pedirInternet: async (puerta: string, url: string, opc: { relevo?: string; via?: string }) => {
                      pedidas.push({ puerta, url, ...opc });
                      return { ok: true, estadoHttp: 200, bytes: 19288, msPrimerByte: 120, msTotal: 400, via: opc.via ?? "lan-tcp", ruta: { puerta, relevo: opc.relevo ?? null }, ...o.respuesta };
                  },
              }),
    };
    return { m, pedidas };
}

describe("leerOrdenMalla · prueba-internet", () => {
    it("acepta la orden mínima: puerta obligatoria, destino = puerta, URL por defecto de la lista cerrada", () => {
        const o = leerOrdenMalla(orden()) as Extract<OrdenMalla, { tipo: "prueba-internet" }>;
        expect(o).not.toBeNull();
        expect(o.tipo).toBe("prueba-internet");
        expect(o.puerta).toBe(BOX);
        expect(o.destino).toBe(BOX);
        expect(URLS_PRUEBA_INTERNET).toContain(o.url);
        expect(o.relevo).toBeUndefined();
    });

    it("bytes elige el recurso más pequeño de la lista con al menos ese tamaño", () => {
        const o = leerOrdenMalla(orden({ bytes: 10_000 })) as Extract<OrdenMalla, { tipo: "prueba-internet" }>;
        const r = RECURSOS_PRUEBA_INTERNET.filter((x) => x.bytes !== null && x.bytes >= 10_000).sort((a, b) => a.bytes! - b.bytes!)[0];
        expect(o.url).toBe(urlDeRecurso(r));
        expect(o.bytes).toBe(r.bytes);
    });

    it("acepta relevo y via de la lista de carriles de la puerta (BLE, Wi‑Fi directo, LAN, auto)", () => {
        for (const via of ["auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware"]) {
            expect(leerOrdenMalla(orden({ relevo: BOARD, via })), via).not.toBeNull();
        }
    });

    it("URL fuera de la lista cerrada → orden rechazada (no es un proxy abierto)", () => {
        expect(leerOrdenMalla(orden({ url: "https://example.com/" }))).toBeNull();
        expect(leerOrdenMalla(orden({ url: "https://starseed-os.vercel.app/api/secreto" }))).toBeNull();
        expect(leerOrdenMalla(orden({ url: "http://starseed-os.vercel.app/version.json" }))).toBeNull();
        expect(leerOrdenMalla(orden({ url: 42 }))).toBeNull();
        // una URL de la lista sí vale
        expect(leerOrdenMalla(orden({ url: URLS_PRUEBA_INTERNET[0] }))).not.toBeNull();
    });

    it("orden malformada → rechazada", () => {
        expect(leerOrdenMalla(orden({ puerta: undefined }))).toBeNull(); // sin puerta
        expect(leerOrdenMalla(orden({ puerta: "maggabox" }))).toBeNull(); // puerta que no es UUID ni huella
        expect(leerOrdenMalla(orden({ relevo: "corto" }))).toBeNull();
        expect(leerOrdenMalla(orden({ relevo: BOX }))).toBeNull(); // relevo = puerta
        expect(leerOrdenMalla(orden({ destino: BOARD }))).toBeNull(); // destino distinto de la puerta
        expect(leerOrdenMalla(orden({ via: "cuenta" }))).toBeNull(); // el túnel no va por el relé del servidor
        expect(leerOrdenMalla(orden({ via: "rele" }))).toBeNull();
        expect(leerOrdenMalla(orden({ bytes: 0 }))).toBeNull();
        expect(leerOrdenMalla(orden({ bytes: 1.5 }))).toBeNull();
        expect(leerOrdenMalla(orden({ bytes: 50_000_000 }))).toBeNull(); // más que el mayor recurso de la lista
        expect(leerOrdenMalla(orden({ bytes: 3000, url: URLS_PRUEBA_INTERNET[0] }))).toBeNull(); // las dos a la vez: ambiguo
        expect(leerOrdenMalla(orden({ caduca_ms: "pronto" }))).toBeNull();
        expect(leerOrdenMalla(orden({ id: "con espacio" }))).toBeNull();
        expect(leerOrdenMalla(orden({ v: 2 }))).toBeNull();
    });
});

describe("ejecutarOrdenMalla · prueba-internet", () => {
    it("directa ok: mide caudal, latencias y bytes; la línea lleva kbps= ms= bytes= puerta= relevo=", async () => {
        const o = leerOrdenMalla(orden({ bytes: 19288, via: "lan-tcp" }))!;
        const { m, pedidas } = mundo();
        const r = await ejecutarOrdenMalla(o, m);
        expect(r).toMatchObject({ ok: true, motivo: "ok", via: "lan-tcp", bytes: 19288, ms: 400, msPrimerByte: 120 });
        expect(r.kbps).toBe(Math.round((19288 * 8) / 400));
        expect(pedidas).toEqual([{ puerta: BOX, url: (o as Extract<OrdenMalla, { tipo: "prueba-internet" }>).url, via: "lan-tcp" }]);
        const linea = lineaFinMalla(o, r);
        expect(linea).toBe(`prueba-fin id=i-001 resultado=ok motivo=ok destino=9a543488 dur=0 via=lan-tcp kbps=386 ms=400 ms_primer_byte=120 bytes=19288 puerta=9a543488 relevo=ninguno`);
    });

    it("en cadena ok: A sin internet → B relevo → C con internet; la ruta medida debe coincidir", async () => {
        const o = leerOrdenMalla(orden({ relevo: BOARD }))!;
        const { m, pedidas } = mundo({ respuesta: { bytes: 512, estadoHttp: 200 } });
        const r = await ejecutarOrdenMalla(o, m);
        expect(r.ok).toBe(true);
        expect(pedidas[0]).toMatchObject({ puerta: BOX, relevo: BOARD });
        expect(lineaFinMalla(o, r)).toContain("puerta=9a543488 relevo=e0b9faf2");
    });

    it("en cadena pero la malla fue directa → fallo ruta-distinta (no se da por buena)", async () => {
        const o = leerOrdenMalla(orden({ relevo: BOARD }))!;
        const { m } = mundo({ respuesta: { bytes: 512, ruta: { puerta: BOX, relevo: null } } });
        expect(await ejecutarOrdenMalla(o, m)).toMatchObject({ ok: false, motivo: "ruta-distinta" });
    });

    it("política denegada en la puerta o en el relevo → fallo politica-denegada", async () => {
        for (const crudo of ["apagada", "revocada", "otra-cuenta", "rele-no-permitido", "puerto-no-permitido", "desactivado"]) {
            const o = leerOrdenMalla(orden())!;
            const { m } = mundo({ respuesta: { ok: false, motivo: crudo, bytes: null, msPrimerByte: null, msTotal: null, ruta: null } });
            const r = await ejecutarOrdenMalla(o, m);
            expect(r, crudo).toMatchObject({ ok: false, motivo: "politica-denegada", detalle: crudo });
            const linea = lineaFinMalla(o, r);
            expect(linea).toContain("resultado=fallo motivo=politica-denegada");
            expect(linea).toContain("kbps=sin-medir ms=sin-medir ms_primer_byte=sin-medir bytes=sin-medir");
        }
    });

    it("cupo agotado (cuota diaria, tope de datos móviles o ración del modo banco) → fallo cupo-agotado", async () => {
        for (const crudo of ["cuota", "tope-movil", "banco"]) {
            const o = leerOrdenMalla(orden())!;
            const { m } = mundo({ respuesta: { ok: false, motivo: crudo, bytes: null, msPrimerByte: null, msTotal: null, ruta: null } });
            expect(await ejecutarOrdenMalla(o, m), crudo).toMatchObject({ ok: false, motivo: "cupo-agotado", detalle: crudo });
        }
    });

    it("puerta de otra cuenta → rechazada antes de pedir nada", async () => {
        const o = leerOrdenMalla(orden({ puerta: AJENA }))!;
        const { m, pedidas } = mundo({ cuentas: { [AJENA]: false } });
        const r = await ejecutarOrdenMalla(o, m);
        expect(r).toMatchObject({ ok: false, motivo: "puerta-otra-cuenta" });
        expect(pedidas).toEqual([]);
    });

    it("relevo de otra cuenta, o cuenta sin probar → rechazada", async () => {
        const o = leerOrdenMalla(orden({ relevo: AJENA }))!;
        const a = mundo({ cuentas: { [AJENA]: false } });
        expect(await ejecutarOrdenMalla(o, a.m)).toMatchObject({ ok: false, motivo: "relevo-otra-cuenta" });
        const b = mundo({ cuentas: { [BOX]: null } });
        expect(await ejecutarOrdenMalla(leerOrdenMalla(orden())!, b.m)).toMatchObject({ ok: false, motivo: "cuenta-sin-probar" });
        expect(a.pedidas).toEqual([]);
        expect(b.pedidas).toEqual([]);
        // sin forma de comprobar la cuenta (mundo antiguo sin `mismaCuenta`) tampoco se pide nada
        const { mismaCuenta: _sin, ...viejo } = mundo().m;
        expect(await ejecutarOrdenMalla(leerOrdenMalla(orden())!, viejo as MundoMalla)).toMatchObject({ ok: false, motivo: "cuenta-sin-probar" });
    });

    it("sin túnel de puerta en este aparato → fallo puerta-sin-tunel (nunca un ok fingido)", async () => {
        const o = leerOrdenMalla(orden())!;
        const { m } = mundo({ sinInternet: true });
        expect(await ejecutarOrdenMalla(o, m)).toMatchObject({ ok: false, motivo: "puerta-sin-tunel" });
    });

    it("carril pedido no disponible → carril-no-disponible; carril distinto del pedido → carril-distinto", async () => {
        const o = leerOrdenMalla(orden({ via: "ble-l2cap" }))!;
        expect(await ejecutarOrdenMalla(o, mundo().m)).toMatchObject({ ok: false, motivo: "carril-no-disponible" });
        const o2 = leerOrdenMalla(orden({ via: "ble-gatt" }))!;
        expect(await ejecutarOrdenMalla(o2, mundo({ respuesta: { via: "lan-tcp" } }).m)).toMatchObject({ ok: false, motivo: "carril-distinto" });
    });

    it("tamaño distinto del conocido o estado HTTP distinto de 200 → fallo", async () => {
        const o = leerOrdenMalla(orden({ bytes: 19288 }))!;
        expect(await ejecutarOrdenMalla(o, mundo({ respuesta: { bytes: 100 } }).m)).toMatchObject({ ok: false, motivo: "bytes-distintos" });
        expect(await ejecutarOrdenMalla(o, mundo({ respuesta: { estadoHttp: 404 } }).m)).toMatchObject({ ok: false, motivo: "http-404" });
    });

    it("una petición que se cuelga se corta con tiempo-agotado", async () => {
        const o = leerOrdenMalla(orden())!;
        const { m } = mundo();
        const colgado: MundoMalla = { ...m, pedirInternet: () => new Promise(() => undefined) };
        expect(await ejecutarOrdenMalla(o, colgado, { topeInternetMs: 20 })).toMatchObject({ ok: false, motivo: "tiempo-agotado" });
    });

    it("las órdenes de siempre siguen igual (sin campos nuevos en su línea)", async () => {
        const o = leerOrdenMalla({ v: 1, tipo: "prueba-mensaje", id: "m-1", origen: "x", destino: MAC, caduca_ms: T0 })!;
        const r = await ejecutarOrdenMalla(o, mundo().m);
        expect(lineaFinMalla(o, r)).toBe(`prueba-fin id=m-1 resultado=ok motivo=ok destino=62d50afc dur=0 via=lan-tcp ms=1`);
    });
});
