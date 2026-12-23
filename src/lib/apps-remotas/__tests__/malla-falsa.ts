// Dos neuronas de la misma cuenta unidas en memoria, para probar los dos lados de verdad.
import type { MeshHandle } from "@/lib/network/webrtc-mesh";

type Eventos = Parameters<MeshHandle["onPeer"]>[0];

export function parDeMallas(a = "tableta", b = "mac") {
  const oyentes: Record<string, Set<Eventos>> = { [a]: new Set(), [b]: new Set() };
  let conectadas = true;
  let mayor = 0;
  const estado = (id: string) => ({ deviceId: id, state: conectadas ? "connected" : "disconnected", channelOpen: conectadas }) as never;
  const crear = (yo: string, otra: string) =>
    ({
      userId: "cuenta-1",
      myDeviceId: yo,
      onPeer: (ev: Eventos) => {
        oyentes[yo].add(ev);
        ev.onState?.(estado(otra));
        return () => { oyentes[yo].delete(ev); };
      },
      sendToPeer: (id: string, data: string) => {
        if (!conectadas || id !== otra) return false;
        mayor = Math.max(mayor, data.length);
        for (const ev of [...oyentes[otra]]) ev.onMessage?.(yo, data);
        return true;
      },
    }) as unknown as MeshHandle;
  return {
    [a]: crear(a, b),
    [b]: crear(b, a),
    oyentesDe: (id: string) => oyentes[id].size,
    mayorMensaje: () => mayor,
    cortarEnlace: () => {
      conectadas = false;
      for (const [yo, otra] of [[a, b], [b, a]]) for (const ev of [...oyentes[yo]]) ev.onState?.(estado(otra));
    },
  } as unknown as { tableta: MeshHandle; mac: MeshHandle; oyentesDe: (id: string) => number; mayorMensaje: () => number; cortarEnlace: () => void };
}
