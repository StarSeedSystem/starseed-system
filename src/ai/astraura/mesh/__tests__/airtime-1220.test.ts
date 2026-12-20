/**
 * SIM1220-D5 · tiempo en el aire LoRa con la fórmula de Semtech y presupuesto por trozo.
 * Valores de referencia: calculadora de Semtech (SX1276 §4.1.1.6 / LoRa Calculator) con preámbulo 8, cabecera
 * explícita, CRC y payload de 13 B a 125 kHz y CR 4/5 (la tabla de tiempos de LoRaWAN EU868 que publican
 * Semtech y TTN): SF7 46,336 · SF8 82,432 · SF9 164,864 · SF10 288,768 · SF11 577,536 · SF12 1 155,072 ms
 * (SF11 y SF12 con LDRO).
 */
import { describe, expect, it } from "vitest";
import { MESHTASTIC_PRESET_LORA, MESHTASTIC_SOBRECARGA_BYTES, airtimeTramaMeshtasticMs, loraAirtimeMs } from "../airtime";
import { AIRTIME_MS_PER_CHUNK_BY_PRESET, AIRTIME_MS_PER_CHUNK_PRUDENTE, MESH_MAX_FRAME_BYTES } from "../constants";
import { PRESETS_MESHTASTIC } from "@/lib/network/radios/meshtastic";
import { tiempoEnAireLoraMs } from "@/lib/network/radios/modulaciones";

describe("SIM1220-D5 · loraAirtimeMs (fórmula de Semtech)", () => {
  it.each([
    [7, 46.336],
    [8, 82.432],
    [9, 164.864],
    [10, 288.768],
    [11, 577.536],
    [12, 1155.072],
  ])("SF%i/125 kHz/4-5, 13 B, preámbulo 8 → %f ms (calculadora de Semtech)", (sf, ms) => {
    expect(loraAirtimeMs({ sf, bwKhz: 125, cr: 5, preambulo: 8 }, 13)).toBeCloseTo(ms, 3);
  });

  it("LDRO automático solo con símbolo ≥ 16 ms y forzable", () => {
    // SF11/125: símbolo 16,384 ms → LDRO; sin él la carga cabe en menos símbolos
    const conLdro = loraAirtimeMs({ sf: 11, bwKhz: 125, cr: 5, preambulo: 8 }, 200);
    expect(loraAirtimeMs({ sf: 11, bwKhz: 125, cr: 5, preambulo: 8, ldro: false }, 200)).toBeLessThan(conLdro);
    // SF11/250: símbolo 8,192 ms → sin LDRO
    expect(loraAirtimeMs({ sf: 11, bwKhz: 250, cr: 5, preambulo: 8 }, 13)).toBeCloseTo(
      loraAirtimeMs({ sf: 11, bwKhz: 250, cr: 5, preambulo: 8, ldro: false }, 13), 6);
  });

  it("preámbulo de Meshtastic (16 símbolos) por defecto y cabecera implícita/CRC apagado reducen el aire", () => {
    const p = { sf: 9, bwKhz: 125, cr: 5 };
    const tSim = 2 ** 9 / 125; // ms
    expect(loraAirtimeMs(p, 13) - loraAirtimeMs({ ...p, preambulo: 8 }, 13)).toBeCloseTo(8 * tSim, 6);
    expect(loraAirtimeMs({ ...p, cabeceraExplicita: false }, 50)).toBeLessThan(loraAirtimeMs(p, 50));
    expect(loraAirtimeMs({ ...p, crc: false }, 50)).toBeLessThan(loraAirtimeMs(p, 50));
  });

  it("parámetros imposibles → 0 (no se inventa)", () => {
    expect(loraAirtimeMs({ sf: 13, bwKhz: 125, cr: 5 }, 10)).toBe(0);
    expect(loraAirtimeMs({ sf: 7, bwKhz: 0, cr: 5 }, 10)).toBe(0);
    expect(loraAirtimeMs({ sf: 7, bwKhz: 125, cr: 9 }, 10)).toBe(0);
    expect(loraAirtimeMs({ sf: 7, bwKhz: 125, cr: 5 }, -1)).toBe(0);
  });

  it("coincide con tiempoEnAireLoraMs de radios/modulaciones.ts con el mismo preámbulo (las dos copias de la fórmula no divergen)", () => {
    for (const p of PRESETS_MESHTASTIC) {
      for (const bytes of [10, 100, 200, 224]) {
        expect(loraAirtimeMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr, preambulo: 8 }, bytes), `${p.clave}/${bytes}`)
          .toBeCloseTo(tiempoEnAireLoraMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr, bytes }), 2);
      }
    }
  });
});

describe("SIM1220-D5 · presupuesto de aire por trozo de cada preset de Meshtastic", () => {
  it("los presets del módulo de aire son los mismos (SF/BW/CR) que los de radios/meshtastic.ts", () => {
    for (const p of PRESETS_MESHTASTIC) expect(MESHTASTIC_PRESET_LORA[p.clave], p.clave).toEqual({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr });
    expect(Object.keys(MESHTASTIC_PRESET_LORA).sort()).toEqual(PRESETS_MESHTASTIC.map((p) => p.clave).sort());
  });

  it("ningún preset subestima: el ms por trozo ≥ fórmula (preámbulo 16, trozo de 200 B + sobrecarga de Meshtastic)", () => {
    for (const p of PRESETS_MESHTASTIC) {
      const formula = loraAirtimeMs({ sf: p.sf, bwKhz: p.bwKhz, cr: p.cr }, MESH_MAX_FRAME_BYTES + MESHTASTIC_SOBRECARGA_BYTES);
      expect(AIRTIME_MS_PER_CHUNK_BY_PRESET[p.clave], p.clave).toBeGreaterThanOrEqual(formula);
    }
  });

  it("LONG_MODERATE y LONG_SLOW ya no se quedan en la mitad: ≥ 6 230 y ≥ 11 150 ms (antes 3 200 y 4 500)", () => {
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_MODERATE).toBeGreaterThanOrEqual(6_230);
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_SLOW).toBeGreaterThanOrEqual(11_150);
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_MODERATE).toBe(airtimeTramaMeshtasticMs("LONG_MODERATE", MESH_MAX_FRAME_BYTES));
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_SLOW).toBe(airtimeTramaMeshtasticMs("LONG_SLOW", MESH_MAX_FRAME_BYTES));
  });

  it("LONG_TURBO tiene entrada propia por fórmula; donde el suelo prudente ya sobreestimaba se conserva (UNSET = 2 000)", () => {
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_TURBO).toBe(airtimeTramaMeshtasticMs("LONG_TURBO", MESH_MAX_FRAME_BYTES));
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.LONG_FAST).toBe(AIRTIME_MS_PER_CHUNK_PRUDENTE.LONG_FAST);
    expect(AIRTIME_MS_PER_CHUNK_BY_PRESET.UNSET).toBe(2_000);
    expect(airtimeTramaMeshtasticMs("NO_EXISTE", 200)).toBeNull();
  });
});
