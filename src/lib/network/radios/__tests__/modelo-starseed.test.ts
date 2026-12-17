import { describe, expect, it } from "vitest";
import { canalesPorCapas, configPorDefecto, exportarTodo, resolverConfig, validarConfig, type ConfigAntenaStarSeed, type ConfigRadioStarSeed } from "../modelo-starseed";
import type { LecturaEspectro } from "../tipos";

const AHORA = 1_800_000_000_000;
const lec = (frecuenciaKhz: number, potenciaDbm = -70): LecturaEspectro => ({
  frecuenciaKhz, anchoKhz: 250, potenciaDbm, fuente: "RNode de prueba", medidoEn: AHORA - 500, origen: "medida",
});
function config(antenas: ConfigAntenaStarSeed[], extra: Partial<ConfigRadioStarSeed> = {}): ConfigRadioStarSeed {
  return { ...configPorDefecto("neurona-1", "US", "US"), antenas, ...extra };
}
const loraMesh: ConfigAntenaStarSeed = { id: "lr1", clase: "lora-subghz", etiqueta: "LoRa A", pila: "meshtastic", capas: ["publica", "privada"] };
const loraRns: ConfigAntenaStarSeed = { id: "lr2", clase: "lora-subghz", etiqueta: "LoRa B", pila: "reticulum", capas: ["privada"], reticulum: { puerto: "/dev/ttyACM0", redNombre: "starseed" } };
const wifi5: ConfigAntenaStarSeed = { id: "w5", clase: "wifi-5g", etiqueta: "Wi-Fi 5", capacidades: { anchosMhz: [20, 40, 80], estandaresWifi: ["vht"] } };

describe("configuración unificada", () => {
  it("por defecto es automática y sin antenas, sin límite de antenas ni canales", () => {
    const c = configPorDefecto("n", "EU_868", "EU");
    expect(c.automatico).toBe(true);
    expect(c.antenas).toHaveLength(0);
    const muchas = config(Array.from({ length: 60 }, (_, i) => ({ id: `w${i}`, clase: "wifi-2g4" as const, etiqueta: `W${i}` })));
    expect(validarConfig(muchas).ok).toBe(true);
    expect(resolverConfig(muchas, [], AHORA).elecciones).toHaveLength(60);
  });
  it("valida regiones, ids repetidos y clases desconocidas", () => {
    expect(validarConfig(config([], { regionLora: "MARTE" })).errores.join()).toMatch(/Región LoRa/);
    expect(validarConfig(config([], { regionWifi: "XX" as never })).errores.join()).toMatch(/Wi-Fi/);
    expect(validarConfig(config([wifi5, wifi5])).errores.join()).toMatch(/repetida/);
    expect(validarConfig(config([{ id: "z", clase: "magia" as never, etiqueta: "z" }])).errores.join()).toMatch(/desconocida/);
  });
  it("solo LoRa admite Meshtastic o Reticulum", () => {
    expect(validarConfig(config([{ ...wifi5, pila: "meshtastic" }])).errores.join()).toMatch(/solo las antenas LoRa/);
  });
  it("radioaficionado: sin indicativo y con capa privada son errores", () => {
    const ham: ConfigAntenaStarSeed = { id: "h", clase: "vhf", etiqueta: "VHF", capas: ["publica"] };
    expect(validarConfig(config([ham])).errores.join()).toMatch(/indicativo/);
    expect(validarConfig(config([{ ...ham, capas: ["privada"] }], { indicativo: "EA0TST" })).errores.join()).toMatch(/no admite la capa privada/);
    expect(validarConfig(config([ham], { indicativo: "EA0TST" })).ok).toBe(true);
  });
  it("Reticulum exige el puerto del RNode y avisa si la capa privada no tiene red propia", () => {
    expect(validarConfig(config([{ ...loraRns, reticulum: {} }])).errores.join()).toMatch(/puerto/);
    expect(validarConfig(config([{ ...loraRns, reticulum: { puerto: "/dev/x" } }])).avisos.join()).toMatch(/IFAC/);
    expect(validarConfig(config([loraRns])).ok).toBe(true);
  });
});

describe("resolver: automático por defecto y manual si se pide", () => {
  it("automático: elige solo; manual (antena): respeta lo fijado", () => {
    const auto = resolverConfig(config([loraMesh]), [], AHORA).elecciones[0];
    expect(auto.lora!.preset).toBe("LONG_FAST");
    const man = resolverConfig(config([{ ...loraMesh, automatico: false, manual: { presetLora: "MEDIUM_FAST", canalNumero: 7 } }]), [], AHORA).elecciones[0];
    expect(man.estado).toBe("manual");
    expect(man.lora!.preset).toBe("MEDIUM_FAST");
    expect(man.canal!.numero).toBe(7);
  });
  it("la región propia de la antena manda sobre la de la neurona", () => {
    const e = resolverConfig(config([{ ...loraMesh, region: "EU_868" }]), [], AHORA).elecciones[0];
    expect(e.avisos.join()).toMatch(/Ciclo de trabajo/);
  });
  it("se recalcula con las lecturas: otra lectura, otra ranura", () => {
    const sin = resolverConfig(config([loraMesh]), [], AHORA).elecciones[0].canal!;
    const con = resolverConfig(config([loraMesh]), [lec(sin.frecuenciaKhz, -40)], AHORA).elecciones[0].canal!;
    expect(con.numero).not.toBe(sin.numero);
  });
});

describe("exportación a Meshtastic", () => {
  it("la capa pública usa el canal por defecto y la privada un canal aparte con PSK de 32 bytes", () => {
    const ch = canalesPorCapas(["publica", "privada"], "LongFast");
    expect(ch.map((c) => [c.nombre, c.largoPsk, c.rol])).toEqual([["LongFast", 1, "PRIMARY"], ["Privado", 32, "SECONDARY"]]);
    expect(canalesPorCapas(["privada"], "LongFast")[0].rol).toBe("PRIMARY");
  });
  it("exporta lo que eligió el detector y la frecuencia coincide con la ranura elegida", () => {
    const c = config([loraMesh]);
    const r = resolverConfig(c, [], AHORA);
    const x = exportarTodo(c, r);
    expect(x.errores).toHaveLength(0);
    const m = x.meshtastic["lr1"];
    expect(m.ok).toBe(true);
    expect(m.frecuenciaKhz).toBe(r.elecciones[0].canal!.frecuenciaKhz);
    expect(m.comandosCli.some((l) => l.includes("--ch-set name Privado"))).toBe(true);
  });
  it("las antenas que no son de Meshtastic no salen en su exportación", () => {
    const c = config([loraMesh, wifi5, loraRns]);
    const x = exportarTodo(c, resolverConfig(c, [], AHORA));
    expect(Object.keys(x.meshtastic)).toEqual(["lr1"]);
  });
});

describe("exportación a Reticulum", () => {
  it("genera un RNodeInterface con la radio elegida, IFAC en la capa privada y la frase enmascarada", () => {
    const frase = `fr-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    const c = config([{ ...loraRns, reticulum: { puerto: "/dev/ttyACM0", redNombre: "starseed-privada", redFrase: frase, ifacBits: 64, topeAnunciosPct: 2 } }], { habilitarTransporteReticulum: true });
    const r = resolverConfig(c, [], AHORA);
    const x = exportarTodo(c, r);
    expect(x.errores).toHaveLength(0);
    const t = x.reticulum!.texto;
    expect(t).toContain("type = RNodeInterface");
    expect(t).toContain("port = /dev/ttyACM0");
    expect(t).toContain("network_name = starseed-privada");
    expect(t).toContain("ifac_size = 64");
    expect(t).toContain("announce_cap = 2");
    expect(t).toContain("enable_transport = yes");
    expect(t).not.toContain(frase);
    expect(t).toContain(`frequency = ${r.elecciones[0].canal!.frecuenciaKhz * 1000}`);
    expect(exportarTodo(c, r, { incluirFraseReticulum: true }).reticulum!.texto).toContain(frase);
  });
  it("la capa pública no lleva IFAC", () => {
    const c = config([{ ...loraRns, capas: ["publica"], reticulum: { puerto: "/dev/ttyACM0", redNombre: "x", redFrase: "y", ifacBits: 64 } }]);
    const t = exportarTodo(c, resolverConfig(c, [], AHORA)).reticulum!.texto;
    expect(t).not.toContain("network_name");
    expect(t).not.toContain("ifac_size");
  });
  it("suma las interfaces propias que no son de radio (TCP, etc.)", () => {
    const c = config([], { interfacesReticulum: [{ nombre: "Pasarela", tipo: "TCPClientInterface", opciones: { target_host: "ejemplo.invalid", target_port: 4242 } }] });
    const x = exportarTodo(c, resolverConfig(c, [], AHORA));
    expect(x.reticulum!.texto).toContain("[[Pasarela]]");
  });
});

describe("exportación Wi-Fi (NetJSON y troncal UCI ya existentes)", () => {
  it("da canal, ancho y protocolo de lo elegido", () => {
    const c = config([wifi5]);
    const r = resolverConfig(c, [], AHORA);
    const x = exportarTodo(c, r);
    expect(x.wifi).toHaveLength(1);
    const e = r.elecciones[0];
    expect(x.wifi[0].netjson.channel).toBe(e.canal!.numero);
    expect(x.wifi[0].netjson.channel_width).toBe(e.anchoKhz! / 1000);
    expect(x.wifi[0].netjson.protocol).toBe("802.11ac");
    expect(x.wifi[0].netjson.country).toBe("US");
    expect(x.wifi[0].troncal).toMatchObject({ banda: "5g", canal: e.canal!.numero });
  });
  it("con región EU avisa que hace falta el país de dos letras y no lo inventa", () => {
    const c = config([wifi5], { regionWifi: "EU", regionLora: "EU_868" });
    const x = exportarTodo(c, resolverConfig(c, [], AHORA));
    expect(x.wifi[0].netjson.country).toBeUndefined();
    expect(x.avisos.join()).toMatch(/país en dos letras/);
  });
  it("las antenas no aptas o no controlables no se exportan", () => {
    const c = config([{ id: "c", clase: "celular", etiqueta: "Celular" }, { id: "s", clase: "satelite", etiqueta: "Sat" }]);
    const x = exportarTodo(c, resolverConfig(c, [], AHORA));
    expect(x.wifi).toHaveLength(0);
    expect(x.reticulum).toBeNull();
    expect(Object.keys(x.meshtastic)).toHaveLength(0);
  });
});
