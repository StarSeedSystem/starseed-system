/**
 * LAB1220E · reparto de vídeo por dos carriles (elector-caminos) con testigo en cada carril y en el destino. Los trozos son
 * tramas `nl.cif` cifradas de verdad (AES-256-GCM, WebCrypto); cada carril anota solo tamaño y huella. Una trama en claro
 * en una llamada privada se marca y la orden falla.
 */
import { describe, expect, it } from "vitest";
import { anotarTrozoVideoRecibido, elegirCarrilesParaControl, repartirTrozosVideo, type MetricasCarril } from "@/lib/malla/elector-caminos";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";
import { comprobarTestigos, crearTestigo } from "@/lib/malla/testigo-trozos";

const enlace = (id: string, tipo: string): EnlaceDisponible => ({ id, tipo, etiqueta: id, alcanza: { syncDeviceId: "B" }, abierto: true, sinInternet: false, admite: { mensaje: true, archivo: true, flujo: true } }) as EnlaceDisponible;
const met = (caudalKbps: number): MetricasCarril => ({ rttMs: 20, caudalKbps, perdidaPct: 0, medidoEn: Date.now(), directo: true, lana: null });

async function tramasCifradas(n: number, marca: string): Promise<string[]> {
  const k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt"]);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const iv = new Uint8Array(12);
    iv[11] = i;
    const ct = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, k, new TextEncoder().encode(`${marca}-${i}`.repeat(50))));
    out.push(`{"t":"nl.cif","s":"ses-video-1","n":${i},"c":"${Buffer.from(ct).toString("base64")}"}`);
  }
  return out;
}

async function montar() {
  const eleccion = await elegirCarrilesParaControl([enlace("wifi-d", "nativo"), enlace("ble-1", "ble")], { syncDeviceId: "B" } as never, async (e) => met(e.id === "wifi-d" ? 3000 : 1000));
  expect(eleccion.principalVideo).toBe("wifi-d");
  expect(eleccion.fragmentacionVideo).toEqual(["ble-1"]);
  const tW = crearTestigo();
  const tB = crearTestigo();
  const tD = crearTestigo();
  for (const t of [tW, tB, tD]) expect(t.armar({ orden: "LAB-E-v1", hastaMs: Date.now() + 60_000, privada: true })).toBe(true);
  return { eleccion, tW, tB, tD };
}

describe("LAB1220E · vídeo por dos carriles con testigo en cada uno", () => {
  it("cada trozo sale por UN carril según el caudal, cada carril anota tamaño y huella y el destino recompone todos", async () => {
    const { eleccion, tW, tB, tD } = await montar();
    const tramas = await tramasCifradas(12, "FOTOGRAMA-SECRETO");
    const llegadas: string[] = [];
    const r = repartirTrozosVideo(eleccion, tramas, (id, trama) => {
      llegadas.push(trama);
      anotarTrozoVideoRecibido(tD, trama);
      return true;
    }, { testigos: { "wifi-d": tW, "ble-1": tB } });
    expect(r.sinSalir).toEqual([]);
    expect(r.reparto["wifi-d"]).toBe(9);
    expect(r.reparto["ble-1"]).toBe(3);
    expect(llegadas.length).toBe(12);
    const iW = await tW.informe("LAB-E-v1");
    const iB = await tB.informe("LAB-E-v1");
    expect(iW!.trozos.every((t) => t.tramo === "carril:wifi-d" && t.sellado === true && /^[0-9a-f]{64}$/.test(t.huella ?? ""))).toBe(true);
    expect(iB!.trozos.length).toBe(3);
    const b = comprobarTestigos({ privada: true, testigos: [iW, iB], destino: await tD.informe("LAB-E-v1") });
    expect(b).toMatchObject({ estado: "ok", trozos: 12, perdidos: 0, duplicados: 0, claro: 0 });
    expect(b.porTramo.map((p) => p.tramo).sort()).toEqual(["carril:ble-1", "carril:wifi-d", "destino"]);
    expect(tW.volcado() + tB.volcado() + tD.volcado()).not.toContain("FOTOGRAMA");
  });

  it("si un carril no acepta un trozo, sale por el otro; si el destino no lo recibe, cuenta como perdido", async () => {
    const { eleccion, tW, tB, tD } = await montar();
    const tramas = await tramasCifradas(6, "X");
    const r = repartirTrozosVideo(eleccion, tramas, (id, trama) => {
      if (id === "ble-1") return false;
      if (!trama.includes('"n":4')) anotarTrozoVideoRecibido(tD, trama);
      return true;
    }, { testigos: { "wifi-d": tW, "ble-1": tB } });
    expect(r.reparto["ble-1"]).toBe(0);
    expect(r.reparto["wifi-d"]).toBe(6);
    const b = comprobarTestigos({ privada: true, testigos: [await tW.informe("LAB-E-v1"), await tB.informe("LAB-E-v1")], destino: await tD.informe("LAB-E-v1") });
    expect(b.perdidos).toBe(1);
    expect(b.estado).toBe("fallo");
  });

  it("una trama de vídeo en claro en una llamada privada → claro ≥ 1 y fallo", async () => {
    const { eleccion, tW, tB, tD } = await montar();
    const tramas = [...(await tramasCifradas(3, "Y")), JSON.stringify({ t: "video", n: 3, b: Buffer.from("fotograma en claro").toString("base64") })];
    repartirTrozosVideo(eleccion, tramas, (_id, trama) => (anotarTrozoVideoRecibido(tD, trama), true), { testigos: { "wifi-d": tW, "ble-1": tB } });
    const b = comprobarTestigos({ privada: true, testigos: [await tW.informe("LAB-E-v1"), await tB.informe("LAB-E-v1")], destino: await tD.informe("LAB-E-v1") });
    expect(b.claro).toBeGreaterThanOrEqual(1);
    expect(b.estado).toBe("fallo");
  });
});
