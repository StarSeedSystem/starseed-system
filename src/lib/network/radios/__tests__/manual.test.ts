import { describe, expect, it } from "vitest";
import { configPorDefecto, type ConfigRadioStarSeed } from "../modelo-starseed";
import { resolverConManuales, tieneAjustes, type AjusteAntenaUi } from "../manual";
import { mcsMaximoValido } from "../modulaciones";
import { aplicarPrioridades, ordenarRepartoPorPrioridad } from "../persistencia-ui";

const AHORA = 1_800_000_000_000;
function cfg(regionLora = "EU_868"): ConfigRadioStarSeed {
  return {
    ...configPorDefecto("n1", regionLora, "EU"),
    indicativo: "EA1ABC",
    antenas: [
      { id: "w5", clase: "wifi-5g", etiqueta: "Wi-Fi 5", capacidades: { anchosMhz: [20, 40, 80], estandaresWifi: ["vht"], dfs: false } },
      { id: "w2", clase: "wifi-2g4", etiqueta: "Wi-Fi 2,4" },
      { id: "lr", clase: "lora-subghz", etiqueta: "LoRa" },
      { id: "h", clase: "vhf", etiqueta: "VHF" },
    ],
  };
}
const el = (r: ReturnType<typeof resolverConManuales>, id: string) => r.elecciones.find((e) => e.antenaId === id)!;

describe("resolverConManuales", () => {
  it("sin ajustes equivale al detector automático (conservador sin lecturas)", () => {
    const r = resolverConManuales(cfg(), {}, [], AHORA);
    expect(el(r, "w5").estado).toBe("conservadora");
    expect(el(r, "w5").basadoEn).toBe("defecto-conservador");
    expect(r.avisos.join(" ")).toMatch(/Sin lecturas útiles/);
  });

  it("Wi-Fi 5 GHz: canal y ancho a mano legales se aplican, recalculan la tasa y quedan como manual", () => {
    const auto = el(resolverConManuales(cfg(), {}, [], AHORA), "w5");
    const r = resolverConManuales(cfg(), { w5: { canalNumero: 44, anchoKhz: 40000 } }, [], AHORA);
    const e = el(r, "w5");
    expect(e.estado).toBe("manual");
    expect(e.canal?.numero).toBe(44);
    expect(e.anchoKhz).toBe(40000);
    expect(e.bloque).toEqual([44, 48]);
    expect(e.kbpsNominal).toBeLessThan(auto.kbpsNominal!); // 40 MHz rinde menos que los 80 MHz que elige solo
    expect(auto.anchoKhz).toBe(80000);
    expect(e.motivos.join(" ")).toMatch(/fijado a mano/);
  });

  it("Wi-Fi: un canal que no es legal a ese ancho se ignora con aviso (no se acepta en silencio)", () => {
    const r = resolverConManuales(cfg(), { w5: { canalNumero: 36, anchoKhz: 80000 } }, [], AHORA);
    expect(el(r, "w5").canal?.numero).toBe(36); // 36 sí es legal a 80 MHz
    const r2 = resolverConManuales(cfg(), { w5: { canalNumero: 165 } }, [], AHORA);
    expect(el(r2, "w5").avisos.join(" ")).toMatch(/canal 165 no es legal/);
    expect(el(r2, "w5").estado).not.toBe("manual");
  });

  it("Wi-Fi: un canal con DFS sin declarar DFS en la antena se rechaza", () => {
    const r = resolverConManuales(cfg(), { w5: { canalNumero: 100, anchoKhz: 20000 } }, [], AHORA);
    expect(el(r, "w5").avisos.join(" ")).toMatch(/DFS/);
    expect(el(r, "w5").canal?.numero).not.toBe(100);
  });

  it("Wi-Fi: ancho que no existe en la banda o excede el estándar se ignora", () => {
    const r = resolverConManuales(cfg(), { w2: { anchoKhz: 80000 } }, [], AHORA);
    expect(el(r, "w2").avisos.join(" ")).toMatch(/Ancho manual 80 MHz no existe/);
    expect(el(r, "w2").anchoKhz).toBe(20000);
  });

  it("Wi-Fi: potencia manual sobre el tope se ignora; bajo el tope se aplica", () => {
    const sobre = el(resolverConManuales(cfg(), { w2: { potenciaDbm: 90 } }, [], AHORA), "w2");
    expect(sobre.avisos.join(" ")).toMatch(/supera el tope/);
    const bien = el(resolverConManuales(cfg(), { w2: { potenciaDbm: 8 } }, [], AHORA), "w2");
    expect(bien.potenciaDbm).toBe(8);
    expect(bien.estado).toBe("manual");
  });

  it("Wi-Fi: el estándar y los flujos fijados cambian la tasa", () => {
    const a = el(resolverConManuales(cfg(), {}, [], AHORA), "w2");
    const b = el(resolverConManuales(cfg(), { w2: { estandarWifi: "he", flujos: 2 } }, [], AHORA), "w2");
    expect(b.wifi?.estandar).toBe("he");
    expect(b.wifi?.flujos).toBe(2);
    expect(b.kbpsNominal).toBeGreaterThan(a.kbpsNominal!);
  });

  it("LoRa: el preset y la ranura a mano los respeta el detector; el personalizado pone BW/SF/CR propios", () => {
    const p = el(resolverConManuales(cfg("US"), { lr: { presetLora: "SHORT_FAST", canalNumero: 3 } }, [], AHORA), "lr");
    expect(p.lora?.preset).toBe("SHORT_FAST");
    expect(p.canal?.numero).toBe(3);
    expect(p.estado).toBe("manual");
    const c = el(resolverConManuales(cfg("US"), { lr: { loraPersonalizado: { sf: 9, cr: 6 }, anchoKhz: 125, canalNumero: 2, potenciaDbm: 14 } }, [], AHORA), "lr");
    expect(c.lora).toMatchObject({ preset: null, sf: 9, bwKhz: 125, cr: 6 });
    expect(c.canal?.numero).toBe(2);
    expect(c.potenciaDbm).toBe(14);
    expect(c.modulacionDetalle).toMatch(/personalizado/);
    expect(c.kbpsNominal).toBeGreaterThan(0);
  });

  it("LoRa personalizado inválido (SF 3 o ancho inexistente) se ignora con aviso", () => {
    const e = el(resolverConManuales(cfg("US"), { lr: { loraPersonalizado: { sf: 3, cr: 5 }, anchoKhz: 125 } }, [], AHORA), "lr");
    expect(e.avisos.join(" ")).toMatch(/SF de 5 a 12/);
    expect(e.lora?.preset).not.toBeNull();
    const f = el(resolverConManuales(cfg("US"), { lr: { loraPersonalizado: { sf: 9, cr: 5 }, anchoKhz: 999 } }, [], AHORA), "lr");
    expect(f.avisos.join(" ")).toMatch(/ancho de banda válido/);
  });

  it("Radioaficionado: banda y modo a mano; modo desconocido se ignora", () => {
    const base = el(resolverConManuales(cfg(), {}, [], AHORA), "h");
    expect(base.canal).not.toBeNull();
    const e = el(resolverConManuales(cfg(), { h: { modulacionId: "gfsk-9600" } }, [], AHORA), "h");
    expect(e.modulacionId).toBe("gfsk-9600");
    expect(e.kbpsNominal).toBe(9.6);
    const mal = el(resolverConManuales(cfg(), { h: { modulacionId: "inventado" } }, [], AHORA), "h");
    expect(mal.avisos.join(" ")).toMatch(/no existe/);
  });

  it("detector apagado: no usa lecturas aunque las haya y lo dice", () => {
    const lect = [{ frecuenciaKhz: 2437000, anchoKhz: 20000, potenciaDbm: -40, fuente: "prueba", medidoEn: AHORA, origen: "medida" as const }];
    const con = resolverConManuales(cfg(), {}, lect, AHORA);
    const sin = resolverConManuales(cfg(), {}, lect, AHORA, { usarLecturas: false });
    expect(con.lecturasUtiles).toBe(1);
    expect(sin.lecturasUtiles).toBe(0);
    expect(sin.avisos.join(" ")).toMatch(/Detector apagado/);
  });

  it("tieneAjustes distingue vacío de fijado", () => {
    expect(tieneAjustes(undefined)).toBe(false);
    expect(tieneAjustes({} as AjusteAntenaUi)).toBe(false);
    expect(tieneAjustes({ potenciaDbm: 0 })).toBe(true);
  });
});

describe("prioridades por uso", () => {
  it("«no usar» saca la antena del reparto de ese uso y «alta» la pone primero", () => {
    const r = resolverConManuales(cfg(), {}, [], AHORA);
    expect(r.repartoPorUso.voz.length).toBeGreaterThan(1);
    const primero = r.repartoPorUso.voz[0].antenaId;
    const sin = aplicarPrioridades(r, { [primero]: { voz: "no" } });
    expect(sin.repartoPorUso.voz.map((x) => x.antenaId)).not.toContain(primero);
    expect(sin.repartoPorUso.video.map((x) => x.antenaId)).toEqual(r.repartoPorUso.video.map((x) => x.antenaId));
    const ultimo = r.repartoPorUso.voz[r.repartoPorUso.voz.length - 1].antenaId;
    const orden = ordenarRepartoPorPrioridad("voz", r.repartoPorUso.voz, { [ultimo]: { voz: "alta" } });
    expect(orden[0].antenaId).toBe(ultimo);
    expect(orden).toHaveLength(r.repartoPorUso.voz.length);
  });
});

describe("Wi-Fi sin capacidades conocidas (RADUI1216)", () => {
  it("VHT en 20 MHz con 1 flujo usa MCS 8 (el 9 no existe) y tiene tasa, no «sin dato»", () => {
    expect(mcsMaximoValido("vht", 20, 1)).toBe(8);
    expect(mcsMaximoValido("vht", 80, 1)).toBe(9);
    expect(mcsMaximoValido("ht", 20, 1)).toBe(7);
    const c: ConfigRadioStarSeed = { ...configPorDefecto("n1", "EU_868", "EU"), antenas: [{ id: "w", clase: "wifi-5g", etiqueta: "Wi-Fi", capas: ["publica"] }] };
    const r = resolverConManuales(c, {}, [], 1_800_000_000_000);
    const e = r.elecciones[0];
    expect(e.wifi?.mcsMax).toBe(8);
    expect(e.kbpsNominal).toBeGreaterThan(0);
    expect(e.usos.some((u) => u.aptitud !== "no-apta")).toBe(true);
  });
});
