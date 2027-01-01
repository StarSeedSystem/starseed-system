"use client";

/**
 * USB StarSeed Viva · pedir sus archivos desde cualquier neurona (USV1223B).
 *
 * En la Mac va directo. Desde fuera busca la Mac por el túnel de MetaGenesis con la sesión de la persona;
 * no toca el modo remoto de la consola ni pasa por su cola (cortaría a los 45 s un archivo grande).
 */
import { fetchSinGuardia } from "@/lib/mando/guardia-fetch";
import { miAccesoMetaGenesis } from "@/lib/metagenesis/accesos";
import { comprobarConexion, type FaseConexion } from "@/lib/metagenesis/conexion";
import { leerMotor, leerMotores, proveedorTokenDeLaSesion, sondearMotor } from "@/lib/metagenesis/motor";
import { cabecerasConToken, hostsExtraDeEntorno, type ModoRemoto } from "@/lib/metagenesis/remoto";
import { ENLACE_MEDIO, enlaceUsb, madreDe, type BusquedaUsb, type CarpetaUsb, type DecisionSobras, type EntradaUsb, type EstadoUsb, type OrigenUsb, type SobrasUsb } from "./tipos";

export type MotivoSinUsb = "sin-sesion" | "sin-acceso" | "mac-apagada" | "sin-red" | "no-existe";

export class SinUsb extends Error {
    constructor(readonly motivo: MotivoSinUsb, mensaje: string) {
        super(mensaje);
    }
}

const VALE_MS = 60_000;
type Puerta = Pick<ModoRemoto, "base" | "token">;
let abierta: { t: number; puerta: Promise<Puerta> } | null = null;

function deFase(f: FaseConexion): SinUsb {
    switch (f.fase) {
        case "sin-sesion": return new SinUsb("sin-sesion", "Inicia sesión con tu cuenta para ver los archivos de la USB.");
        case "no-miembro":
        case "rechazado": return new SinUsb("sin-acceso", "Esta cuenta no tiene acceso de desarrollo a MetaGenesis, y los archivos de la USB solo se abren con él.");
        case "error":
        case "sin-tabla": return new SinUsb("sin-red", f.motivo);
        default: return new SinUsb("mac-apagada", "La Mac donde se conecta la USB está apagada o sin internet.");
    }
}

async function buscarPuerta(): Promise<Puerta> {
    const token = proveedorTokenDeLaSesion();
    const hostsExtra = hostsExtraDeEntorno(process.env.NEXT_PUBLIC_METAGENESIS_MOTOR_HOSTS);
    const f = await comprobarConexion({
        hostname: window.location.hostname, puerto: window.location.port, origenPagina: window.location.origin, hostsExtra, token,
        acceso: miAccesoMetaGenesis, leerMotor, ahora: () => Date.now(),
        // La USB está en la Mac: el servidor de la nube no sirve aunque conteste antes.
        leerMotores: async (h) => {
            const r = await leerMotores(h);
            return r.ok ? { ok: true, candidatos: r.candidatos.filter((c) => c.tipo === "mac") } : r;
        },
        sondear: (base, t) => sondearMotor(base, t, fetchSinGuardia()),
    });
    if (f.fase === "local") return { base: "", token: async () => null };
    if (f.fase === "conectado") return { base: f.base, token };
    throw deFase(f);
}

function puerta(): Promise<Puerta> {
    if (abierta && Date.now() - abierta.t < VALE_MS) return abierta.puerta;
    const nueva = { t: Date.now(), puerta: buscarPuerta() };
    abierta = nueva;
    nueva.puerta.catch(() => {
        if (abierta === nueva) abierta = null;
    });
    return nueva.puerta;
}

/** Olvida por dónde se llegaba (al pulsar «Reintentar»). */
export const olvidarPuerta = (): void => void (abierta = null);

async function pedir(consulta: Record<string, string>, cabeceras?: HeadersInit, cuerpo?: unknown): Promise<Response> {
    const p = await puerta();
    const url = `${p.base}/api/mando/usb-viva?${new URLSearchParams(consulta)}`;
    const ir = async (forzar: boolean) => {
        const remoto = p.base !== "";
        return fetchSinGuardia()(url, { ...(cuerpo ? { method: "POST", body: JSON.stringify(cuerpo) } : {}), cache: "no-store", headers: remoto ? cabecerasConToken(cabeceras, await p.token(forzar)) : cabeceras, credentials: remoto ? "omit" : "same-origin" });
    };
    let r: Response;
    try {
        r = await ir(false);
        if (r.status === 401 && p.base) r = await ir(true);
    } catch {
        olvidarPuerta();
        throw new SinUsb("mac-apagada", "Se perdió la conexión con la Mac donde está la USB.");
    }
    if (r.ok) return r;
    const { error } = (await r.json().catch(() => ({}))) as { error?: string };
    if (r.status === 401) throw new SinUsb("sin-sesion", "Inicia sesión con tu cuenta para ver los archivos de la USB.");
    if (r.status === 403) throw new SinUsb("sin-acceso", error ?? "Esta cuenta no puede abrirlo.");
    if (r.status === 404) throw new SinUsb("no-existe", error ?? "No está en la USB.");
    throw new SinUsb("sin-red", error ?? "La Mac no pudo leer la USB.");
}

export const pedirEstado = async (): Promise<EstadoUsb> => (await pedir({ accion: "estado" })).json();
export const pedirCarpeta = async (ruta: string): Promise<CarpetaUsb> => (await pedir({ accion: "carpeta", ruta })).json();
export const pedirBusqueda = async (q: string): Promise<BusquedaUsb> => (await pedir({ accion: "buscar", q })).json();

export const pedirSobras = async (): Promise<SobrasUsb> => (await pedir({ accion: "sobras" })).json();
/** Anota qué hacer con un grupo. Lo cumple la próxima copia, no esta llamada. */
export const decidirSobras = async (id: string, decision: DecisionSobras): Promise<SobrasUsb> => (await pedir({}, { "Content-Type": "application/json" }, { id, decision })).json();

export async function leerArchivo(ruta: string, rango?: { desde: number; hasta: number }): Promise<Blob> {
    return (await pedir({ accion: "archivo", ruta }, rango ? { Range: `bytes=${rango.desde}-${rango.hasta}` } : undefined)).blob();
}

const ORIGEN: Record<OrigenUsb, string> = { usb: "USB StarSeed Viva", mac: "Copia de la Mac (la USB no está conectada)", lista: "Lista guardada" };

/** Lo pone en la ventana «Abrir con StarSeed OS», con su información y sus vínculos. */
export async function abrirEnVentana(a: EntradaUsb, de: Pick<CarpetaUsb, "origen" | "que" | "tambienEn">): Promise<void> {
    const { agregarRemoto } = await import("@/lib/abrir-con/entrada");
    agregarRemoto({
        id: `usb-viva:${a.ruta}`, nombre: a.nombre, bytes: a.bytes, leer: (r) => leerArchivo(a.ruta, r),
        datos: [
            { etiqueta: "Está en", valor: ORIGEN[de.origen] },
            { etiqueta: "Carpeta", valor: madreDe(a.ruta), enlace: enlaceUsb(madreDe(a.ruta)) },
            ...(de.que ? [{ etiqueta: "Qué guarda", valor: de.que }] : []),
            { etiqueta: "Modificado", valor: new Date(a.modificadoMs).toLocaleString("es") },
            ...de.tambienEn.map((m) => ({ etiqueta: `También en ${m}`, valor: ENLACE_MEDIO[m] ? `Abrir ${m}` : m, enlace: ENLACE_MEDIO[m] })),
        ],
    });
}
