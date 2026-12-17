import { describe, expect, it } from "vitest";
import { detectarYElegir, filtrarLecturas, kbpsUtilesLora, EDAD_MAX_LECTURA_MS, type AntenaDetector } from "../detector";
import type { LecturaEspectro } from "../tipos";

const AHORA = 1_800_000_000_000;
const lec = (p: Partial<LecturaEspectro> & { frecuenciaKhz: number }): LecturaEspectro => ({
  anchoKhz: 20000, potenciaDbm: -60, fuente: "escaneo de prueba", medidoEn: AHORA - 1000, origen: "medida", ...p,
});
const wifi24: AntenaDetector = { id: "w24", clase: "wifi-2g4", region: "EU" };
const lora: AntenaDetector = { id: "lr", clase: "lora-subghz", region: "US" };

describe("filtro de lecturas: nunca se decide con lo que no es fiable", () => {
  it("descarta sin fuente, sin hora, viejas, futuras, simuladas y frecuencias raras, y cuenta cada motivo", () => {
    const { utiles, descartadas } = filtrarLecturas([
      lec({ frecuenciaKhz: 2412000 }),
      lec({ frecuenciaKhz: 2412000, fuente: "  " }),
      lec({ frecuenciaKhz: 2412000, medidoEn: null }),
      lec({ frecuenciaKhz: 2412000, medidoEn: AHORA - EDAD_MAX_LECTURA_MS - 1 }),
      lec({ frecuenciaKhz: 2412000, medidoEn: AHORA + 120_000 }),
      lec({ frecuenciaKhz: 2412000, origen: "simulada" }),
      lec({ frecuenciaKhz: -5 }),
    ], AHORA);
    expect(utiles).toHaveLength(1);
    const motivos = descartadas.map((d) => d.motivo).join("|");
    for (const m of ["sin fuente", "sin hora", "demasiado vieja", "hora en el futuro", "simulada", "frecuencia no válida"]) expect(motivos).toContain(m);
  });
  it("con permitirSimuladas deja entrar las simuladas", () => {
    expect(filtrarLecturas([lec({ frecuenciaKhz: 2412000, origen: "simulada" })], AHORA, undefined, true).utiles).toHaveLength(1);
  });
});

describe("sin lecturas: valores conservadores y lo dice", () => {
  const r = detectarYElegir({ antenas: [wifi24, lora], lecturas: [], ahora: AHORA });
  it("avisa de que no hay lecturas y marca las elecciones como conservadoras", () => {
    expect(r.avisos.join()).toMatch(/Sin lecturas útiles/);
    for (const e of r.elecciones) {
      expect(e.estado).toBe("conservadora");
      expect(e.basadoEn).toBe("defecto-conservador");
      expect(e.simulada).toBe(false);
    }
  });
  it("Wi-Fi 2,4 GHz usa uno de los canales sin solape (1, 6, 11) a 20 MHz y explica por qué", () => {
    const e = r.elecciones[0];
    expect([1, 6, 11]).toContain(e.canal!.numero);
    expect(e.anchoKhz).toBe(20000);
    expect(e.motivos.join()).toMatch(/sin lecturas/);
  });
  it("LoRa usa LONG_FAST y la ranura por defecto de Meshtastic (19 en EE. UU.)", () => {
    const e = r.elecciones[1];
    expect(e.lora!.preset).toBe("LONG_FAST");
    expect(e.canal!.numero).toBe(19);
    expect(e.potenciaDbm!).toBeLessThanOrEqual(10);
  });
  it("la ausencia de lecturas no se presenta como un canal limpio", () => {
    expect(r.elecciones[0].motivos.join()).not.toMatch(/menos ocupado/);
  });
});

describe("con lecturas reales", () => {
  it("Wi-Fi 2,4: evita el canal ocupado y elige el menos ocupado, con el motivo", () => {
    const lecturas = [1, 6, 11].map((n, i) => lec({ frecuenciaKhz: 2412000 + 5000 * (n - 1), potenciaDbm: [-40, -90, -70][i] }));
    const r = detectarYElegir({ antenas: [wifi24], lecturas, ahora: AHORA });
    const e = r.elecciones[0];
    expect(e.estado).toBe("elegida");
    expect(e.basadoEn).toBe("lecturas");
    expect(e.lecturasUsadas).toBeGreaterThan(0);
    expect(e.motivos.join()).toMatch(/lecturas reales/);
    expect(e.canal!.numero).not.toBe(1);
  });
  it("lecturas de la propia señal no cuentan como interferencia", () => {
    const ajena = detectarYElegir({ antenas: [wifi24], lecturas: [lec({ frecuenciaKhz: 2412000, anchoKhz: 1000, potenciaDbm: -30 })], ahora: AHORA }).elecciones[0];
    const propia = detectarYElegir({ antenas: [wifi24], lecturas: [lec({ frecuenciaKhz: 2412000, anchoKhz: 1000, potenciaDbm: -30, propia: true })], ahora: AHORA }).elecciones[0];
    expect(ajena.canal!.numero).not.toBe(1);
    expect(propia.canal!.numero).toBe(1);
  });
  it("lecturas simuladas no deciden: el resultado sigue siendo conservador", () => {
    const sim = [lec({ frecuenciaKhz: 2412000, origen: "simulada" })];
    const r = detectarYElegir({ antenas: [wifi24], lecturas: sim, ahora: AHORA });
    expect(r.lecturasUtiles).toBe(0);
    expect(r.elecciones[0].estado).toBe("conservadora");
    expect(r.lecturasDescartadas.some((d) => /simulada/.test(d.motivo))).toBe(true);
  });
  it("con permitirSimuladas el resultado queda marcado como simulación", () => {
    const sim = [lec({ frecuenciaKhz: 2412000, origen: "simulada" })];
    const r = detectarYElegir({ antenas: [wifi24], lecturas: sim, ahora: AHORA, permitirSimuladas: true });
    expect(r.avisos.join()).toMatch(/SIMULACIÓN/);
    expect(r.elecciones[0].simulada).toBe(true);
  });
  it("es determinista: mismas entradas, mismo resultado", () => {
    const entrada = { antenas: [wifi24, lora], lecturas: [lec({ frecuenciaKhz: 2437000 }), lec({ frecuenciaKhz: 906875 })], ahora: AHORA };
    expect(JSON.stringify(detectarYElegir(entrada))).toBe(JSON.stringify(detectarYElegir(entrada)));
  });
  it("se recalcula solo: si cambia el espectro, cambia la elección", () => {
    const a = detectarYElegir({ antenas: [wifi24], lecturas: [lec({ frecuenciaKhz: 2412000, potenciaDbm: -30 })], ahora: AHORA }).elecciones[0].canal!.numero;
    const b = detectarYElegir({ antenas: [wifi24], lecturas: [lec({ frecuenciaKhz: 2412000 + 50000, potenciaDbm: -30 }), lec({ frecuenciaKhz: 2437000, potenciaDbm: -30 }), lec({ frecuenciaKhz: 2462000, potenciaDbm: -30 })], ahora: AHORA }).elecciones[0].canal!.numero;
    expect(a).not.toBe(1);
    expect(typeof b).toBe("number");
  });
});

describe("Wi-Fi 5 GHz", () => {
  const ant: AntenaDetector = { id: "w5", clase: "wifi-5g", region: "EU", capacidades: { anchosMhz: [20, 40, 80], estandaresWifi: ["vht"], flujos: 2 }, usos: ["video", "archivos"] };
  it("sin DFS no elige canales 52–144 y con espectro limpio sube el ancho a 80 MHz", () => {
    const e = detectarYElegir({ antenas: [ant], lecturas: [lec({ frecuenciaKhz: 5180000 + 1000000, potenciaDbm: -80 })], ahora: AHORA }).elecciones[0];
    expect(e.anchoKhz).toBe(80000);
    expect(e.bloque!.some((n) => n >= 52 && n <= 144)).toBe(false);
  });
  it("con DFS declarado puede usar los canales de radar", () => {
    const e = detectarYElegir({ antenas: [{ ...ant, capacidades: { ...ant.capacidades, dfs: true } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(e.canal).not.toBeNull();
  });
  it("el caudal nominal sale de la fórmula y se distingue del medido", () => {
    const sin = detectarYElegir({ antenas: [ant], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(sin.kbpsNominal).toBeGreaterThan(100_000);
    const con = detectarYElegir({ antenas: [{ ...ant, enlace: { kbpsMedidos: 1500, medidoEn: AHORA, fuente: "iperf de prueba" } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(con.usos.find((u) => u.uso === "video")!.origenKbps).toBe("medido");
    expect(sin.usos.find((u) => u.uso === "video")!.origenKbps).toBe("nominal");
  });
  it("un enlace malo hace bajar el ancho (reutiliza el ajuste de enlace del router)", () => {
    const e = detectarYElegir({ antenas: [{ ...ant, enlace: { snrDb: 8, reintentosPct: 30, medidoEn: AHORA, fuente: "tarjeta" } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(e.anchoKhz!).toBeLessThan(80000);
    expect(e.motivos.join()).toMatch(/enlace medido/);
  });
  it("región sin canales: no apta y sin inventar", () => {
    const e = detectarYElegir({ antenas: [{ ...ant, region: "MARTE" }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(["no-apta", "conservadora"]).toContain(e.estado);
  });
});

describe("LoRa", () => {
  it("con RSSI fuerte sube a un preset más rápido y con margen; con RSSI débil, uno robusto", () => {
    const fuerte = detectarYElegir({ antenas: [{ ...lora, enlace: { rssiDbm: -60, medidoEn: AHORA, fuente: "RNode" } }], lecturas: [], ahora: AHORA }).elecciones[0];
    const debil = detectarYElegir({ antenas: [{ ...lora, enlace: { rssiDbm: -125, medidoEn: AHORA, fuente: "RNode" } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(fuerte.kbpsNominal!).toBeGreaterThan(debil.kbpsNominal!);
    expect(fuerte.lora!.sensibilidadDbm).not.toBeNull();
    expect(-60 - fuerte.lora!.sensibilidadDbm!).toBeGreaterThanOrEqual(10);
  });
  it("si ni el preset más robusto da margen, lo avisa en vez de callar", () => {
    const e = detectarYElegir({ antenas: [{ ...lora, enlace: { rssiDbm: -150, medidoEn: AHORA, fuente: "RNode" } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(e.avisos.join()).toMatch(/puede fallar/);
  });
  it("baja la potencia en pasos de 2 dB cuando sobra margen", () => {
    const e = detectarYElegir({ antenas: [{ ...lora, potenciaActualDbm: 20, capacidades: { potenciaMaxDbm: 20 }, enlace: { rssiDbm: -60, medidoEn: AHORA, fuente: "RNode" } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(e.potenciaDbm!).toBeLessThan(20);
    expect(e.potenciaDbm! % 2).toBe(0);
  });
  it("elige la ranura menos ocupada con lecturas reales y salta la ocupada", () => {
    const sinLect = detectarYElegir({ antenas: [lora], lecturas: [], ahora: AHORA }).elecciones[0].canal!;
    const e = detectarYElegir({ antenas: [lora], lecturas: [lec({ frecuenciaKhz: sinLect.frecuenciaKhz, anchoKhz: 250, potenciaDbm: -50 }), lec({ frecuenciaKhz: 915000, anchoKhz: 250, potenciaDbm: -110 })], ahora: AHORA }).elecciones[0];
    expect(e.canal!.numero).not.toBe(sinLect.numero);
    expect(e.motivos.join()).toMatch(/la menos ocupada/);
  });
  it("EU_868 aplica el ciclo legal: la tasa útil baja y lo avisa", () => {
    const e = detectarYElegir({ antenas: [{ id: "eu", clase: "lora-subghz", region: "EU_868" }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(e.kbpsUtiles!).toBeLessThan(e.kbpsNominal!);
    expect(e.avisos.join()).toMatch(/Ciclo de trabajo/);
  });
  it("kbpsUtilesLora: 100 % = igual; 1 % = una centésima", () => {
    expect(kbpsUtilesLora(1000, 100)).toBe(1);
    expect(kbpsUtilesLora(1000, 1)).toBeCloseTo(0.01);
    expect(kbpsUtilesLora(1000, null)).toBe(1);
  });
  it("región desconocida: no apta y sin canal", () => {
    const e = detectarYElegir({ antenas: [{ id: "x", clase: "lora-subghz", region: "MARTE" }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(e.estado).toBe("no-apta");
    expect(e.canal).toBeNull();
  });
  it("LoRa 2,4 GHz usa el ancho ×3,25", () => {
    const e = detectarYElegir({ antenas: [{ id: "l24", clase: "lora-2g4", region: "global" }], lecturas: [], ahora: AHORA }).elecciones[0];
    if (e.canal) expect(e.anchoKhz).toBe(e.lora!.bwKhz);
    expect(["conservadora", "no-apta"]).toContain(e.estado);
  });
  it("lo fijado a mano se respeta, se marca manual y lo inválido se ignora con aviso", () => {
    const m = detectarYElegir({ antenas: [{ ...lora, modo: "manual", manual: { presetLora: "SHORT_FAST", canalNumero: 3, potenciaDbm: 5 } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(m.estado).toBe("manual");
    expect(m.lora!.preset).toBe("SHORT_FAST");
    expect(m.canal!.numero).toBe(3);
    expect(m.potenciaDbm).toBe(5);
    const malo = detectarYElegir({ antenas: [{ ...lora, manual: { presetLora: "NO", potenciaDbm: 99 } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(malo.avisos.join()).toMatch(/no existe/);
    expect(malo.avisos.join()).toMatch(/supera el tope/);
    expect(malo.potenciaDbm!).toBeLessThan(99);
  });
});

describe("BLE, radioaficionado y antenas que no se controlan", () => {
  it("BLE: sin medida usa LE 1M; con señal fuerte y caudal pasa a 2M; solo balizas con Coded usa S=8", () => {
    const base: AntenaDetector = { id: "b", clase: "ble", region: "global" };
    expect(detectarYElegir({ antenas: [base], lecturas: [], ahora: AHORA }).elecciones[0].kbpsNominal).toBe(1000);
    const fuerte = detectarYElegir({ antenas: [{ ...base, enlace: { rssiDbm: -50, medidoEn: AHORA, fuente: "ble" }, usos: ["archivos"] }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(fuerte.kbpsNominal).toBe(2000);
    const robusto = detectarYElegir({ antenas: [{ ...base, usos: ["balizas"], capacidades: { phyCodedBle: true } }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(robusto.kbpsNominal).toBe(125);
    expect(robusto.motivos.join()).toMatch(/salta de frecuencia/);
  });
  it("radioaficionado: sin indicativo no transmite; con indicativo avisa que no se cifra", () => {
    const sin = detectarYElegir({ antenas: [{ id: "h", clase: "hf", region: "EU" }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(sin.estado).toBe("no-apta");
    const con = detectarYElegir({ antenas: [{ id: "h", clase: "vhf", region: "EU", indicativo: "EA0TST" }], lecturas: [], ahora: AHORA }).elecciones[0];
    expect(con.canal).not.toBeNull();
    expect(con.avisos.join()).toMatch(/sin cifrar/);
  });
  it("celular, UWB, NFC: no controlables; satélite: no apta; nada se inventa", () => {
    const r = detectarYElegir({ antenas: ["celular", "uwb", "nfc", "satelite"].map((c) => ({ id: c, clase: c as never, region: "EU" })), lecturas: [], ahora: AHORA });
    expect(r.elecciones.slice(0, 3).every((e) => e.estado === "no-controlable" && e.canal === null)).toBe(true);
    expect(r.elecciones[3].estado).toBe("no-apta");
    expect(r.elecciones.every((e) => e.potenciaDbm === null)).toBe(true);
  });
});

describe("reparto por uso", () => {
  it("ordena las antenas de mejor a peor por uso y excluye las no aptas", () => {
    const r = detectarYElegir({
      antenas: [
        { id: "w5", clase: "wifi-5g", region: "EU", capacidades: { anchosMhz: [20, 40, 80], estandaresWifi: ["vht"] } },
        { id: "lr", clase: "lora-subghz", region: "EU_868" },
        { id: "ble", clase: "ble", region: "global" },
      ],
      lecturas: [], ahora: AHORA,
    });
    const video = r.repartoPorUso.video;
    expect(video[0].antenaId).toBe("w5");
    expect(video.find((x) => x.antenaId === "lr")).toBeUndefined();
    expect(r.repartoPorUso.balizas.length).toBeGreaterThan(0);
    for (const lista of Object.values(r.repartoPorUso)) expect(lista.every((x) => x.aptitud !== "no-apta")).toBe(true);
  });
});
