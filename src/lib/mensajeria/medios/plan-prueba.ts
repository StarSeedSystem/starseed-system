/**
 * Plan de medios de UNA orden de prueba de la malla (LAB1220A · 2026-12-21).
 * ═══════════════════════════════════════════════════════════════════════════════════
 * Módulo PURO (sin red, sin DOM, sin `node:*`). Una orden de prueba del banco puede fijar su carril
 * («lan-tcp», «ble-gatt», «cuenta», «rele»…) SOLO para ese envío: nunca toca las preferencias de medio
 * de los chats de la persona (preferencias-store) ni se guarda en ningún sitio.
 *
 * Con un carril fijo el envío sale por un enlace de ESE carril que llegue a ESE destino o no sale: si
 * no está, falla con «carril-no-disponible» y nunca cae a otro medio («llegó por auto» no vale).
 *
 * Carril real de cada enlace (con los tipos que existen en `eleccion-enlace.ts` y `matriz-enlaces.ts`):
 *   · `nativo:<ip>` → «lan-tcp» (TCP 47071 por la red local), «wifi-aware» (IPv6 de enlace local),
 *     «awdl» (Apple, sin vía propia en las órdenes) o «wifi-direct» (IP de un enlace Wi-Fi directo activo);
 *   · `ble:<id>` → «ble-gatt» / «ble-l2cap» si el enlace dice su modo (`modoBle`, de lo que manda Rust);
 *     si no lo dice, «ble» a secas: el modo queda sin medir y el resultado lo dice tal cual;
 *   · `local:` → «webrtc-local», `cuenta:`/`par:` → «webrtc-cuenta»/«webrtc-par», relé del servidor →
 *     «rele-servidor» (NO es el relevo por otra neurona), LoRa → «lora»;
 *   · el canal de la cuenta del servidor (`servidor`) → «cuenta»; un envío por otra neurona → «rele».
 */

import { lanaDeEnlace } from "@/lib/malla/matriz-enlaces";
import type { CandidatoMedio, DescarteMedio, PasoEnvio, PlanEnvio, ViaMensaje } from "./tipos";

export const VIAS_PRUEBA = ["auto", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware", "cuenta", "rele"] as const;
export type ViaPrueba = (typeof VIAS_PRUEBA)[number];
export type VetoPrueba = "directo";

/** El plan de una orden: vía pedida, relevo elegido (uuid o prefijo de 8), lo vetado y la caducidad (epoch ms). */
export interface PlanPrueba {
    via: ViaPrueba;
    relevo?: string;
    /** LAB1220C · cadena concreta de relevos (en orden; el primero es `relevo`). */
    relevos?: string[];
    vetar?: VetoPrueba[];
    hasta?: number;
}

/** Lo que el motor de relevo recibe de una orden: el relevo pedido, si se veta el directo y hasta cuándo vale. */
export interface RelevoForzado {
    relevo?: string;
    /** LAB1220C · cadena concreta de relevos, en orden. */
    relevos?: string[];
    vetarDirecto?: boolean;
    hasta?: number;
}

export function relevoForzadoDe(plan: PlanPrueba): RelevoForzado {
    return {
        ...(plan.relevo ? { relevo: plan.relevo } : {}),
        ...(plan.relevos && plan.relevos.length > 1 ? { relevos: [...plan.relevos] } : {}),
        ...(plan.vetar?.includes("directo") ? { vetarDirecto: true } : {}),
        ...(typeof plan.hasta === "number" ? { hasta: plan.hasta } : {}),
    };
}

/** ¿Esta vía se cumple con un enlace directo del plan de medios? (auto y rele no: van por su camino). */
export function esViaDeCarril(via: ViaPrueba): boolean {
    return via !== "auto" && via !== "rele";
}

/** Carril real de un enlace. `esWifiDirecto` dice si una `nativo:<ip>` es la de un enlace Wi-Fi directo activo. */
export function carrilDeEnlace(
    e: { id: string; tipo: string; modoBle?: "gatt" | "l2cap" | null },
    esWifiDirecto: (id: string) => boolean = () => false,
): string {
    if (e.tipo === "ble") return e.modoBle === "l2cap" ? "ble-l2cap" : e.modoBle === "gatt" ? "ble-gatt" : "ble";
    if (e.tipo === "nativo") {
        const lana = lanaDeEnlace(e.id, e.tipo);
        if (lana === "awdl" || lana === "wifi-aware") return lana;
        return esWifiDirecto(e.id) ? "wifi-direct" : "lan-tcp";
    }
    if (e.tipo === "local") return "webrtc-local";
    if (e.tipo === "cuenta") return "webrtc-cuenta";
    if (e.tipo === "par") return "webrtc-par";
    if (e.tipo === "rele") return "rele-servidor";
    if (e.tipo === "lora") return "lora";
    return "desconocido";
}

/** Carril real de una vía ya guardada (lo anotado manda; si no, lo que se deduce del enlace). Nunca inventa. */
export function carrilDeVia(v: Pick<ViaMensaje, "medio" | "enlaceId" | "ruta" | "carril"> | null | undefined): string {
    if (!v) return "desconocido";
    if (v.carril) return v.carril;
    const id = v.enlaceId ?? "";
    if (id.startsWith("relevo:")) return "rele";
    if (v.medio === "servidor" || id === "servidor") return "cuenta";
    if (v.medio === "rele") return "rele-servidor";
    if (id.startsWith("ble:")) return "ble";
    if (id.startsWith("nativo:")) {
        const lana = lanaDeEnlace(id, "nativo");
        if (lana === "awdl" || lana === "wifi-aware") return lana;
        return v.ruta === "wifi-directo" ? "wifi-direct" : "lan-tcp";
    }
    if (id.startsWith("local:")) return "webrtc-local";
    if (id.startsWith("cuenta:")) return "webrtc-cuenta";
    if (id.startsWith("par:")) return "webrtc-par";
    if (v.medio === "lora") return "lora";
    return "desconocido";
}

/**
 * LAB1221 · carril de un envío por el motor de relevo con la ruta de una orden: «rele» solo si pasó de verdad por un
 * relevo; si el motor fue directo (sin relevo, o «relevo:directo»), «directo». Nunca se etiqueta «rele» lo que no lo fue.
 */
export function carrilDeRelevoForzado(relevo: string | null | undefined): string {
    return relevo && relevo !== "directo" ? "rele" : "directo";
}

/**
 * ¿La vía pedida admite ese carril real? Cada vía solo el suyo. Bluetooth sin modo medido («ble») vale para las dos vías
 * Bluetooth porque el enlace no lo distingue: el resultado dirá «ble», no el modo pedido.
 */
export function viaAdmiteCarril(via: ViaPrueba, carril: string): boolean {
    if (!esViaDeCarril(via)) return false;
    if ((via === "ble-gatt" || via === "ble-l2cap") && carril === "ble") return true;
    return via === carril;
}

/** Un candidato del plan de medios con su carril real. */
export interface CandidatoPrueba extends CandidatoMedio {
    carril: string;
}

/** ¿Hay ahora un enlace abierto de ese carril que llegue a ESE destino? Solo para vías de carril. Puro. */
export function disponibilidadCarril(via: ViaPrueba, candidatos: readonly CandidatoPrueba[]): { ok: boolean; motivo?: string; detalle?: string } {
    if (!esViaDeCarril(via)) return { ok: true };
    const utiles = candidatos.filter((c) => viaAdmiteCarril(via, c.carril) && c.llega && c.abierto);
    if (utiles.length) return { ok: true, detalle: utiles.map((c) => c.carril).join(",") };
    const vivos = Array.from(new Set(candidatos.filter((c) => c.llega && c.abierto).map((c) => c.carril)));
    return { ok: false, motivo: "carril-no-disponible", detalle: vivos.length ? `con ese destino solo hay: ${vivos.join(",")}` : "ningún enlace vivo con ese destino" };
}

/**
 * Plan de envío de una orden con carril fijo: SOLO los enlaces de ese carril que llegan al destino, la menor latencia
 * medida primero; los demás quedan como descartados con su motivo. Sin camino → «avisar» (nunca espera ni reintenta
 * luego por otro medio). Puro.
 */
export function planEnvioDePrueba(via: ViaPrueba, candidatos: readonly CandidatoPrueba[]): PlanEnvio {
    const pasos: PasoEnvio[] = [];
    const descartados: DescarteMedio[] = [];
    const vistos = new Set<string>();
    for (const c of candidatos) {
        if (vistos.has(c.enlaceId)) continue;
        vistos.add(c.enlaceId);
        const base = { medio: c.medio, enlaceId: c.enlaceId, etiqueta: c.etiqueta };
        if (!viaAdmiteCarril(via, c.carril)) {
            descartados.push({ ...base, motivo: `la orden de prueba pide ${via} y este enlace es ${c.carril}` });
            continue;
        }
        if (!c.llega) {
            descartados.push({ ...base, motivo: c.motivoNoLlega || "no llega a este destino" });
            continue;
        }
        if (!c.abierto) {
            descartados.push({ ...base, motivo: "no está disponible ahora" });
            continue;
        }
        pasos.push({ enlaceId: c.enlaceId, medio: c.medio, etiqueta: c.etiqueta, rttMs: c.rttMs ?? null, ruta: c.ruta ?? null, motivo: `orden de prueba: solo ${via}` });
    }
    pasos.sort((a, b) => (a.rttMs ?? Number.POSITIVE_INFINITY) - (b.rttMs ?? Number.POSITIVE_INFINITY));
    const sinCamino = pasos.length === 0;
    return {
        modo: "elegidos",
        pasos,
        descartados,
        siNinguno: "avisar",
        sinCamino,
        ...(sinCamino ? { aviso: `carril-no-disponible: no hay enlace ${via} vivo con ese destino` } : {}),
        nota: `Orden de prueba: solo ${via} (no cambia los ajustes de este chat).`,
    };
}
