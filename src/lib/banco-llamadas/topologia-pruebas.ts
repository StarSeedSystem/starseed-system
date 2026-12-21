/**
 * LAB1220G · la topología para la matriz de pruebas, tal como la ve ESTA neurona. Puro (sin `node:*`, sin red).
 *
 * Fuentes reales (las reúne `pruebas-malla-real.ts`):
 *   · neuronas de la cuenta: `snapshotMallaNeuronas().misDispositivos`;
 *   · enlaces vivos de esta neurona por carril: `enlacesDisponibles()` de transporte-universal (con `lanaDeEnlace` y el
 *     modo Bluetooth que dice la app nativa);
 *   · a quién llega cada vecina: `estadoRelevo().destinos` (la tabla de relevo; `por` viene como nombre);
 *   · quién comparte internet: `estadoPuerta().puertas`.
 *
 * Desde aquí solo se conocen los carriles de ESTA neurona con las demás: las parejas entre otras neuronas solo aparecen
 * por la tabla de relevo (sin carril). Lo que no se ve no se inventa.
 */

import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { lanaDeEnlace } from "@/lib/malla/matriz-enlaces";
import type { CarrilPrueba, EnlaceTopologia, NeuronaTopologia, RelevoTopologia, TopologiaPruebas } from "./generador-matriz";

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface FuentesTopologia {
    yo: string;
    neuronas: ReadonlyArray<{ neuronId: string; nombre: string }>;
    enlaces: readonly EnlaceDisponible[];
    relevos: ReadonlyArray<{ neurona: string; por: string | null }>;
    puertas: ReadonlyArray<{ id: string }>;
}

/** El carril de una orden que corresponde a un enlace del transporte, o null si no es uno que se pueda pedir. */
export function carrilDeEnlace(e: EnlaceDisponible): CarrilPrueba | null {
    if (e.tipo === "cuenta") return "cuenta";
    if (e.tipo === "ble") return e.modoBle === "l2cap" ? "ble-l2cap" : "ble-gatt";
    if (e.tipo === "nativo" || e.tipo === "local") {
        const l = lanaDeEnlace(e.id, e.tipo);
        return l === "lan-tcp" || l === "wifi-aware" ? l : null; // AWDL aún no es un carril pedible
    }
    return null; // relé del servidor, vínculos de otra cuenta y LoRa: fuera de la matriz
}

export function topologiaDesdeFuentes(f: FuentesTopologia): TopologiaPruebas {
    const yo = f.yo.toLowerCase();
    const propias = new Map<string, NeuronaTopologia>();
    for (const n of f.neuronas) {
        if (!RE_UUID.test(n.neuronId)) continue;
        propias.set(n.neuronId.toLowerCase(), { id: n.neuronId.toLowerCase(), nombre: n.nombre, propia: true });
    }
    if (RE_UUID.test(yo) && !propias.has(yo)) propias.set(yo, { id: yo, nombre: "Esta neurona", propia: true });
    for (const p of f.puertas) {
        const n = propias.get(p.id.toLowerCase());
        if (n) n.puerta = true;
    }
    const enlaces: EnlaceTopologia[] = [];
    for (const e of f.enlaces) {
        const n = e.alcanza.neuronDeviceId?.toLowerCase();
        if (!n || !propias.has(n) || n === yo) continue;
        const carril = carrilDeEnlace(e);
        if (!carril) continue;
        enlaces.push({ a: yo, b: n, carril, vivo: e.abierto, rttMs: e.rttMs ?? null, kbps: e.capacidadKbps ?? null });
    }
    const porNombre = new Map<string, string>();
    for (const n of propias.values()) porNombre.set(n.nombre, n.id);
    const relevos: RelevoTopologia[] = [];
    for (const r of f.relevos) {
        const destino = r.neurona.toLowerCase();
        const relevo = r.por ? porNombre.get(r.por) : undefined;
        if (relevo && propias.has(destino) && relevo !== destino) relevos.push({ relevo, destino });
    }
    return { neuronas: Array.from(propias.values()), enlaces, relevos };
}
