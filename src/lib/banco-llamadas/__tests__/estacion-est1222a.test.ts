/**
 * EST1222A · prueba de estación en vivo del banco y orden «sintonizar-estacion» del control entre neuronas.
 */
import { describe, expect, it } from "vitest";
import { ejecutarOrdenMalla, leerOrdenMalla, lineaFinMalla, type MundoMalla, type OrdenMalla } from "../ordenes-malla";
import { ESPERA_ANFITRION_MS, estacionDeBanco, resumenCanales, type IoEstacionBanco } from "../estacion-banco";
import { fotoEstacionRemota, validarArgsSintonizarEstacion, validarEnlaceEstacion } from "@/lib/control-remoto/sintonizar-estacion";
import { ACCIONES } from "@/lib/control-remoto/niveles";

const MAC = "62d50afc-6354-414c-9835-028f525b9d4a";
const PHONE = "2f497ab2-7abc-4e2e-9b94-ff3337e6984b";
const TAB = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7";
const ID = "AbCdEfGhIjKlMnOpQrStUv";
const PRIV = `/estaciones/vivo/${ID}#f=ZmljaGE&k=dG9rZW4tc2VjcmV0bw`;
const PUB = `/estaciones/vivo/${ID}?f=ZmljaGE`;

describe("EST1222A · sintonizar-estacion: el enlace que se admite", () => {
    it("privada con f y k, y pública con ?f=", () => {
        expect(validarEnlaceEstacion(PRIV)).toEqual({ href: PRIV, id: ID, privada: true });
        expect(validarEnlaceEstacion(PUB)).toEqual({ href: PUB, id: ID, privada: false });
    });
    it("rechaza la llave de control, claves desconocidas (también «n» hasta ES-04), otra ruta y URLs externas", () => {
        expect(validarEnlaceEstacion(`${PRIV}&c=bGxhdmU`)).toBeNull();
        expect(validarEnlaceEstacion(`${PRIV}&n=bm9kbw`)).toBeNull();
        expect(validarEnlaceEstacion(`${PUB}#c=bGxhdmU`)).toBeNull();
        expect(validarEnlaceEstacion(`/estaciones/vivo/${ID}#f=ZmljaGE`)).toBeNull(); // privada sin token
        expect(validarEnlaceEstacion(`/memorias/${ID}?f=ZmljaGE`)).toBeNull();
        expect(validarEnlaceEstacion(`https://malo.example/estaciones/vivo/${ID}?f=x`)).toBeNull();
        expect(validarEnlaceEstacion(`/estaciones/vivo/corto?f=x`)).toBeNull();
        expect(validarEnlaceEstacion(`${PUB}&otra=x`)).toBeNull();
        expect(validarEnlaceEstacion(`/estaciones/vivo/${ID}#f=<script>&k=x`)).toBeNull();
    });
    it("la orden está en la lista cerrada: sintonizar y salir piden «controlar», leer «ver»", () => {
        expect(ACCIONES["sintonizar-estacion"].nivel).toBe("controlar");
        expect(ACCIONES["salir-estacion"].nivel).toBe("controlar");
        expect(ACCIONES["leer-estacion"].nivel).toBe("ver");
        expect(validarArgsSintonizarEstacion({ enlace: PRIV })).toEqual({ enlace: PRIV });
        expect(validarArgsSintonizarEstacion({ enlace: PRIV, otra: 1 })).toBeNull();
    });
    it("la foto que contesta no lleva el enlace ni el token", () => {
        const f = fotoEstacionRemota({ ficha: { v: 1, id: ID, fuente: "audiomorphic", titulo: "x", enlace: "", pk: "", privada: true, params: { tipo: "audiomorphic", visual: {} }, creada: 0 }, canales: [{ tipo: "internet", etiqueta: "x", abierto: true }], oyentes: 2, anfitrionVisto: 5, descartados: 0 } as unknown as import("@/lib/estaciones/sesion-en-vivo").FotoSesion);
        expect(JSON.stringify(f)).not.toContain("k=");
        expect(f).toMatchObject({ sintonizada: true, anfitrionVisto: true, oyentes: 2 });
        expect(fotoEstacionRemota(null)).toEqual({ sintonizada: false });
    });
});

describe("EST1222A · la orden prueba-estacion", () => {
    const base = { v: 1, tipo: "prueba-estacion", id: "ES-01-x", origen: MAC, destino: PHONE, caduca_ms: 9e15, duracion_ms: 60_000 };
    it("acepta destino y grupo; rechaza carril, testigo y duración fuera de rango", () => {
        const o = leerOrdenMalla({ ...base, grupo: [TAB] });
        expect(o && o.tipo === "prueba-estacion" ? o.grupo : null).toEqual([TAB]);
        expect(leerOrdenMalla({ ...base, via: "lan-tcp" })).toBeNull();
        expect(leerOrdenMalla({ ...base, testigo: true })).toBeNull();
        expect(leerOrdenMalla({ ...base, duracion_ms: 1000 })).toBeNull();
    });
    it("verde si todas oyeron; la línea dice oyeron, oyentes y canales", async () => {
        const o = leerOrdenMalla({ ...base, grupo: [TAB] }) as OrdenMalla;
        const m = {
            carrilDisponible: () => true,
            hacerEstacion: async (d: string[]) => ({ ok: true, oyeron: d.length, oyentes: 2, canales: "internet:2,local:0,rele:0", faltan: [] }),
        } as unknown as MundoMalla;
        const r = await ejecutarOrdenMalla(o, m);
        expect(r.ok).toBe(true);
        const l = lineaFinMalla(o, r);
        expect(l).toContain("oyeron=2/2");
        expect(l).toContain("canales=internet:2,local:0,rele:0");
    });
    it("sin soporte: «estacion-sin-soporte»", async () => {
        const o = leerOrdenMalla(base) as OrdenMalla;
        const r = await ejecutarOrdenMalla(o, { carrilDisponible: () => true } as unknown as MundoMalla);
        expect(r.motivo).toBe("estacion-sin-soporte");
    });
});

function io(opc: { oye?: (n: string, t: number) => boolean; rechaza?: string; sinCrear?: boolean } = {}) {
    let t = 0;
    const ordenes: string[] = [];
    const lineas: string[] = [];
    let salio = false;
    const x: IoEstacionBanco & { ordenes: string[]; lineas: string[]; salio: () => boolean } = {
        ordenes,
        lineas,
        salio: () => salio,
        crear: async () => (opc.sinCrear ? { ok: false, motivo: "WebCrypto no" } : { ok: true, enlace: PRIV }),
        orden: async (n, nombre) => {
            ordenes.push(`${nombre}:${n.slice(0, 4)}`);
            if (nombre === "sintonizar-estacion" && n === opc.rechaza) return { ok: false, motivo: "rechazada" };
            if (nombre === "salir-estacion") return { ok: true };
            const visto = opc.oye ? opc.oye(n, t) : t >= 4000;
            return { ok: true, resultado: { sintonizada: true, anfitrionVisto: visto, canales: [{ tipo: "internet", abierto: true }, { tipo: "local", abierto: false }] } };
        },
        miFoto: async () => ({ oyentes: 2, canales: [] }),
        salir: async () => {
            salio = true;
        },
        ahora: () => t,
        dormir: async (ms) => {
            t += ms;
        },
        anotar: (d) => lineas.push(d),
    };
    return x;
}

describe("EST1222A · la estación en la Mac", () => {
    it("las dos oyen al anfitrión: ok, canales por tipo, y al final salen todas", async () => {
        const x = io();
        const r = await estacionDeBanco(x, [PHONE, TAB], 60_000);
        expect(r).toMatchObject({ ok: true, oyeron: 2, oyentes: 2, canales: "internet:2,local:0,rele:0", faltan: [] });
        expect(x.ordenes.filter((o) => o.startsWith("salir")).length).toBe(2);
        expect(x.salio()).toBe(true);
        expect(x.lineas.join(" ")).not.toContain("k=");
    });
    it("una rechaza sintonizar: falta ella", async () => {
        const r = await estacionDeBanco(io({ rechaza: TAB }), [PHONE, TAB], 30_000);
        expect(r.ok).toBe(false);
        expect(r.faltan).toEqual([TAB]);
        expect(r.motivo).toBe("faltan-1");
    });
    it("nadie oye al anfitrión en la espera: «nadie-oye», sin pasar de ESPERA_ANFITRION_MS esperando", async () => {
        const x = io({ oye: () => false });
        const r = await estacionDeBanco(x, [PHONE], 10_000);
        expect(r.motivo).toBe("nadie-oye");
        expect(x.ahora()).toBeLessThanOrEqual(ESPERA_ANFITRION_MS + 2_000);
    });
    it("no se pudo crear: «sin-estacion:…» y no se manda nada a las neuronas", async () => {
        const x = io({ sinCrear: true });
        const r = await estacionDeBanco(x, [PHONE], 10_000);
        expect(r.motivo).toBe("sin-estacion:webcrypto-no");
        expect(x.ordenes).toEqual([]);
    });
    it("resumenCanales cuenta solo los abiertos", () => {
        expect(resumenCanales([{ sintonizada: true, canales: [{ tipo: "rele", abierto: true }, { tipo: "local", abierto: false }] }])).toBe("internet:0,local:0,rele:1");
    });
});
