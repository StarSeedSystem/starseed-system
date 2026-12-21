/**
 * LAB1220F · firma de la orden universal por la cuenta: firma válida, alterada, otra cuenta, clave sin permiso,
 * caducada, repetida y por encima del tope de frecuencia. Claves ECDSA P-256 reales (WebCrypto), sin `vi.mock`.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { b64url, deB64url } from "@/lib/chats-genesis/firma-aparato";
import { leerOrdenUniversal, type OrdenUniversal } from "../orden-universal";
import {
    firmarOrdenUniversal,
    firmarResultadoUniversal,
    verificarResultadoUniversal,
    VerificadorOrdenUniversal,
    ACCION_ORDEN_UNIVERSAL,
    type ClaveConocida,
} from "../orden-universal-firma";
import { BOARD, CUENTA, MAC, OTRA_CUENTA, crearAparatoPrueba, nonceDePrueba, ordenCruda, type AparatoPrueba } from "./ayudas-orden-universal";

const T0 = Date.parse("2026-12-21T00:00:00Z");
const subtle = globalThis.crypto.subtle;

let board: AparatoPrueba;
let mac: AparatoPrueba;
let intruso: AparatoPrueba;
let deOtraCuenta: AparatoPrueba;

beforeAll(async () => {
    board = await crearAparatoPrueba(CUENTA, BOARD);
    mac = await crearAparatoPrueba(CUENTA, MAC);
    intruso = await crearAparatoPrueba(CUENTA, BOARD); // misma cuenta, pero el dueño de la Mac no le dio permiso
    deOtraCuenta = await crearAparatoPrueba(OTRA_CUENTA, BOARD);
});

function orden(extra: Record<string, unknown> = {}, t = T0): OrdenUniversal {
    const r = leerOrdenUniversal(ordenCruda(t, extra), { ahora: t });
    if (!r.ok) throw new Error(r.motivo);
    return r.orden;
}

function verificador(o: { ahora?: () => number; claves?: ClaveConocida[]; cuenta?: string; porMinuto?: number; memoria?: number } = {}) {
    return new VerificadorOrdenUniversal(
        { subtle, ahora: o.ahora ?? (() => T0), yo: () => MAC, cuentaPropia: () => o.cuenta ?? CUENTA, claves: () => o.claves ?? [board.clave, mac.clave] },
        { porMinuto: o.porMinuto ?? 6, porHora: 60, memoria: o.memoria ?? 1024 },
    );
}

describe("LAB1220F · firmar y verificar la orden universal", () => {
    it("firma válida de un aparato de la cuenta con permiso → ok", async () => {
        const u = orden();
        const sobre = await firmarOrdenUniversal(board.firmar, CUENTA, u, T0, nonceDePrueba());
        const r = await verificador().verificar(sobre);
        expect(r.ok).toBe(true);
        if (r.ok) {
            expect(r.orden).toEqual(u);
            expect(r.de.neurona).toBe(BOARD);
        }
    });

    it("firma alterada (un byte de la carga cambiado) → rechazada «firma»", async () => {
        const sobre = await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba());
        const bytes = deB64url(sobre.carga);
        const texto = new TextDecoder().decode(bytes).replace('"bytes"', '"bytes"').replace('"latenciaMaxMs":800', '"latenciaMaxMs":900');
        const r = await verificador().verificar({ ...sobre, carga: b64url(new TextEncoder().encode(texto)) });
        expect(r).toMatchObject({ ok: false, motivo: "firma" });
    });

    it("de otra cuenta → rechazada «otra-cuenta» (nunca se ejecuta)", async () => {
        const sobre = await firmarOrdenUniversal(deOtraCuenta.firmar, OTRA_CUENTA, orden(), T0, nonceDePrueba());
        const r = await verificador({ claves: [board.clave, deOtraCuenta.clave] }).verificar(sobre);
        expect(r).toMatchObject({ ok: false, motivo: "otra-cuenta" });
    });

    it("clave registrada con otra cuenta aunque la carga diga la mía → «otra-cuenta»", async () => {
        const sobre = await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba());
        const r = await verificador({ claves: [{ ...board.clave, cuenta: OTRA_CUENTA }] }).verificar(sobre);
        expect(r).toMatchObject({ ok: false, motivo: "otra-cuenta" });
    });

    it("de un aparato de la cuenta SIN permiso → «clave-desconocida»", async () => {
        const sobre = await firmarOrdenUniversal(intruso.firmar, CUENTA, orden(), T0, nonceDePrueba());
        const r = await verificador().verificar(sobre);
        expect(r).toMatchObject({ ok: false, motivo: "clave-desconocida" });
    });

    it("caducada al llegar → «caducada»", async () => {
        const sobre = await firmarOrdenUniversal(board.firmar, CUENTA, orden({ caduca: new Date(T0 + 60_000).toISOString() }), T0, nonceDePrueba());
        const r = await verificador({ ahora: () => T0 + 61_000 }).verificar(sobre);
        expect(r).toMatchObject({ ok: false, motivo: "caducada" });
    });

    it("dirigida a otra neurona → «no-es-para-mi»", async () => {
        const sobre = await firmarOrdenUniversal(board.firmar, CUENTA, orden({ origen: BOARD, destino: MAC }), T0, nonceDePrueba());
        const r = await verificador().verificar(sobre);
        expect(r).toMatchObject({ ok: false, motivo: "no-es-para-mi" });
    });

    it("repetida (mismo id) → «repetida», aunque venga con otro nonce y otra firma", async () => {
        const u = orden();
        const v = verificador();
        expect((await v.verificar(await firmarOrdenUniversal(board.firmar, CUENTA, u, T0, nonceDePrueba()))).ok).toBe(true);
        const r = await v.verificar(await firmarOrdenUniversal(board.firmar, CUENTA, u, T0, nonceDePrueba()));
        expect(r).toMatchObject({ ok: false, motivo: "repetida" });
    });

    it("por encima del tope de frecuencia del origen → «frecuencia»; otro aparato sigue pudiendo", async () => {
        const v = verificador({ porMinuto: 3 });
        for (let i = 0; i < 3; i++) expect((await v.verificar(await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba()))).ok).toBe(true);
        expect(await v.verificar(await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba()))).toMatchObject({ ok: false, motivo: "frecuencia" });
        expect((await v.verificar(await firmarOrdenUniversal(mac.firmar, CUENTA, orden(), T0, nonceDePrueba()))).ok).toBe(true);
    });

    it("la memoria anti-repetición es acotada: llena de órdenes vivas rechaza «memoria-llena» en vez de olvidar", async () => {
        const v = verificador({ memoria: 2, porMinuto: 10 });
        expect((await v.verificar(await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba()))).ok).toBe(true);
        expect((await v.verificar(await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba()))).ok).toBe(true);
        expect(await v.verificar(await firmarOrdenUniversal(board.firmar, CUENTA, orden(), T0, nonceDePrueba()))).toMatchObject({ ok: false, motivo: "memoria-llena" });
    });

    it("un sobre de control normal (otra acción) no vale como orden universal", async () => {
        const sobre = await board.firmar(
            (b) => ({ aud: "starseed.control-neuronas.v1", v: 1, de: b.de, cuenta: b.cuenta, para: MAC, nivel: "ver", sesion: null, seq: b.seq, nonce: nonceDePrueba(), t: new Date(T0).toISOString(), caduca: new Date(T0 + 60_000).toISOString(), accion: { nombre: "leer-estado", args: {} } }),
            { cuenta: CUENTA },
        );
        expect(await verificador().verificar(sobre)).toMatchObject({ ok: false, motivo: "no-es-orden-universal" });
        expect(ACCION_ORDEN_UNIVERSAL).toBe("orden-universal");
    });

    it("el resultado vuelve firmado por el ejecutor y solo vale si lo firma la neurona que ejecutó", async () => {
        const u = orden();
        const nonce = nonceDePrueba();
        const veredicto = { id: u.id, estado: "ok" as const, verde: true, motivo: "ok", criterios: [] };
        const sobre = await firmarResultadoUniversal(mac.firmar, CUENTA, { para: BOARD, ordenId: u.id, nonceOrden: nonce, veredicto, resultado: { ok: true, motivo: "ok", durS: 0.04, ms: 40 } }, T0, nonceDePrueba());
        const deps = { subtle, ahora: () => T0, yo: () => BOARD, cuentaPropia: () => CUENTA, claves: () => [board.clave, mac.clave] };
        const ok = await verificarResultadoUniversal(sobre, deps, { ordenId: u.id, nonceOrden: nonce, ejecutor: MAC });
        expect(ok).toMatchObject({ ok: true, veredicto: { estado: "ok" }, resultado: { ms: 40 } });
        const otro = await verificarResultadoUniversal(sobre, deps, { ordenId: u.id, nonceOrden: nonce, ejecutor: BOARD });
        expect(otro).toMatchObject({ ok: false, motivo: "no-es-el-ejecutor" });
        const cambiado = await verificarResultadoUniversal(sobre, deps, { ordenId: u.id, nonceOrden: "otro-nonce-de-prueba-0001", ejecutor: MAC });
        expect(cambiado).toMatchObject({ ok: false, motivo: "no-es-la-orden" });
    });
});
