/**
 * Pestaña «Antenas y señales» · lógica pura: inventario de antenas, bandas regionales, selector inteligente
 * de preset, bandas simultáneas e inventario de señales (detectSignals) con datos vacíos o raros.
 * Fuente de las bandas: firmware oficial de Meshtastic (RadioInterface.cpp), citada en antennas.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  PRESET_ORDER, PRESET_SPECS, REGION_BANDS, antennaInventory, estimateDistanceMeters, recommendPreset,
} from "../antennas";
import { activeBandCount, describeBands } from "../bands";
import { controllableCount, detectSignals } from "../signals";
import { getMeshState, resetMeshState, setMeshState, upsertMeshNode } from "../store";

beforeEach(() => resetMeshState());
afterEach(() => { vi.unstubAllGlobals(); resetMeshState(); });

describe("inventario de antenas", () => {
  it("dice la verdad: solo el LoRa conectado y el BLE son controlables; Wi-Fi y celular no", () => {
    const con = antennaInventory("EU_868", true);
    expect(con.map((a) => a.id)).toEqual(["lora", "wifi", "bluetooth", "cellular"]);
    expect(con.find((a) => a.id === "lora")?.controllable).toBe(true);
    expect(con.find((a) => a.id === "wifi")?.controllable).toBe(false);
    expect(con.find((a) => a.id === "cellular")?.controllable).toBe(false);
    const sin = antennaInventory("EU_868", false);
    expect(sin[0].controllable).toBe(false);
    expect(sin[0].label).toContain("sin conectar");
  });

  it("una región nula, vacía o desconocida cae a «sin configurar», sin lanzar", () => {
    for (const r of [null, "", "MARTE_999"]) {
      const lora = antennaInventory(r, true)[0];
      expect(lora.bands).toContain("902–928 MHz");
      expect(lora.bands).toContain("UNSET");
    }
  });

  it("cada región trae un rango coherente (inicio < fin) y un duty entre 1 y 100", () => {
    for (const [clave, b] of Object.entries(REGION_BANDS)) {
      expect(b.key).toBe(clave);
      expect(b.freqStartMhz).toBeLessThan(b.freqEndMhz);
      expect(b.dutyPct).toBeGreaterThanOrEqual(1);
      expect(b.dutyPct).toBeLessThanOrEqual(100);
      expect(b.powerDbm).toBeGreaterThan(0);
    }
  });
});

describe("presets del módem", () => {
  it("el orden canónico lista cada preset una vez y de más velocidad a más alcance", () => {
    expect(new Set(PRESET_ORDER).size).toBe(PRESET_ORDER.length);
    for (const k of PRESET_ORDER) expect(PRESET_SPECS[k]).toBeDefined();
    const kbps = PRESET_ORDER.map((k) => PRESET_SPECS[k].kbps);
    expect([...kbps].sort((a, b) => b - a)).toEqual(kbps);
    const alcance = PRESET_ORDER.map((k) => PRESET_SPECS[k].range);
    expect([...alcance].sort((a, b) => a - b)).toEqual(alcance);
  });
});

describe("selector inteligente de preset (recommendPreset)", () => {
  const ctx = (o: Partial<Parameters<typeof recommendPreset>[1]> = {}) => ({ avgSnr: null, onlineNodes: 0, channelUtilPct: null, region: "US", ...o });

  it("distancia, equilibrio y velocidad dan el preset de su objetivo", () => {
    expect(recommendPreset("distancia", ctx(), "LONG_FAST").presetKey).toBe("LONG_MODERATE");
    expect(recommendPreset("equilibrio", ctx(), "LONG_FAST").presetKey).toBe("MEDIUM_FAST");
    expect(recommendPreset("velocidad", ctx(), "LONG_FAST").presetKey).toBe("SHORT_TURBO");
  });

  it("en una región con duty cycle (EU_868) o sin configurar nunca recomienda un preset no universal", () => {
    for (const region of ["EU_868", "UNSET", "UA_868", "TH"]) {
      for (const goal of ["auto", "distancia", "equilibrio", "velocidad"] as const) {
        const r = recommendPreset(goal, ctx({ region, avgSnr: 9, onlineNodes: 8, channelUtilPct: 60 }), null);
        expect(PRESET_SPECS[r.presetKey].universal).toBe(true);
      }
    }
    expect(recommendPreset("velocidad", ctx({ region: "EU_868" }), null).presetKey).toBe("SHORT_FAST");
  });

  it("auto: sin vecinos o con señal débil prioriza alcance; malla densa y cargada prioriza capacidad", () => {
    expect(recommendPreset("auto", ctx({ onlineNodes: 0 }), null).presetKey).toBe("LONG_FAST");
    expect(recommendPreset("auto", ctx({ onlineNodes: 3, avgSnr: -14 }), null).reason).toContain("muy débiles");
    expect(recommendPreset("auto", ctx({ onlineNodes: 7, avgSnr: 2, channelUtilPct: 40 }), null).presetKey).toBe("MEDIUM_FAST");
    expect(recommendPreset("auto", ctx({ onlineNodes: 3, avgSnr: 8 }), null).presetKey).toBe("MEDIUM_SLOW");
    expect(recommendPreset("auto", ctx({ onlineNodes: 3, avgSnr: 0 }), null).presetKey).toBe("LONG_FAST");
  });

  it("`changes` compara contra el preset actual; un preset actual desconocido cuenta como LONG_FAST", () => {
    expect(recommendPreset("distancia", ctx(), "LONG_MODERATE").changes).toBe(false);
    expect(recommendPreset("distancia", ctx(), "LONG_FAST").changes).toBe(true);
    expect(recommendPreset("auto", ctx(), "PRESET_INVENTADO").changes).toBe(false);
    expect(recommendPreset("auto", ctx(), "UNSET").changes).toBe(false);
  });

  it("entradas raras (NaN, util negativa, SNR infinito) no lanzan y devuelven un preset que existe", () => {
    for (const avgSnr of [NaN, Infinity, -Infinity, null]) {
      const r = recommendPreset("auto", ctx({ avgSnr, onlineNodes: 4, channelUtilPct: -5 }), null);
      expect(PRESET_SPECS[r.presetKey]).toBeDefined();
      expect(typeof r.reason).toBe("string");
    }
  });
});

describe("distancia estimada por SNR (para el mapa)", () => {
  it("sigue la tabla documentada y se acota a 30 m – 6 km", () => {
    expect(estimateDistanceMeters(10)).toBe(100);
    expect(estimateDistanceMeters(0)).toBe(316);
    expect(estimateDistanceMeters(-10)).toBe(1000);
    expect(estimateDistanceMeters(-20)).toBe(3162);
    expect(estimateDistanceMeters(40)).toBe(30);
    expect(estimateDistanceMeters(-80)).toBe(6000);
  });
  it("sin dato (null, undefined, NaN, ±Infinity) devuelve el anillo medio, no un número inventado distinto", () => {
    for (const v of [null, undefined, NaN, Infinity, -Infinity]) expect(estimateDistanceMeters(v)).toBe(800);
  });
});

describe("bandas simultáneas (describeBands)", () => {
  const opts = (o = {}) => ({ wifiHealthy: true, hasAccount: true, nearbyCount: 2, activePreset: "LONG_FAST", relayKey: true, ...o });

  it("sin radio: LoRa inactiva y se dice por qué; contador de activas coherente", () => {
    const b = describeBands(getMeshState(), opts());
    expect(b.map((x) => x.id)).toEqual(["lora", "server", "relay", "ble"]);
    expect(b[0].active).toBe(false);
    expect(b[0].detail).toContain("Sin radio");
    expect(activeBandCount(b)).toBe(b.filter((x) => x.active).length);
    expect(activeBandCount(b)).toBe(2); // servidor + relé
  });

  it("sin sesión ni red externa: servidor y relé apagados con su motivo", () => {
    const b = describeBands(getMeshState(), opts({ hasAccount: false, relayKey: false }));
    expect(b.find((x) => x.id === "server")?.detail).toContain("Sin sesión");
    expect(b.find((x) => x.id === "relay")?.active).toBe(false);
    const sinRed = describeBands(getMeshState(), opts({ wifiHealthy: false }));
    expect(sinRed.find((x) => x.id === "server")?.detail).toContain("no disponible");
  });

  it("con radio por BLE listo y 2 vecinos: LoRa y BLE activas, vecinos contados sin contar el propio nodo", () => {
    setMeshState({ status: "ready", transport: "ble", region: "EU_868" });
    upsertMeshNode({ num: 1, isSelf: true });
    upsertMeshNode({ num: 2 });
    upsertMeshNode({ num: 3 });
    const b = describeBands(getMeshState(), opts({ activePreset: "MEDIUM_FAST" }));
    expect(b[0].active).toBe(true);
    expect(b[0].metrics.find((m) => m.key === "Vecinos")?.value).toBe("2 en línea");
    expect(b[0].metrics.find((m) => m.key === "Preset")?.value).toContain("Medium Fast");
    expect(b.find((x) => x.id === "ble")?.active).toBe(true);
  });

  it("un preset activo desconocido se muestra como «—», no como undefined", () => {
    const b = describeBands(getMeshState(), opts({ activePreset: "UNSET" }));
    expect(b[0].metrics.find((m) => m.key === "Preset")?.value).toBe("—");
    expect(b[0].metrics.find((m) => m.key === "Alcance/Cap.")?.value).toBe("—");
  });
});

describe("inventario de señales de la neurona (detectSignals)", () => {
  it("en un navegador sin GPS, serie ni NFC lista las ocho antenas, y las que no existen salen «sin API» sin acciones", async () => {
    const lista = await detectSignals(getMeshState());
    expect(lista.map((s) => s.kind)).toEqual(["mesh", "gps", "bluetooth", "serial", "nfc", "wifi", "cellular", "telephony"]);
    const nfc = lista.find((s) => s.kind === "nfc")!;
    expect(nfc.status).toBe("unsupported");
    expect(nfc.actions).toEqual([]);
    expect(nfc.controllable).toBe(false);
    const tel = lista.find((s) => s.kind === "telephony")!;
    expect(tel.status).toBe("info");
    expect(tel.controllable).toBe(false);
    // Honestidad: wifi/celular nunca se presentan como controlables desde la web.
    expect(lista.find((s) => s.kind === "wifi")!.controllable).toBe(false);
    expect(lista.find((s) => s.kind === "cellular")!.controllable).toBe(false);
  });

  it("la malla dice «disponible» sin radio y «activa» con radio, contando bien el singular y el plural", async () => {
    let mesh = (await detectSignals(getMeshState())).find((s) => s.kind === "mesh")!;
    expect(mesh.status).toBe("available");
    expect(mesh.detail).toContain("Sin radio");
    setMeshState({ status: "ready", transport: "serial", region: "US" });
    upsertMeshNode({ num: 1, isSelf: true });
    upsertMeshNode({ num: 2 });
    mesh = (await detectSignals(getMeshState())).find((s) => s.kind === "mesh")!;
    expect(mesh.status).toBe("active");
    expect(mesh.detail).toContain("1 nodo al alcance");
    upsertMeshNode({ num: 3 });
    mesh = (await detectSignals(getMeshState())).find((s) => s.kind === "mesh")!;
    expect(mesh.detail).toContain("2 nodos al alcance");
  });

  it("GPS: según el permiso es activa / apagada / disponible, y apagada no ofrece acciones", async () => {
    const consulta = (estado: string) => vi.fn(async () => ({ state: estado }));
    vi.stubGlobal("navigator", { ...navigator, geolocation: {}, permissions: { query: consulta("granted") } });
    expect((await detectSignals(getMeshState())).find((s) => s.kind === "gps")!.status).toBe("active");
    vi.stubGlobal("navigator", { ...navigator, geolocation: {}, permissions: { query: consulta("denied") } });
    const off = (await detectSignals(getMeshState())).find((s) => s.kind === "gps")!;
    expect(off.status).toBe("off");
    expect(off.actions).toEqual([]);
    vi.stubGlobal("navigator", { ...navigator, geolocation: {}, permissions: { query: consulta("prompt") } });
    const disp = (await detectSignals(getMeshState())).find((s) => s.kind === "gps")!;
    expect(disp.status).toBe("available");
    expect(disp.actions).toEqual(["Ubicar esta neurona"]);
  });

  it("si permissions.query lanza (navegador que no conoce «geolocation»), no se rompe el inventario", async () => {
    vi.stubGlobal("navigator", { ...navigator, geolocation: {}, permissions: { query: () => { throw new Error("no soportado"); } } });
    const gps = (await detectSignals(getMeshState())).find((s) => s.kind === "gps")!;
    expect(gps.status).toBe("available");
  });

  it("controllableCount solo cuenta lo controlable que está activo o disponible", async () => {
    const lista = await detectSignals(getMeshState());
    const esperado = lista.filter((s) => s.controllable && (s.status === "active" || s.status === "available")).length;
    expect(controllableCount(lista)).toBe(esperado);
    expect(controllableCount([])).toBe(0);
  });
});
