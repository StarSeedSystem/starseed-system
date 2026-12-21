/**
 * SEN1220R · una entrada por aparato (con criterio real: id de neurona, huella de hardware, alias de fusión) y las
 * desconectadas hace más de un día ocultas por defecto. Caso real del 20-12: varias «MaggaBook · macOS» de hace
 * 9 d / 28 h / 37 h en la lista de la Mac.
 */
import { describe, expect, it } from "vitest";
import { collectDetectedSignals, type AccountNeuronView } from "@/ai/astraura/mesh/signals";
import type { MeshState } from "@/ai/astraura/mesh/types";
import { agruparPorAparato } from "@/lib/network/agrupar-por-aparato";
import { AHORA, senal } from "@/lib/senales/__fixtures__/vivo";
import {
  UN_DIA_MS, clasificarMismoAparato, medidasDeGrupo, mismoAparatoPorHuella, separarVisibles, tipoRadioDe,
} from "../agrupar-aparatos";

const H = 3_600_000;
const MESH = { status: "idle", nodes: [], edges: [], remoteTopologies: [], self: null } as unknown as MeshState;
const MAC = "62d50afc-0000-4000-8000-000000000001";
const TABLETA = "e0b9faf2-0000-4000-8000-000000000003";
const HUELLA_MAC = "a1b2c3d4e5f60718";

function vista(o: Partial<AccountNeuronView> & { id: string }): AccountNeuronView {
  return { name: "MaggaBook", kind: "desktop", online: false, lastSeenMs: AHORA - 60_000, platform: "macOS", capabilities: [], isThisDevice: false, ...o };
}

/** La neurona MaggaBook con tres aparatos hermanos viejos (otros orígenes de la MISMA Mac). */
function maggabook(isThisDevice: boolean, huellas: [string | undefined, string | undefined, string | undefined], online = isThisDevice): AccountNeuronView {
  return vista({
    id: MAC, isThisDevice, online, lastSeenMs: online ? AHORA - 30_000 : AHORA - 9 * 24 * H,
    aparatos: [
      { id: "sync-mac-actual", nombre: "macos", plataforma: "macOS", visto: AHORA - 30_000, huella: HUELLA_MAC },
      { id: "sync-mac-chrome", nombre: "macos", plataforma: "macOS", visto: AHORA - 28 * H, huella: huellas[0] },
      { id: "sync-mac-vercel", nombre: "macos", plataforma: "macOS", visto: AHORA - 37 * H, huella: huellas[1] },
      { id: "sync-mac-viejo", nombre: "Aparato", plataforma: "macOS", visto: AHORA - 9 * 24 * H, huella: huellas[2] },
    ],
  });
}

describe("mismoAparatoPorHuella (huella de hardware + alias de fusión)", () => {
  const mac = (id: string, extra: Record<string, unknown> = {}) => ({
    id, name: "MaggaBook", capabilities: { platform: "macOS", cores: 8, memoryGb: 16, gpuRenderer: "ANGLE (Apple, Apple M1, OpenGL 4.1)", ...extra },
  });

  it("dos filas con el mismo hardware Y el mismo nombre de máquina son el mismo aparato; el móvil no", () => {
    const m = mismoAparatoPorHuella([
      mac("n-a", { maquina: "5f0c1d2e3a4b6c7d" }), mac("n-b", { maquina: "5f0c1d2e3a4b6c7d" }),
      { id: "n-movil", name: "Maggaphone", capabilities: { platform: "Android", cores: 8, gpuRenderer: "Adreno 730", pantalla: "1080x2400@3" } },
    ], {});
    expect(m.get("n-a")).toEqual(["n-a", "n-b"]);
    expect(m.get("n-b")).toEqual(["n-a", "n-b"]);
    expect(m.has("n-movil")).toBe(false);
  });

  it("(1221) mismo hardware SIN nombre de máquina no se funde: queda como candidato", () => {
    const r = clasificarMismoAparato([mac("n-a"), mac("n-b")], {});
    expect(r.fundidos.size).toBe(0);
    expect(r.candidatos.get("n-a")).toEqual(["n-b"]);
    expect(r.candidatos.get("n-b")).toEqual(["n-a"]);
  });

  it("(1221) un nombre de máquina genérico («localhost» de Android) no sirve para fundir", () => {
    const m = mismoAparatoPorHuella([mac("n-a", { maquina: "0edf7248537f0cfa" }), mac("n-b", { maquina: "0edf7248537f0cfa" })], {});
    expect(m.size).toBe(0);
  });

  it("no junta por el nombre: mismo nombre y hardware distinto son dos aparatos", () => {
    const m = mismoAparatoPorHuella([mac("n-a"), mac("n-b", { cores: 10 })], {});
    expect(m.size).toBe(0);
  });

  it("una neurona fusionada en otra apunta a la que se quedó", () => {
    const m = mismoAparatoPorHuella([{ id: "n-vieja", name: "MaggaBook", capabilities: {} }], { "n-vieja": { a: "n-nueva", ts: 1 } });
    expect(m.get("n-vieja")).toEqual(["n-nueva", "n-vieja"]);
  });
});

describe("(1221) dos iPhone idénticos de la misma cuenta, sin nombre de máquina", () => {
  const iphone = (id: string) => ({
    id, name: "iPhone", kind: "mobile", last_seen_at: new Date(AHORA - 60_000).toISOString(),
    capabilities: { platform: "iOS", cores: 6, memoryGb: 4, gpuRenderer: "Apple GPU", pantalla: "390x844@3" },
  });

  it("son dos entradas en Señales, no una", () => {
    const filas = [iphone("ip-uno"), iphone("ip-dos")];
    const r = clasificarMismoAparato(filas, {});
    expect(r.fundidos.size).toBe(0);
    const senales = collectDetectedSignals({
      mesh: MESH, includeExternal: false, now: AHORA,
      neurons: [
        vista({ id: TABLETA, name: "Maggaboard", isThisDevice: true, online: true, platform: "Android" }),
        ...filas.map((f) => vista({
          id: f.id, name: "iPhone", kind: "mobile", platform: "iOS", online: true,
          ...(r.fundidos.get(f.id) ? { mismoAparato: r.fundidos.get(f.id) } : {}),
        })),
      ],
    });
    const grupos = agruparPorAparato(senales, { miNeuronaId: TABLETA, nombreYo: "Maggaboard", ahora: AHORA });
    expect(grupos.filter((g) => g.nombre === "iPhone")).toHaveLength(2);
  });

  it("con un alias de fusión explícito sí son uno", () => {
    const m = mismoAparatoPorHuella([iphone("ip-uno"), iphone("ip-dos")], { "ip-dos": { a: "ip-uno", ts: 1 } });
    expect(m.get("ip-uno")).toEqual(["ip-dos", "ip-uno"]);
  });
});

describe("caso real 20-12: varias «MaggaBook · macOS» viejas", () => {
  it("vista desde la MISMA Mac: las de su huella se funden en «Tú» y la lista no repite MaggaBook", () => {
    const senales = collectDetectedSignals({
      mesh: MESH, includeExternal: false, now: AHORA, currentSyncId: "sync-mac-actual",
      neurons: [maggabook(true, [HUELLA_MAC, HUELLA_MAC, HUELLA_MAC])],
    });
    const grupos = agruparPorAparato(senales, { miNeuronaId: MAC, nombreYo: "MaggaBook", ahora: AHORA });
    const otros = grupos.filter((g) => !g.esYo);
    expect(otros).toHaveLength(0);
    expect(grupos[0].esYo).toBe(true);
    expect(grupos[0].antenas).toHaveLength(3);
  });

  it("sin huella (medios de navegador): se quedan como hermanos, pero ocultos por ser de hace más de un día", () => {
    const senales = collectDetectedSignals({
      mesh: MESH, includeExternal: false, now: AHORA, currentSyncId: "sync-mac-actual",
      neurons: [maggabook(true, [undefined, undefined, undefined])],
    });
    const grupos = agruparPorAparato(senales, { miNeuronaId: MAC, nombreYo: "MaggaBook", ahora: AHORA });
    expect(grupos.filter((g) => !g.esYo)).toHaveLength(3);
    const { visibles, ocultas } = separarVisibles(grupos, { ahora: AHORA });
    expect(visibles.map((g) => g.nombre)).toEqual(["MaggaBook"]);
    expect(ocultas).toHaveLength(3);
    // Con el control, aparecen.
    expect(separarVisibles(grupos, { ahora: AHORA, verDesconectados: true }).visibles).toHaveLength(4);
  });

  it("vista desde la tableta: la MaggaBook en línea con sus tres medios viejos de la misma huella es UNA entrada visible", () => {
    const senales = collectDetectedSignals({
      mesh: MESH, includeExternal: false, now: AHORA, currentSyncId: "sync-tableta",
      neurons: [
        vista({ id: TABLETA, name: "Maggaboard", isThisDevice: true, online: true, platform: "Android" }),
        // La Mac, vista desde la tableta: su fila del registro (en línea) y sus tres filas viejas de otros orígenes.
        vista({ id: MAC, online: true, lastSeenMs: AHORA - 30_000, mismoAparato: [MAC, "mac-chrome", "mac-vercel", "mac-viejo"] }),
        vista({ id: "mac-chrome", online: false, lastSeenMs: AHORA - 28 * H, mismoAparato: [MAC, "mac-chrome", "mac-vercel", "mac-viejo"] }),
        vista({ id: "mac-vercel", online: false, lastSeenMs: AHORA - 37 * H, mismoAparato: [MAC, "mac-chrome", "mac-vercel", "mac-viejo"] }),
        vista({ id: "mac-viejo", online: false, lastSeenMs: AHORA - 9 * 24 * H, mismoAparato: [MAC, "mac-chrome", "mac-vercel", "mac-viejo"] }),
      ],
    });
    const grupos = agruparPorAparato(senales, { miNeuronaId: TABLETA, nombreYo: "Maggaboard", ahora: AHORA });
    const { visibles } = separarVisibles(grupos, { ahora: AHORA });
    const macs = visibles.filter((g) => g.nombre === "MaggaBook");
    expect(macs).toHaveLength(1);
    expect(macs[0].antenas).toHaveLength(4);
  });

  it("si TODAS sus señales son de hace más de un día, la entrada única se oculta y el control la enseña", () => {
    const comun = [MAC, "mac-chrome"];
    const senales = collectDetectedSignals({
      mesh: MESH, includeExternal: false, now: AHORA,
      neurons: [
        vista({ id: TABLETA, name: "Maggaboard", isThisDevice: true, online: true }),
        vista({ id: MAC, lastSeenMs: AHORA - 28 * H, mismoAparato: comun }),
        vista({ id: "mac-chrome", lastSeenMs: AHORA - 37 * H, mismoAparato: comun }),
      ],
    });
    const grupos = agruparPorAparato(senales, { miNeuronaId: TABLETA, ahora: AHORA });
    expect(separarVisibles(grupos, { ahora: AHORA }).visibles.filter((g) => !g.esYo)).toHaveLength(0);
    const todas = separarVisibles(grupos, { ahora: AHORA, verDesconectados: true }).visibles.filter((g) => !g.esYo);
    expect(todas).toHaveLength(1);
  });
});

describe("separarVisibles", () => {
  it("lo oído hace menos de 24 h o en línea se ve; lo que no tiene fecha no se esconde", () => {
    const grupos = agruparPorAparato([
      senal("ble:reciente", { antenna: "ble", lastHeard: AHORA - 2 * H }),
      senal("ble:viejo", { antenna: "ble", lastHeard: AHORA - UN_DIA_MS - 1 }),
      senal("ble:sin-fecha", { antenna: "ble", lastHeard: null }),
    ], { ahora: AHORA });
    const { visibles, ocultas } = separarVisibles(grupos, { ahora: AHORA });
    expect(visibles.flatMap((g) => g.antenas.map((a) => a.senal.id)).sort()).toEqual(["ble:reciente", "ble:sin-fecha"]);
    expect(ocultas.flatMap((g) => g.antenas.map((a) => a.senal.id))).toEqual(["ble:viejo"]);
  });
});

describe("medidasDeGrupo: las medidas reales de sus antenas", () => {
  it("toma el RSSI de su mejor antena, con el tipo de radio de esa antena", () => {
    const [, g] = agruparPorAparato([
      senal("ble:x", { antenna: "ble", metrics: [{ label: "RSSI", value: "-71 dBm" }], placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector", distanceM: null, accuracyM: null, detail: "" } }),
    ], { ahora: AHORA });
    const m = medidasDeGrupo(g);
    expect(m.rssiDbm).toBe(-71);
    expect(m.tipoRadio).toBe("ble");
  });

  it("el GPS de los dos extremos (colocación gps) manda y trae su rumbo", () => {
    const [, g] = agruparPorAparato([
      senal("lora:9", { placement: { angleRad: 1.2, radiusFrac: 0.6, accuracyFrac: 0.03, mode: "gps", distanceM: 900, accuracyM: 35, detail: "" } }),
    ], { ahora: AHORA });
    expect(medidasDeGrupo(g).gpsCalculado).toEqual({ distanciaM: 900, angulo: 1.2, precisionM: 35 });
  });

  it("ida y vuelta del enlace vivo y saltos de la malla o del relevo", () => {
    const [, g] = agruparPorAparato([
      senal("neuron:n9", { antenna: "account", starseed: { via: "neuron-registry", sourceId: "n9", name: "Maggabox", ownAccount: true, capabilities: [] }, placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector", distanceM: null, accuracyM: null, detail: "" } }),
    ], { ahora: AHORA });
    const enlaces = new Map([["neuron:n9", { clase: "p2p-red-local" as const, etiqueta: "", latenciaMs: 14 }]]);
    expect(medidasDeGrupo(g, { enlaces }).rttMs).toBe(14);
    expect(medidasDeGrupo(g, { relevos: new Map([["n9", "e0b9faf2"]]) }).saltos).toBe(2);
  });

  it("lo que oye otra neurona y la cuenta de saltos del paquete LoRa", () => {
    const [, g] = agruparPorAparato([senal("lora:5", { metrics: [{ label: "Saltos", value: "3" }], placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector", distanceM: null, accuracyM: null, detail: "" } })], { ahora: AHORA });
    expect(medidasDeGrupo(g).saltos).toBe(3);
    const [, r] = agruparPorAparato([senal("remoto:nX:ble:z", { antenna: "ble", placement: { angleRad: 0, radiusFrac: 0.5, accuracyFrac: 0.3, mode: "sector", distanceM: null, accuracyM: null, detail: "" } })], { ahora: AHORA });
    expect(medidasDeGrupo(r).saltos).toBe(1);
  });

  it("tipoRadioDe: BLE, Wi-Fi/LAN, LoRa", () => {
    expect(tipoRadioDe(senal("ble:1", { antenna: "ble" }))).toBe("ble");
    expect(tipoRadioDe(senal("lora:1"))).toBe("lora");
    expect(tipoRadioDe(senal("lan:10.0.0.2", { antenna: "ip" }))).toBe("wifi");
  });
});
