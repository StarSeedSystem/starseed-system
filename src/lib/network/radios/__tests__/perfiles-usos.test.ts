import { describe, expect, it } from "vitest";
import { canalesLora, canalesValidos, claseDeAntenaExistente, perfilAntena, regionLoraDe, regionWifiDe } from "../perfiles-antena";
import { aptitudParaUso, REQUISITOS_USO, usosPorPrioridad } from "../usos";
import { CLASES_ANTENA, USOS_DATO } from "../tipos";

describe("perfiles por clase de antena", () => {
  it("toda clase devuelve un perfil sin lanzar, con fuente escrita", () => {
    for (const c of CLASES_ANTENA) {
      const p = perfilAntena(c, "EU_868");
      expect(p.clase).toBe(c);
      expect(p.fuente.length, c).toBeGreaterThan(10);
    }
  });
  it("Wi-Fi: los canales cambian por región (UE 13, EE. UU. 11 en 2,4 GHz)", () => {
    expect(perfilAntena("wifi-2g4", "EU").canales.length).toBe(13);
    expect(perfilAntena("wifi-2g4", "US").canales.length).toBe(11);
    expect(perfilAntena("wifi-6g", "US").canales.length).toBeGreaterThan(perfilAntena("wifi-6g", "EU").canales.length);
  });
  it("Wi-Fi 5 GHz marca DFS en los canales 52–144", () => {
    const c = perfilAntena("wifi-5g", "EU").canales;
    expect(c.find((x) => x.numero === 36)?.dfs).toBeUndefined();
    expect(c.find((x) => x.numero === 100)?.dfs).toBe(true);
  });
  it("región desconocida: perfil vacío y no reconocido (no se inventa)", () => {
    const p = perfilAntena("lora-subghz", "MARTE");
    expect(p.regionReconocida).toBe(false);
    expect(p.canales).toHaveLength(0);
  });
  it("BLE: 40 canales de 2 MHz desde 2402 MHz", () => {
    const p = perfilAntena("ble", "global");
    expect(p.canales).toHaveLength(40);
    expect(p.canales[0].frecuenciaKhz).toBe(2402000);
    expect(p.canales[39].frecuenciaKhz).toBe(2480000);
  });
  it("satélite: vacío y no controlable", () => {
    const p = perfilAntena("satelite", "EU");
    expect(p.canales).toHaveLength(0);
    expect(p.controlable).toBe(false);
    expect(p.modulaciones).toHaveLength(0);
  });
  it("radioaficionado: indicativo obligatorio y sin cifrado; celular, UWB y NFC no se controlan", () => {
    for (const c of ["hf", "vhf", "uhf"] as const) {
      const p = perfilAntena(c, "EU");
      expect(p.requiereIndicativo, c).toBe(true);
      expect(p.cifradoPermitido, c).toBe(false);
    }
    for (const c of ["celular", "uwb", "nfc"] as const) expect(perfilAntena(c, "EU").controlable, c).toBe(false);
  });
  it("LoRa: EU_868 tiene ciclo legal del 10 % o menos y US 100 %", () => {
    expect(perfilAntena("lora-subghz", "EU_868").dutyPct!).toBeLessThanOrEqual(10);
    expect(perfilAntena("lora-subghz", "US").dutyPct).toBe(100);
  });
  it("regiones: EU_868 es EU para Wi-Fi y las regiones LoRa solo existen si son conocidas", () => {
    expect(regionWifiDe("EU_868")).toBe("EU");
    expect(regionWifiDe("US")).toBe("US");
    expect(regionWifiDe("ZZ")).toBeNull();
    expect(regionLoraDe("us")).toBe("US");
    expect(regionLoraDe("UNSET")).toBeNull();
  });
  it("clase a partir del tipo que ya modela el sistema", () => {
    expect(claseDeAntenaExistente("lora")).toBe("lora-subghz");
    expect(claseDeAntenaExistente("lora", "2.4 GHz")).toBe("lora-2g4");
    expect(claseDeAntenaExistente("wifi-ap", "5 GHz")).toBe("wifi-5g");
    expect(claseDeAntenaExistente("cell-tower")).toBe("celular");
    expect(claseDeAntenaExistente("inventado")).toBeNull();
  });
});

describe("canales válidos", () => {
  it("LoRa US: LongFast (250 kHz) tiene 104 ranuras y la 20.ª está a 906,875 MHz", () => {
    const c = canalesLora("US", 250);
    expect(c.length).toBe(104);
    expect(c[19].frecuenciaKhz).toBe(906875);
  });
  it("LoRa: a más ancho, menos ranuras", () => {
    expect(canalesLora("US", 500).length).toBeLessThan(canalesLora("US", 250).length);
    expect(canalesLora("US", 125).length).toBeGreaterThan(canalesLora("US", 250).length);
  });
  it("LoRa de ancho que no cabe o región falsa: vacío", () => {
    expect(canalesLora("NOEXISTE", 250)).toHaveLength(0);
    expect(canalesValidos("lora-subghz", "NOEXISTE", 250)).toHaveLength(0);
  });
  it("Wi-Fi 5 GHz a 80 MHz: solo canales cuyos bloques completos son legales", () => {
    const todos = canalesValidos("wifi-5g", "EU").length;
    const a80 = canalesValidos("wifi-5g", "EU", 80000);
    expect(a80.length).toBeGreaterThan(0);
    expect(a80.length).toBeLessThanOrEqual(todos);
  });
  it("Wi-Fi 2,4 GHz a 40 MHz excluye el 14 y los canales de borde sin pareja", () => {
    const a40 = canalesValidos("wifi-2g4", "EU", 40000).map((c) => c.numero);
    expect(a40).not.toContain(14);
    expect(a40).toContain(1);
  });
});

describe("usos: requisitos y aptitud", () => {
  it("todos los usos tienen requisito con fuente y se distingue estándar de criterio", () => {
    for (const u of USOS_DATO) {
      const r = REQUISITOS_USO[u];
      expect(r.fuente.length).toBeGreaterThan(5);
      expect(["estandar", "criterio"]).toContain(r.tipo);
    }
    expect(REQUISITOS_USO.voz.tipo).toBe("estandar");
    expect(REQUISITOS_USO.video.tipo).toBe("criterio");
  });
  it("niveles: óptima, apta, limitada y no apta por tasa", () => {
    expect(aptitudParaUso("archivos", 5000, "nominal").aptitud).toBe("optima");
    expect(aptitudParaUso("archivos", 50, "nominal").aptitud).toBe("apta");
    expect(aptitudParaUso("archivos", 2, "nominal").aptitud).toBe("limitada");
    expect(aptitudParaUso("archivos", 0.5, "nominal").aptitud).toBe("no-apta");
    expect(aptitudParaUso("video", 5, "nominal").aptitud).toBe("no-apta");
  });
  it("sin tasa: no apta y lo dice, no inventa", () => {
    const v = aptitudParaUso("voz", null, "nominal");
    expect(v.aptitud).toBe("no-apta");
    expect(v.origenKbps).toBe("sin-dato");
    expect(v.kbpsUsados).toBeNull();
  });
  it("la latencia medida por encima del tope veta aunque sobre caudal", () => {
    expect(aptitudParaUso("voz", 100, "medido", 400).aptitud).toBe("no-apta");
    expect(aptitudParaUso("voz", 100, "medido", 80).aptitud).toBe("optima");
    expect(aptitudParaUso("archivos", 100, "medido", 5000).aptitud).not.toBe("no-apta");
  });
  it("distingue tasa nominal de medida en el motivo", () => {
    expect(aptitudParaUso("voz", 10, "nominal").motivo).toMatch(/nominal/);
    expect(aptitudParaUso("voz", 10, "medido").motivo).toMatch(/medida/);
  });
  it("prioridad: balizas primero y archivos al final", () => {
    const o = usosPorPrioridad([...USOS_DATO]);
    expect(o[0]).toBe("balizas");
    expect(o[o.length - 1]).toBe("archivos");
  });
});
