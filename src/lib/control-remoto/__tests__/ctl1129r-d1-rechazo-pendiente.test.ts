/**
 * CTL1129R · el motivo del rechazo tiene por dónde volver al aparato que pidió controlar.
 *
 * Antes, una `abrir-sesion` de un aparato NO aceptado se rechazaba «no-autorizado» pero no dejaba rastro aquí:
 * `canal.ts` no encontraba a qué neurona devolver la respuesta y el controlador acababa en «sin-respuesta».
 * Ahora, si la propia `abrir-sesion` trae su presentación firmada, el aparato queda PENDIENTE (nunca aceptado).
 */
import { describe, it, expect, beforeEach } from "vitest";
import { webcrypto } from "node:crypto";
import { b64url } from "@/lib/chats-genesis/firma-aparato";
import { AUD_CONTROL, huellaDeSpki, type CargaOrden } from "../orden";
import { PuertaControl, permisoDeFabrica, type PermisoControl } from "../sesion";

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const CUENTA = "cuenta-magga";
const MAC = "62d50afc-6354-414c-9835-028f525b9d4a";
const TELEFONO = "2f497ab2-b6d8-44c2-9d6c-a99f000178f7";
const PROPIA = "e0b9faf2-b6d8-44c2-9d6c-a99f000178f7";

interface Aparato {
    spki: string;
    privada: CryptoKey;
    huella: string;
    seq: number;
}

async function aparato(): Promise<Aparato> {
    const par = (await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"])) as CryptoKeyPair;
    const spki = b64url(new Uint8Array(await subtle.exportKey("spki", par.publicKey)));
    return { spki, privada: par.privateKey, huella: (await huellaDeSpki(subtle, spki))!, seq: 0 };
}

let reloj = Date.parse("2026-11-30T04:20:27Z");

async function firmar(a: Aparato, accion: string, args: Record<string, unknown> = {}) {
    a.seq += 1;
    const nonce = `nonce-ctl1129r-${String(a.seq).padStart(6, "0")}`;
    const carga: CargaOrden = {
        aud: AUD_CONTROL,
        v: 1,
        de: a.huella,
        cuenta: CUENTA,
        para: PROPIA,
        nivel: "controlar",
        sesion: null,
        seq: a.seq,
        nonce,
        t: new Date(reloj).toISOString(),
        caduca: new Date(reloj + 60_000).toISOString(),
        accion: { nombre: accion, args },
    };
    const bytes = new TextEncoder().encode(JSON.stringify(carga));
    const firma = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, a.privada, bytes));
    return { orden: { v: 1 as const, carga: b64url(bytes), firma: b64url(firma) }, nonce };
}

let permiso: PermisoControl;
let puerta: PuertaControl;
let telefono: Aparato;

beforeEach(async () => {
    reloj = Date.parse("2026-11-30T04:20:27Z");
    permiso = { ...permisoDeFabrica(), encendido: true };
    telefono = await aparato();
    puerta = new PuertaControl({
        subtle,
        ahora: () => reloj,
        cuentaPropia: () => CUENTA,
        neuronaPropia: () => PROPIA,
        huellaAparatoPropia: () => PROPIA,
        leerPermiso: () => permiso,
        guardarPermiso: (p) => {
            permiso = p;
        },
        ejecutar: async () => ({ hecho: true }),
        anotar: () => undefined,
        azarHex: () => "0".repeat(32),
        nativo: { disponible: () => true, abrir: async () => ({ ok: true, token: "1".repeat(32) }), orden: async () => ({ ok: true }), anotar: () => undefined, parar: async () => undefined } as never,
    });
});

describe("CTL1129R · el rechazo no-autorizado puede volver al controlador", () => {
    it("una abrir-sesion con su presentación firmada deja al aparato pendiente con su neurona", async () => {
        const { orden, nonce } = await firmar(telefono, "abrir-sesion", { spki: telefono.spki, nombre: "Teléfono", neurona: TELEFONO });
        const r = await puerta.recibir(orden);
        // El motivo real viaja con el MISMO nonce de la orden: así la respuesta se puede sellar y entregar.
        expect(r).toMatchObject({ ok: false, motivo: "no-autorizado", nonce });
        // Deja rastro para que canal.ts encuentre a qué neurona contestar…
        expect(permiso.pendientes).toHaveLength(1);
        expect(permiso.pendientes[0]).toMatchObject({ huella: telefono.huella, neurona: TELEFONO, nombre: "Teléfono" });
        // …pero NO autoriza nada: sigue sin estar aceptado y no hay sesión.
        expect(permiso.controladores).toHaveLength(0);
        expect(puerta.sesionesActivas()).toHaveLength(0);
    });

    it("una abrir-sesion sin presentación sigue rechazándose y no inventa un pendiente", async () => {
        const { orden } = await firmar(telefono, "abrir-sesion");
        expect((await puerta.recibir(orden)).motivo).toBe("no-autorizado");
        expect(permiso.pendientes).toHaveLength(0);
    });

    it("una presentación con una clave que no casa con la huella no deja rastro", async () => {
        const otra = await aparato();
        const { orden } = await firmar(telefono, "abrir-sesion", { spki: otra.spki, nombre: "Impostor", neurona: TELEFONO });
        expect((await puerta.recibir(orden)).motivo).toBe("no-autorizado");
        expect(permiso.pendientes).toHaveLength(0);
    });
});
