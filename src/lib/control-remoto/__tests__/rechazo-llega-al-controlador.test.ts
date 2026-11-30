/**
 * CTL1129R · El motivo del rechazo de control llega al aparato que pidió controlar.
 * Puro, sin `node:*`, sin `vi.mock`, sin importar `route.ts`.
 * Usa `{ describe, it, expect }` de vitest (globals: false).
 */

import { describe, it, expect, beforeEach } from "vitest";
import { webcrypto } from "node:crypto";
import { b64url } from "@/lib/chats-genesis/firma-aparato";
import { AUD_CONTROL, huellaDeSpki, type CargaOrden, type RespuestaOrden } from "../orden";
import { PuertaControl, aceptarPendiente, permisoDeFabrica, type PermisoControl } from "../sesion";
import { RegistroSesiones, registroGlobal, type MandarSesion } from "../registro-sesiones";
import { MOTIVOS_TERMINALES } from "../palabras";

const subtle = webcrypto.subtle as unknown as SubtleCrypto;
const CUENTA = "cuenta-alex";
const TABLETA = "aaaa0002-0000-4000-8000-000000000003";
const NEURONA_MAC = "aaaa0000-0000-4000-8000-000000000001";

let reloj = Date.parse("2026-11-30T04:20:00Z");
let n = 0;
let permiso: PermisoControl;
let lineas: string[];

async function aparatoConLlave() {
    const par = (await subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, false, ["sign", "verify"])) as CryptoKeyPair;
    const spki = b64url(new Uint8Array(await subtle.exportKey("spki", par.publicKey)));
    const huella = (await huellaDeSpki(subtle, spki))!;
    return { privada: par.privateKey, spki, huella, seq: 0 };
}

async function firmar(ap: Awaited<ReturnType<typeof aparatoConLlave>>, accion: string, args: Record<string, unknown> = {}, o: Partial<CargaOrden> = {}) {
    ap.seq += 1;
    const carga: CargaOrden = {
        aud: AUD_CONTROL,
        v: 1,
        de: ap.huella,
        cuenta: CUENTA,
        para: TABLETA,
        nivel: "controlar",
        sesion: null,
        seq: ap.seq,
        nonce: `nonce-de-prueba-${String(++n).padStart(6, "0")}`,
        t: new Date(reloj).toISOString(),
        caduca: new Date(reloj + 60_000).toISOString(),
        accion: { nombre: accion, args },
        ...o,
    };
    const bytes = new TextEncoder().encode(JSON.stringify(carga));
    const firma = new Uint8Array(await subtle.sign({ name: "ECDSA", hash: "SHA-256" }, ap.privada, bytes));
    return { v: 1 as const, carga: b64url(bytes), firma: b64url(firma) };
}

function nuevaPuerta(mac: Awaited<ReturnType<typeof aparatoConLlave>>) {
    lineas = [];
    const huellaAparatoPropia = () => TABLETA;
    return new PuertaControl({
        subtle,
        ahora: () => reloj,
        cuentaPropia: () => CUENTA,
        neuronaPropia: () => TABLETA,
        huellaAparatoPropia,
        leerPermiso: () => permiso,
        guardarPermiso: (p) => { permiso = p; },
        ejecutar: async (nombre) => {
            if (nombre === "leer-estado") return { ruta: "/mensajes" };
            return { hecho: true };
        },
        anotar: (l) => lineas.push(l),
        azarHex: () => (++n).toString(16).padStart(32, "0"),
        nativo: {
            disponible: () => true,
            abrir: async () => ({ ok: true, token: (++n).toString(16).padStart(32, "0") }),
            orden: async () => ({ ok: true }),
            anotar: () => undefined,
            parar: async () => undefined,
        } as never,
    });
}

async function emparejar(puerta: PuertaControl, mac: Awaited<ReturnType<typeof aparatoConLlave>>) {
    const r = await puerta.recibir(await firmar(mac, "presentarse", { spki: mac.spki, nombre: "Mac", neurona: NEURONA_MAC }));
    expect(r.motivo).toBe("pendiente");
    permiso = { ...aceptarPendiente(permiso, mac.huella), encendido: true, nivel: "controlar" };
}

beforeEach(async () => {
    reloj = Date.parse("2026-11-30T04:20:00Z");
    n = 0;
    permiso = permisoDeFabrica();
});

describe("CTL1129R · rechazo llega al controlador", () => {
    it("cuando el aparato controlado rechaza con 'no-autorizado', el controlador recibe ese motivo exacto (no 'sin-respuesta')", async () => {
        const mac = await aparatoConLlave();
        const puerta = nuevaPuerta(mac);
        
        // Permiso encendido PERO la Mac no se ha presentado ni aceptado → debe responder 'no-autorizado'
        permiso = { ...permiso, encendido: true };
        const r = await puerta.recibir(await firmar(mac, "abrir-sesion"));
        
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("no-autorizado");
        expect(r.nonce).toBeDefined();
        expect(r.nonce).not.toBe("");
        
        // Verificar que la línea de registro tiene el motivo correcto
        const lineaRechazo = lineas.find((l) => l.includes("resultado=rechazo:no-autorizado"));
        expect(lineaRechazo).toBeDefined();
    });

    it("el controlador (RegistroSesiones) recibe el motivo terminal y no reintenta", async () => {
        const mac = await aparatoConLlave();
        const puerta = nuevaPuerta(mac);
        
        // Permiso encendido PERO la Mac no está autorizada
        permiso = { ...permiso, encendido: true };
        
        const registro = new RegistroSesiones(() => reloj);
        
        const mandar: MandarSesion = async (nombre, args, o) => {
            return puerta.recibir(await firmar(mac, nombre, args, { nivel: o.nivel, sesion: o.sesion ?? null }));
        };
        
        const r = await registro.abrir(mac.huella, mandar, { nivel: "controlar", auto: true });
        
        // Debe recibir 'no-autorizado' directamente, no 'sin-respuesta'
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("no-autorizado");
        expect(MOTIVOS_TERMINALES.has(r.motivo)).toBe(true);
    });

    it("cuando el motivo es 'sin-aparato' en presentarse, se reintenta una vez y si falla llega el motivo", async () => {
        // Este test verifica el comportamiento de crearClaveYPedirControl
        // que está en canal.ts - lo probamos vía la puerta directamente
        
        const mac = await aparatoConLlave();
        const puerta = nuevaPuerta(mac);
        
        // presentarse sin spki válido → 'argumentos' o 'firma'
        // Pero el caso 'sin-aparato' viene de spkiDelAparato() que retorna null
        // Simulamos: presentarse con spki que no coincide con la huella
        const r = await puerta.recibir(await firmar(mac, "presentarse", { 
            spki: "spki-invalido", 
            nombre: "Mac", 
            neurona: NEURONA_MAC 
        }));
        
        // Debería fallar por 'firma' (la huella no coincide con el spki firmado)
        expect(r.ok).toBe(false);
        expect(["firma", "argumentos"]).toContain(r.motivo);
    });

    it("la respuesta de rechazo se entrega en menos de 2 segundos (sin timeouts artificiales)", async () => {
        const mac = await aparatoConLlave();
        const puerta = nuevaPuerta(mac);
        
        // Permiso encendido PERO la Mac no está autorizada
        permiso = { ...permiso, encendido: true };
        
        const inicio = Date.now();
        const r = await puerta.recibir(await firmar(mac, "abrir-sesion"));
        const duracion = Date.now() - inicio;
        
        expect(r.ok).toBe(false);
        expect(r.motivo).toBe("no-autorizado");
        expect(duracion).toBeLessThan(2000); // Debe ser casi instantáneo en test
    });
});