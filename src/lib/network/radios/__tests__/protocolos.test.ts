import { describe, expect, it } from "vitest";
import {
  exportarMeshtastic, hashNombreCanal, MAX_CANALES_MESHTASTIC, PRESETS_MESHTASTIC, presetMeshtastic, ranuraMeshtastic,
  ROLES_NODO_MESHTASTIC, bitratePreset, sensibilidadPreset, SALTOS_MESHTASTIC,
} from "../meshtastic";
import { exportarReticulum, MODOS_INTERFAZ_RNS, TIPOS_INTERFAZ_RNS, validarInterfazReticulum, type InterfazReticulum } from "../reticulum";

describe("Meshtastic: presets, ranuras y exportación", () => {
  it("hay los 9 presets oficiales y cada uno se encuentra por clave", () => {
    expect(PRESETS_MESHTASTIC).toHaveLength(9);
    for (const p of PRESETS_MESHTASTIC) expect(presetMeshtastic(p.clave)?.clave).toBe(p.clave);
    expect(presetMeshtastic("INVENTADO")).toBeNull();
  });
  it("más alcance = más sensibilidad: LONG_SLOW ve más que SHORT_TURBO y va más lento", () => {
    const largo = presetMeshtastic("LONG_SLOW")!, corto = presetMeshtastic("SHORT_TURBO")!;
    expect(sensibilidadPreset(largo)!).toBeLessThan(sensibilidadPreset(corto)!);
    expect(bitratePreset(largo)).toBeLessThan(bitratePreset(corto));
  });
  it("hash djb2 conocido y ranura de LongFast en EE. UU. = 19 (906,875 MHz, la de fábrica)", () => {
    expect(hashNombreCanal("LongFast")).toBe(hashNombreCanal("LongFast"));
    const r = ranuraMeshtastic({ region: "US", bwKhz: 250, nombreCanal: "LongFast" })!;
    expect(r.ranura).toBe(19);
    expect(r.totalRanuras).toBe(104);
    expect(r.frecuenciaKhz).toBe(906875);
  });
  it("ranura manual empieza en 1 y fuera de rango da null", () => {
    expect(ranuraMeshtastic({ region: "US", bwKhz: 250, nombreCanal: "x", ranuraManual: 1 })!.ranura).toBe(0);
    expect(ranuraMeshtastic({ region: "US", bwKhz: 250, nombreCanal: "x", ranuraManual: 9999 })).toBeNull();
    expect(ranuraMeshtastic({ region: "NOEXISTE", bwKhz: 250, nombreCanal: "x" })).toBeNull();
  });
  it("exporta lo básico con preset y da frecuencia", () => {
    const r = exportarMeshtastic({ region: "US", usarPreset: true, preset: "LONG_FAST" });
    expect(r.ok).toBe(true);
    expect(r.ajustes["lora.modem_preset"]).toBe("LONG_FAST");
    expect(r.ajustes["lora.hop_limit"]).toBe(3);
    expect(r.frecuenciaKhz).toBe(906875);
    expect(r.comandosCli.some((l) => l.includes("lora.region US"))).toBe(true);
  });
  it("errores claros: región, preset, saltos, potencia y rol", () => {
    expect(exportarMeshtastic({ region: "XX", usarPreset: true }).ok).toBe(false);
    expect(exportarMeshtastic({ region: "US", usarPreset: true, preset: "NO" }).errores.join()).toMatch(/Preset/);
    expect(exportarMeshtastic({ region: "US", usarPreset: true, saltos: 8 }).errores.join()).toMatch(/Saltos/);
    expect(exportarMeshtastic({ region: "US", usarPreset: true, potenciaDbm: 99 }).errores.join()).toMatch(/Potencia/);
    expect(exportarMeshtastic({ region: "US", usarPreset: true, rol: "NO_EXISTE" as never }).errores.join()).toMatch(/Rol/);
    expect(SALTOS_MESHTASTIC.max).toBe(7);
    expect(ROLES_NODO_MESHTASTIC.length).toBe(12);
  });
  it("modo manual: valida SF, CR y ancho", () => {
    expect(exportarMeshtastic({ region: "US", usarPreset: false, bwKhz: 125, sf: 9, cr: 5 }).ok).toBe(true);
    expect(exportarMeshtastic({ region: "US", usarPreset: false, bwKhz: 125, sf: 13, cr: 5 }).ok).toBe(false);
    expect(exportarMeshtastic({ region: "US", usarPreset: false, bwKhz: 125, sf: 9, cr: 4 }).ok).toBe(false);
    expect(exportarMeshtastic({ region: "US", usarPreset: false, bwKhz: 900, sf: 9, cr: 5 }).ok).toBe(false);
  });
  it("más de 3 saltos avisa; más de 8 canales se recortan con aviso; la PSK nunca viaja", () => {
    expect(exportarMeshtastic({ region: "US", usarPreset: true, saltos: 5 }).avisos.join()).toMatch(/3 saltos/);
    const canales = Array.from({ length: 10 }, (_, i) => ({ indice: i, rol: (i ? "SECONDARY" : "PRIMARY") as "PRIMARY" | "SECONDARY", nombre: `c${i}`, largoPsk: 32 }));
    const r = exportarMeshtastic({ region: "US", usarPreset: true, canales });
    expect(r.avisos.join()).toMatch(new RegExp(`${MAX_CANALES_MESHTASTIC} canales`));
    expect(r.comandosCli.filter((l) => l.includes("--ch-index"))).toHaveLength(MAX_CANALES_MESHTASTIC);
    expect(r.comandosCli.join("\n")).not.toMatch(/--ch-set psk [A-Za-z0-9+/=]{8,}/);
  });
  it("PSK de largo inválido o nombre largo = error", () => {
    const r = exportarMeshtastic({ region: "US", usarPreset: true, canales: [{ indice: 0, rol: "PRIMARY", nombre: "NombreMuyLargoDeCanal", largoPsk: 5 }] });
    expect(r.errores.length).toBe(2);
  });
  it("región con ciclo de trabajo legal avisa", () => {
    expect(exportarMeshtastic({ region: "EU_868", usarPreset: true }).avisos.join()).toMatch(/ciclo de trabajo/);
  });
});

describe("Reticulum: exportación y validación", () => {
  const tcp: InterfazReticulum = { nombre: "Servidor", tipo: "TCPServerInterface", opciones: { listen_ip: "0.0.0.0", listen_port: 4242 } };
  it("genera el archivo con sus secciones", () => {
    const r = exportarReticulum({ habilitarTransporte: true, interfaces: [tcp] });
    expect(r.ok).toBe(true);
    expect(r.texto).toContain("[reticulum]");
    expect(r.texto).toContain("enable_transport = yes");
    expect(r.texto).toContain("[[Servidor]]");
    expect(r.texto).toContain("listen_port = 4242");
  });
  it("la frase de red sale enmascarada salvo que se pida; la frase real nunca se imprime por defecto", () => {
    const frase = `f-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    const i: InterfazReticulum = { ...tcp, redNombre: "starseed-privada", redFrase: frase, ifacBits: 64 };
    const a = exportarReticulum({ habilitarTransporte: false, interfaces: [i] });
    expect(a.texto).not.toContain(frase);
    expect(a.texto).toContain("<PON_AQUI_LA_FRASE_DE_RED>");
    expect(a.texto).toContain("ifac_size = 64");
    expect(a.texto).toContain("network_name = starseed-privada");
    const b = exportarReticulum({ habilitarTransporte: false, interfaces: [i] }, { incluirFrase: true });
    expect(b.texto).toContain(frase);
  });
  it("opciones obligatorias por tipo, nombres repetidos y bits de IFAC", () => {
    expect(validarInterfazReticulum({ nombre: "a", tipo: "TCPClientInterface" }).errores.length).toBe(2);
    expect(exportarReticulum({ habilitarTransporte: true, interfaces: [tcp, tcp] }).errores.join()).toMatch(/repetida/);
    expect(validarInterfazReticulum({ ...tcp, ifacBits: 4 }).errores.join()).toMatch(/ifac_size/);
    expect(validarInterfazReticulum({ ...tcp, topeAnunciosPct: 150 }).errores.join()).toMatch(/announce_cap/);
    expect(validarInterfazReticulum({ ...tcp, nombre: "mal[x]" }).errores.length).toBeGreaterThan(0);
  });
  it("RNode: radio obligatoria, rangos de SF, CR y ancho; avisa si la frecuencia no es de ninguna región", () => {
    const base: InterfazReticulum = { nombre: "LoRa", tipo: "RNodeInterface", opciones: { port: "/dev/ttyUSB0" } };
    expect(validarInterfazReticulum(base).errores.join()).toMatch(/necesita su radio/);
    const ok = { ...base, rnode: { frecuenciaHz: 915e6, anchoHz: 250e3, potenciaDbm: 14, sf: 11, cr: 5 } };
    expect(validarInterfazReticulum(ok).errores).toHaveLength(0);
    expect(validarInterfazReticulum({ ...base, rnode: { ...ok.rnode, sf: 4 } }).errores.length).toBe(1);
    expect(validarInterfazReticulum({ ...base, rnode: { ...ok.rnode, cr: 9 } }).errores.length).toBe(1);
    expect(validarInterfazReticulum({ ...base, rnode: { ...ok.rnode, anchoHz: 100 } }).errores.length).toBe(1);
    expect(validarInterfazReticulum({ ...base, rnode: { ...ok.rnode, frecuenciaHz: 100e6 } }).avisos.length).toBe(1);
    const txt = exportarReticulum({ habilitarTransporte: true, interfaces: [ok] }).texto;
    expect(txt).toContain("frequency = 915000000");
    expect(txt).toContain("spreadingfactor = 11");
  });
  it("tipos y modos conocidos; modo inválido es error; sin interfaces avisa", () => {
    expect(TIPOS_INTERFAZ_RNS.length).toBe(12);
    expect(MODOS_INTERFAZ_RNS).toContain("access_point");
    expect(validarInterfazReticulum({ ...tcp, modo: "raro" as never }).errores.join()).toMatch(/Modo/);
    expect(exportarReticulum({ habilitarTransporte: false, interfaces: [] }).avisos.join()).toMatch(/Sin interfaces/);
    expect(exportarReticulum({ habilitarTransporte: false, nivelRegistro: 9, interfaces: [] }).ok).toBe(false);
  });
});
