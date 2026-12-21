/**
 * LAB1220F · el nodo de órdenes universales conectado a lo REAL de un aparato.
 *
 * Une `crearNodoOrdenes` con: el canal `orden-universal` de `transporte-universal` (el mejor enlace vivo, P2P directo
 * primero), la clave de este aparato (`firmarOrdenControl`), las claves que el dueño aceptó en «Control entre mis
 * neuronas» que siguen vigentes (`clavesVigentes`: ninguna si el permiso está apagado; fuera las de límite cumplido,
 * terminadas por la persona o restringidas a otro aparato, con la misma regla que la puerta de control), la cuenta de ahora
 * (`uidActual`, releída en cada trama) y el id de esta neurona (`thisDeviceId`).
 *
 * Arranque: `arrancarOrdenUniversalReal()` con el mundo real del banco (`mundoMallaReal()` de `app.ts`, LAB1220A),
 * llamado desde `banda-control.tsx` junto a `iniciarCanalControl()`, con `import()` perezoso y sin romper si falla.
 * Sin `node:*`: todo se carga a demanda con `import()`.
 */

import type { MundoMalla } from "./ordenes-malla";
import { CANAL_ORDEN_UNIVERSAL, crearNodoOrdenes, type NodoOrdenes } from "./orden-universal-malla";
import { almacenLocalAntiRepeticion, type ClaveConocida } from "./orden-universal-firma";
import { vigenciaControlador, type PermisoControl } from "@/lib/control-remoto/sesion";

/**
 * LAB1221 · las claves que valen AHORA para una orden universal: las del permiso encendido que siguen vigentes con la
 * misma regla que la puerta de control (límite elegido al aceptar, restricción a un aparato, «Terminar» de la persona).
 */
export function clavesVigentes(p: PermisoControl, ctx: { ahora: number; aparatoPropio: string; terminado: (huella: string) => boolean }): ClaveConocida[] {
    if (!p.encendido) return [];
    return p.controladores
        .filter((c) => vigenciaControlador(c, ctx) === null)
        .map((c) => ({ huella: c.huella, spki: c.spki, cuenta: c.cuenta, neurona: c.neurona }));
}

let nodo: NodoOrdenes | null = null;
let quitar: (() => void) | null = null;

function nonce(): string {
    const b = new Uint8Array(18);
    crypto.getRandomValues(b);
    return btoa(String.fromCharCode(...b)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Arranca el oyente en este aparato (idempotente). Devuelve el nodo para lanzar órdenes desde aquí. */
export async function iniciarCanalOrdenUniversal(mundo: MundoMalla, opc: { pasosAManoHechos?: (pasos: string[]) => boolean | Promise<boolean> } = {}): Promise<NodoOrdenes | null> {
    if (nodo) return nodo;
    if (typeof window === "undefined" || !globalThis.crypto?.subtle) return null;
    const [t, firma, canal, usuario, neuronas, identidad] = await Promise.all([
        import("@/lib/malla/transporte-universal"),
        import("@/lib/chats-genesis/firma-aparato"),
        import("@/lib/control-remoto/canal"),
        import("@/lib/consumo/usuario"),
        import("@/lib/neurons/neurons"),
        import("@/lib/network/identidad-dispositivo").catch(() => null),
    ]);
    let cuenta: string | null = await usuario.uidActual().catch(() => null);
    const yo = neuronas.thisDeviceId();
    const aparatoPropio = (): string => {
        try {
            return identidad?.neuronDeviceSyncId() ?? ""; // como la puerta de control: sin saberlo, una clave restringida no vale
        } catch {
            return "";
        }
    };
    const claves = (): ClaveConocida[] => {
        const puerta = canal.puertaControl();
        return clavesVigentes(canal.leerPermisoLocal(), { ahora: Date.now(), aparatoPropio: aparatoPropio(), terminado: (h) => puerta?.terminadoPorElDueno(h) ?? false });
    };
    nodo = crearNodoOrdenes({
        subtle: globalThis.crypto.subtle,
        ahora: () => Date.now(),
        yo: () => yo,
        cuentaPropia: () => cuenta,
        claves,
        firmar: firma.firmarOrdenControl,
        enviar: async (neurona, cuerpo) => (await t.enviarMensaje({ neuronDeviceId: neurona }, CANAL_ORDEN_UNIVERSAL, cuerpo).catch(() => null))?.ok === true,
        mundo: () => mundo,
        nonce,
        almacen: almacenLocalAntiRepeticion(), // LAB1221: un sobre capturado no vuelve a valer tras recargar
        ...(opc.pasosAManoHechos ? { pasosAManoHechos: opc.pasosAManoHechos } : {}),
        anotar: (linea) => {
            void import("@/lib/llamadas/voz-datos/diagnostico").then((m) => m.anotarLlamada("banco", null, linea)).catch(() => undefined);
        },
    });
    const n = nodo;
    quitar = t.alRecibirMensaje(CANAL_ORDEN_UNIVERSAL, (m) => {
        void (async () => {
            cuenta = await usuario.uidActual().catch(() => cuenta); // la cuenta de ahora, no la del arranque
            await n.recibir(m.cuerpo);
        })();
    });
    return nodo;
}

/** LAB1220G · el nodo ya arrancado en este aparato (null si el canal no arrancó: sin ventana, sin transporte…). */
export function nodoOrdenUniversal(): NodoOrdenes | null {
    return nodo;
}

export function pararCanalOrdenUniversal(): void {
    quitar?.();
    quitar = null;
    nodo = null;
}

/**
 * Arranca el canal con el mundo REAL del banco. Nunca lanza: si algo falta (sin ventana, sin transporte, sin app) devuelve
 * false y el resto de la app sigue igual. Las costuras solo las sustituyen las pruebas.
 */
export async function arrancarOrdenUniversalReal(
    d: { mundo?: () => Promise<MundoMalla>; iniciar?: (m: MundoMalla) => Promise<NodoOrdenes | null> } = {},
): Promise<boolean> {
    try {
        const mundo = await (d.mundo ?? (async () => (await import("./app")).mundoMallaReal()))();
        const nodoArrancado = await (d.iniciar ?? iniciarCanalOrdenUniversal)(mundo);
        return nodoArrancado !== null;
    } catch {
        return false;
    }
}
