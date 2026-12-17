import { describe, expect, it } from "vitest";
import { antenaDeInventario, migrarRadios, regionesPorPais, VERSION_RADIOS } from "../persistencia-ui";
import { juntarLecturas, lecturasDeRadioLocal, frecuenciaCanalWifiKhz, FUENTE_WIFI_SISTEMA } from "../lecturas-fuentes";
import type { RadioLocal } from "@/lib/mando/radio-local-tipos";

describe("regionesPorPais", () => {
  it("mapea países y avisa cuando no conoce el país", () => {
    expect(regionesPorPais("es")).toEqual({ regionLora: "EU_868", regionWifi: "EU", conocida: true });
    expect(regionesPorPais("US").regionLora).toBe("US");
    expect(regionesPorPais("JP").regionWifi).toBe("JP");
    expect(regionesPorPais(undefined).conocida).toBe(false);
  });
});

describe("migrarRadios", () => {
  it("neurona sin nada guardado: automático, detector encendido, sin antenas", () => {
    const m = migrarRadios(undefined, { neuronaId: "n1", pais: "ES" });
    expect(m.valor.version).toBe(VERSION_RADIOS);
    expect(m.valor.config.automatico).toBe(true);
    expect(m.valor.detectorActivo).toBe(true);
    expect(m.valor.config.antenas).toEqual([]);
    expect(m.cambio).toBe(false);
  });

  it("trae las antenas del inventario existente y quita las «inv:» que ya no están, sin tocar las manuales", () => {
    const inv = [{ id: "a1", kind: "lora-gateway", label: "Gateway", band: "868" }, { id: "a2", kind: "wifi-ap", label: "AP", band: "5 GHz" }, { id: "a3", kind: "satellite", label: "Sat" }];
    const m1 = migrarRadios(undefined, { neuronaId: "n1", inventario: inv });
    expect(m1.valor.config.antenas.map((a) => [a.id, a.clase])).toEqual([["inv:a1", "lora-subghz"], ["inv:a2", "wifi-5g"], ["inv:a3", "satelite"]]);
    expect(m1.cambio).toBe(true);
    const guardado = { ...m1.valor, config: { ...m1.valor.config, antenas: [...m1.valor.config.antenas, { id: "mia", clase: "ble", etiqueta: "Mi BLE" }] } };
    const m2 = migrarRadios(JSON.parse(JSON.stringify(guardado)), { neuronaId: "n1", inventario: [inv[0]] });
    expect(m2.valor.config.antenas.map((a) => a.id).sort()).toEqual(["inv:a1", "mia"]);
  });

  it("valores viejos o rotos no rompen: se conserva lo que se entiende y se anota el resto", () => {
    expect(migrarRadios("basura", { neuronaId: "n1" }).notas[0]).toMatch(/rota/);
    expect(migrarRadios({ version: 0 }, { neuronaId: "n1" }).notas[0]).toMatch(/otra versión/);
    const m = migrarRadios({
      version: 1, detectorActivo: false,
      config: { version: 1, regionLora: "MARTE", regionWifi: "JP", automatico: false, antenas: [{ id: "x", clase: "lora-subghz", etiqueta: "L", reticulum: { puerto: "/dev/ttyUSB0", redFrase: "secreto" }, pila: "reticulum" }, { id: "", clase: "ble" }, { id: "y", clase: "marciana" }] },
      ajustes: { x: { presetLora: "LONG_FAST", potenciaDbm: "no-es-numero", canalNumero: 5 }, fantasma: { potenciaDbm: 1 } },
      prioridades: { x: { voz: "alta", video: "raro" } },
    }, { neuronaId: "n1", pais: "ES" });
    expect(m.valor.config.regionLora).toBe("EU_868");
    expect(m.valor.config.regionWifi).toBe("JP");
    expect(m.valor.config.automatico).toBe(false);
    expect(m.valor.detectorActivo).toBe(false);
    expect(m.valor.config.antenas.map((a) => a.id)).toEqual(["x"]);
    expect(m.valor.ajustes).toEqual({ x: { presetLora: "LONG_FAST", canalNumero: 5 } });
    expect(m.valor.prioridades.x).toEqual({ voz: "alta" });
    expect(m.valor.config.antenas[0].reticulum).toEqual({ puerto: "/dev/ttyUSB0" });
    expect(m.notas.join(" ")).toMatch(/frase de red guardada en claro/);
    expect(m.notas.join(" ")).toMatch(/MARTE/);
    expect(m.cambio).toBe(true);
  });

  it("antenaDeInventario ignora tipos que no son una clase conocida", () => {
    expect(antenaDeInventario({ id: "z", kind: "ovni", label: "?" })).toBeNull();
  });
});

describe("lecturas-fuentes", () => {
  const radio = (extra: Partial<RadioLocal["wifi"] & object> = {}): RadioLocal => ({
    v: 1, at: 1_800_000_000_000,
    wifi: { interfaz: "en0", estado: "conectado", tarjeta: null, actual: { ssid: null, canal: 36, banda: "5 GHz", anchoMHz: 80, phy: null, seguridad: null, rssiDbm: -50, ruidoDbm: -92, velocidadMbps: null, mcs: null, pais: null },
      cercanas: [
        { ssid: null, canal: 6, banda: "2,4 GHz", anchoMHz: 20, phy: null, seguridad: null, rssiDbm: -70, ruidoDbm: -95 },
        { ssid: null, canal: null, banda: "2,4 GHz", anchoMHz: 20, phy: null, seguridad: null, rssiDbm: -60, ruidoDbm: null },
        { ssid: null, canal: 1, banda: "2,4 GHz", anchoMHz: null, phy: null, seguridad: null, rssiDbm: null, ruidoDbm: null },
      ], ...extra },
    bluetooth: null,
  });
  it("frecuencias de canal según IEEE 802.11", () => {
    expect(frecuenciaCanalWifiKhz("2,4 GHz", 1)).toBe(2412000);
    expect(frecuenciaCanalWifiKhz("2,4 GHz", 14)).toBe(2484000);
    expect(frecuenciaCanalWifiKhz("5 GHz", 36)).toBe(5180000);
    expect(frecuenciaCanalWifiKhz("6 GHz", 5)).toBe(5975000);
    expect(frecuenciaCanalWifiKhz("2,4 GHz", 20)).toBeNull();
    expect(frecuenciaCanalWifiKhz(null, 6)).toBeNull();
  });
  it("solo convierte redes con canal, banda y RSSI, con la hora de la lectura", () => {
    const l = lecturasDeRadioLocal(radio());
    expect(l).toHaveLength(2);
    expect(l[0]).toMatchObject({ frecuenciaKhz: 5180000, anchoKhz: 80000, potenciaDbm: -50, fuente: FUENTE_WIFI_SISTEMA, medidoEn: 1_800_000_000_000, origen: "medida" });
    expect(lecturasDeRadioLocal(null)).toEqual([]);
  });
  it("juntarLecturas dice qué fuente aportó y cuál no está disponible y por qué", () => {
    const j = juntarLecturas({ radioLocal: null, radioLocalDisponible: false, senales: [], senalesEstado: "sin-sesion", senalesMotivo: "no hay sesión" });
    expect(j.lecturas).toEqual([]);
    expect(j.fuentes.map((f) => f.estado)).toEqual(["no-disponible", "no-disponible"]);
    expect(j.fuentes[1].motivo).toBe("no hay sesión");
    const k = juntarLecturas({ radioLocal: radio(), radioLocalDisponible: true, senales: [], senalesEstado: "ok" });
    expect(k.fuentes[0]).toMatchObject({ estado: "con-lecturas", lecturas: 2 });
    expect(k.fuentes[1].estado).toBe("sin-lecturas");
  });
});
