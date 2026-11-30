/**
 * CTL1129R · el motivo del rechazo llega al aparato que pidió controlar.
 *
 * Evidencia (30-11): el aparato controlado contestaba «no-autorizado», pero la respuesta no tenía
 * destino cuando quien pedía aún no estaba aceptado; el controlador esperaba hasta agotar el plazo
 * y le decía a la persona «sin-respuesta». Aquí se prueba el camino de vuelta y que un rechazo
 * terminal termina la espera al instante.
 */

import { describe, it, expect } from "vitest";
import type { RespuestaOrden } from "../orden";
import { BuzonRespuestas, destinoDeRespuesta, pasoDePresentacion } from "../canal";

const NONCE = "nonce-de-prueba-1129";
const NEURONA = "aaaa0000-0000-4000-8000-000000000001";

describe("CTL1129R · destino de la respuesta", () => {
    it("un «abrir-sesion» de un aparato aún no aceptado contesta por el aparato del que vino", () => {
        expect(destinoDeRespuesta("abrir-sesion", {}, null, { syncDeviceId: "sync-telefono" })).toEqual({
            syncDeviceId: "sync-telefono",
        });
    });

    it("«presentarse» se contesta a la neurona que declaró en la orden, aunque no haya controlador aceptado", () => {
        expect(destinoDeRespuesta("presentarse", { neurona: NEURONA }, null, null)).toEqual({ neuronDeviceId: NEURONA });
    });

    it("un controlador aceptado manda: la respuesta va a SU neurona, no a lo que diga el sobre", () => {
        expect(destinoDeRespuesta("abrir-sesion", { neurona: "otra" }, { neurona: "aceptada" }, { syncDeviceId: "s" })).toEqual({
            neuronDeviceId: "aceptada",
        });
    });

    it("«llamar» no confunde la neurona LLAMADA con la que manda", () => {
        expect(destinoDeRespuesta("llamar", { neurona: "la-llamada" }, null, { syncDeviceId: "sync-controlador" })).toEqual({
            syncDeviceId: "sync-controlador",
        });
    });

    it("sin ningún destino no se puede contestar", () => {
        expect(destinoDeRespuesta("abrir-sesion", {}, null, null)).toBeNull();
    });
});

describe("CTL1129R · el controlador termina en cuanto llega el rechazo", () => {
    it("una respuesta «no-autorizado» entregada resuelve la espera con ese motivo en menos de 2 s", async () => {
        const buzon = new BuzonRespuestas();
        const t0 = Date.now();
        const recibida = new Promise<RespuestaOrden>((resolver) => buzon.registrar(NONCE, new Uint8Array(32), resolver));
        expect(buzon.clave(NONCE)).toBeInstanceOf(Uint8Array);
        expect(buzon.entregar(NONCE, { tipo: "respuesta", nonce: NONCE, ok: false, motivo: "no-autorizado" })).toBe(true);
        await expect(recibida).resolves.toMatchObject({ ok: false, motivo: "no-autorizado" });
        expect(Date.now() - t0).toBeLessThan(2000);
    });

    it("un nonce vencido o ya entregado no resuelve dos veces", () => {
        const buzon = new BuzonRespuestas();
        let veces = 0;
        buzon.registrar(NONCE, new Uint8Array(32), () => {
            veces += 1;
        });
        const rechazo: RespuestaOrden = { tipo: "respuesta", nonce: NONCE, ok: false, motivo: "no-autorizado" };
        expect(buzon.entregar(NONCE, rechazo)).toBe(true);
        expect(buzon.entregar(NONCE, rechazo)).toBe(false);
        expect(buzon.olvidar(NONCE)).toBe(false);
        expect(veces).toBe(1);
    });
});

describe("CTL1129R · sin clave propia se crea una vez y se reintenta", () => {
    it("sin clave la primera vez pide crearla; después, si sigue faltando, se dice «sin-aparato»", () => {
        expect(pasoDePresentacion(null, false)).toBe("crear-y-presentar");
        expect(pasoDePresentacion(null, true)).toBe("sin-aparato");
        expect(pasoDePresentacion("spki", false)).toBe("presentar");
    });
});
