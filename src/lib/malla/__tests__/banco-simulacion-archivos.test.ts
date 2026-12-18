/**
 * SIM1216 · banco de simulación — archivos (imagen, audio, archivo grande en trozos) por cables defectuosos.
 * Motor REAL de archivos (`crearMotorArchivos`) en los dos extremos, canal multitrayecto REAL y canal sellado REAL;
 * solo el cable es de mentira (`banco-simulacion-arnes.ts`). Cada caso dice lo esperado y lo que pasa de verdad.
 */
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { crearAlmacenEnMemoria, crearMotorArchivos, type CanalArchivos, type ConfigMotorArchivos, type MotorArchivos } from "@/lib/network/archivos-malla";
import { crearCanalMultitrayecto } from "@/lib/malla/canal-multitrayecto";
import { bytesDePrueba, corromperTrozoBase64, corromperTrozoBinario, crearEnlaceSim, esperarHasta, type EnlaceSim, type FallosCable } from "./banco-simulacion-arnes";

const sha = (d: Uint8Array | ArrayBuffer) => createHash("sha256").update(d instanceof Uint8Array ? d : new Uint8Array(d)).digest("hex");
const TERMINALES = new Set(["completada", "error", "rechazada", "cancelada"]);

/** Tiempos cortos para que la espera de trozos que no llegan no dure segundos de reloj. */
const CFG_RAPIDA: ConfigMotorArchivos = {
  tamanoChunkBase64: 4096,
  esperaTrozosFaltantesMs: 250,
  intervaloLatidoMs: 100,
  esperaSinNoticiasMs: 3000,
  esperaVerificacionMs: () => 4000,
  reintento: { maxIntentos: 4, esperaBaseMs: 5, jitterMs: 1, esperaMaximaMs: 20 },
};

interface Pareja {
  motorA: MotorArchivos;
  motorB: MotorArchivos;
  recibidos: Map<string, Blob>;
  enviar(datos: Uint8Array, nombre?: string, tipo?: string, timeoutMs?: number): Promise<{ id: string; fase: string; motivo?: string; integro: boolean }>;
}

/** A (remitente) y B (receptor, acepta solo) con los motores reales, por el canal que se dé (ya sellado o multitrayecto si hace falta). */
function pareja(canalA: CanalArchivos, canalB: CanalArchivos, cfg: ConfigMotorArchivos = {}): Pareja {
  const recibidos = new Map<string, Blob>();
  const motorA = crearMotorArchivos({ almacen: crearAlmacenEnMemoria(), ...CFG_RAPIDA, ...cfg });
  const motorB: MotorArchivos = crearMotorArchivos({
    almacen: crearAlmacenEnMemoria(),
    ...CFG_RAPIDA,
    onOfertaEntrante: (o) => motorB.aceptarOferta(o.id),
    onCompletado: (e, b) => recibidos.set(e.id, b),
    ...cfg,
  });
  canalA.alMensaje((d) => motorA.manejarMensaje(canalA, d));
  canalB.alMensaje((d) => motorB.manejarMensaje(canalB, d, { mismaCuenta: false, verificarPermiso: () => true }));
  return {
    motorA,
    motorB,
    recibidos,
    async enviar(datos, nombre = "prueba.bin", tipo = "application/octet-stream", timeoutMs = 20_000) {
      const r = await motorA.enviarArchivo(canalA, new Blob([new Uint8Array(datos)]), nombre, { tipo: "dispositivo", id: "B" }, { tipoMime: tipo });
      await esperarHasta(() => TERMINALES.has(motorA.estadoDe(r.id)?.fase ?? "") && (motorA.estadoDe(r.id)?.fase !== "completada" || recibidos.has(r.id)), timeoutMs);
      const e = motorA.estadoDe(r.id);
      const blob = recibidos.get(r.id);
      return { id: r.id, fase: e?.fase ?? "?", motivo: e?.motivo, integro: !!blob && blob.size === datos.byteLength && sha(await blob.arrayBuffer()) === sha(datos) };
    },
  };
}

function conEnlace(f: FallosCable = {}, vuelta: FallosCable = {}, extra: { binario?: boolean; tamanoTrozo?: number; semilla?: number } = {}) {
  const enlace = crearEnlaceSim({ ida: f, vuelta, ...extra });
  return { enlace, p: pareja(enlace.a, enlace.b) };
}

/* ══════════════════════════ Formatos de archivo por un cable sano ══════════════════════════ */

describe("SIM1216 · archivos por un cable sano: imagen, nota de audio y archivo grande en trozos", () => {
  const formatos: Array<[string, number, string]> = [
    ["foto.png (imagen)", 45_000, "image/png"],
    ["nota-de-voz.opus (nota de audio)", 12_000, "audio/ogg"],
    ["informe.pdf (documento)", 120_000, "application/pdf"],
    ["copia.zip (archivo grande en trozos)", 700_000, "application/zip"],
    ["vacio-casi.txt (1 byte)", 1, "text/plain"],
  ];
  for (const [nombre, tam, tipo] of formatos) {
    it(`${nombre}: llega entero, íntegro (SHA-256) y en trozos de 4 KiB`, async () => {
      const { p } = conEnlace();
      const datos = bytesDePrueba(tam, tam);
      const r = await p.enviar(datos, nombre, tipo);
      expect(r.fase).toBe("completada");
      expect(r.integro).toBe(true);
      expect(p.motorA.estadoDe(r.id)?.trozos).toBe(Math.ceil(tam / 4096));
    }, 30_000);
  }
});

/* ══════════════════════════ Fallos del cable ══════════════════════════ */

describe("SIM1216 · archivos con latencia, jitter, reordenación, duplicados y MTU", () => {
  it("latencia 8 ms + jitter 15 ms + reordenación 30 %: llega íntegro (el receptor guarda cada trozo por su índice)", async () => {
    const { p } = conEnlace({ latenciaMs: 8, jitterMs: 15, reordenar: 0.3, retrasoReordenMs: 40 }, { latenciaMs: 5, jitterMs: 10 });
    const datos = bytesDePrueba(300_000, 3);
    const r = await p.enviar(datos);
    expect(r.fase).toBe("completada");
    expect(r.integro).toBe(true);
  }, 30_000);

  it("duplicados 40 %: ningún trozo se cuenta dos veces y el archivo es idéntico", async () => {
    const { p, enlace } = conEnlace({ duplicar: 0.4 });
    const datos = bytesDePrueba(200_000, 4);
    const r = await p.enviar(datos);
    expect(r.fase).toBe("completada");
    expect(r.integro).toBe(true);
    expect(enlace.a.estadisticas().duplicados).toBeGreaterThan(5);
  }, 30_000);

  it("MTU pequeña (8 KiB por mensaje, trozo de 4 KiB en base64 cabe): llega íntegro", async () => {
    const { p } = conEnlace({ mtu: 8 * 1024 });
    const r = await p.enviar(bytesDePrueba(150_000, 5));
    expect(r.fase).toBe("completada");
    expect(r.integro).toBe(true);
  }, 30_000);

  it("MTU menor que el trozo (3 KiB < 4 KiB base64): el remitente NO se queda colgado, da el error del canal con su motivo", async () => {
    const { p } = conEnlace({ mtu: 3 * 1024 });
    const r = await p.enviar(bytesDePrueba(60_000, 6));
    // Honesto: no completa y lo dice (el cable rechaza cada trozo, el motor agota sus reintentos).
    expect(r.fase).toBe("error");
    expect(r.motivo ?? "").toMatch(/trozo|canal|oferta|enviar/i);
    expect(r.integro).toBe(false);
  }, 30_000);
});

describe("SIM1216 · archivos con pérdida silenciosa de trozos (5 %, 20 %, 50 %)", () => {
  for (const perdida of [0.05, 0.2]) {
    it(`pérdida ${Math.round(perdida * 100)} % de trozos: el receptor pide los huecos y el archivo termina completo e íntegro`, async () => {
      const { p, enlace } = conEnlace({ perdida, soloTrozos: true, latenciaMs: 2 }, {}, { semilla: 11 });
      const datos = bytesDePrueba(200_000, 8);
      const r = await p.enviar(datos);
      expect(enlace.a.estadisticas().perdidos).toBeGreaterThan(0);
      expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
      expect(r.integro).toBe(true);
    }, 60_000);
  }

  it("pérdida 50 % de trozos (LÍMITE CONOCIDO): agota las 2 reanudaciones automáticas, falla con motivo honesto y NUNCA entrega un archivo incompleto", async () => {
    const { p, enlace } = conEnlace({ perdida: 0.5, soloTrozos: true, latenciaMs: 2 }, {}, { semilla: 11 });
    const datos = bytesDePrueba(200_000, 8);
    const r = await p.enviar(datos);
    expect(enlace.a.estadisticas().perdidos).toBeGreaterThan(10);
    expect(r.fase).toBe("error");
    expect(r.motivo ?? "").toMatch(/trozos/i);
    expect(r.integro).toBe(false);
    expect(p.recibidos.size).toBe(0);
  }, 60_000);
});

/* ══════════════════════════ Salto malicioso ══════════════════════════ */

describe("SIM1216 · un salto malicioso que altera los datos en tránsito", () => {
  it("trozo en base64 alterado a mitad de camino (transitorio): el receptor detecta el hash malo, pide re-transmisión y el archivo llega íntegro (SIM1217A)", async () => {
    let n = 0;
    const alterarUno = (d: Parameters<NonNullable<FallosCable["alterar"]>>[0]) => (++n === 5 ? corromperTrozoBase64(d) : d);
    const { p, enlace } = conEnlace({ alterar: alterarUno });
    const datos = bytesDePrueba(120_000, 9);
    const r = await p.enviar(datos);
    expect(enlace.a.estadisticas().alterados).toBe(1);
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    expect(p.recibidos.size).toBe(1);
    // El receptor también termina completado.
    await esperarHasta(() => p.motorB.listaTransferencias().some((t) => t.fase === "completada"), 3000);
    expect(p.motorB.listaTransferencias().some((t) => t.fase === "completada")).toBe(true);
  }, 60_000);

  it("trozo binario alterado (transitorio): el receptor detecta el hash malo, pide re-transmisión y el archivo llega íntegro (SIM1217A)", async () => {
    let n = 0;
    const { p, enlace } = conEnlace({ alterar: (d) => (++n === 3 ? corromperTrozoBinario(d) : d) }, {}, { binario: true, tamanoTrozo: 16 * 1024 });
    const datos = bytesDePrueba(180_000, 10);
    const r = await p.enviar(datos);
    expect(enlace.a.estadisticas().alterados).toBe(1);
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    expect(p.recibidos.size).toBe(1);
  }, 60_000);
});

/* ══════════════════════════ Trozo corrupto se re-pide (SIM1217A) ══════════════════════════ */

describe("SIM1217A · trozo corrupto: se vuelve a pedir y el archivo llega íntegro", () => {
  it("un trozo base64 corrupto: el receptor detecta el hash malo, pide SOLO ese trozo y el archivo termina completo e íntegro", async () => {
    let n = 0;
    const alterarUno = (d: Parameters<NonNullable<FallosCable["alterar"]>>[0]) => (++n === 7 ? corromperTrozoBase64(d) : d);
    const { p, enlace } = conEnlace({ alterar: alterarUno });
    const datos = bytesDePrueba(120_000, 19);
    const r = await p.enviar(datos);
    expect(enlace.a.estadisticas().alterados).toBe(1);
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    expect(p.recibidos.size).toBe(1);
    // El receptor también termina completado.
    await esperarHasta(() => p.motorB.listaTransferencias().some((t) => t.fase === "completada"), 3000);
    expect(p.motorB.listaTransferencias().some((t) => t.fase === "completada")).toBe(true);
  }, 60_000);

  it("un trozo binario corrupto: el receptor detecta el hash malo, pide SOLO ese trozo y el archivo termina completo e íntegro", async () => {
    let n = 0;
    const { p, enlace } = conEnlace({ alterar: (d) => (++n === 5 ? corromperTrozoBinario(d) : d) }, {}, { binario: true, tamanoTrozo: 16 * 1024 });
    const datos = bytesDePrueba(180_000, 20);
    const r = await p.enviar(datos);
    expect(enlace.a.estadisticas().alterados).toBe(1);
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    expect(p.recibidos.size).toBe(1);
  }, 60_000);

  it("varios trozos corruptos en distintas posiciones: todos se re-piden y el archivo llega íntegro", async () => {
    let n = 0;
    const alterarVarios = (d: Parameters<NonNullable<FallosCable["alterar"]>>[0]) => {
      n++;
      return (n === 3 || n === 8 || n === 14) ? corromperTrozoBase64(d) : d;
    };
    const { p, enlace } = conEnlace({ alterar: alterarVarios });
    const datos = bytesDePrueba(200_000, 21);
    const r = await p.enviar(datos);
    expect(enlace.a.estadisticas().alterados).toBe(3);
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    expect(p.recibidos.size).toBe(1);
  }, 60_000);

  it("trozo corrupto que supera el tope de reintentos: falla con motivo honesto y no entrega archivo incompleto", async () => {
    const { p, enlace } = conEnlace({
      alterar: (d) => corromperTrozoBase64(d), // todos los trozos corruptos
    }, {}, { semilla: 99 });
    const datos = bytesDePrueba(50_000, 22);
    const r = await p.enviar(datos);
    expect(enlace.a.estadisticas().alterados).toBeGreaterThan(0);
    expect(r.fase).toBe("error");
    expect(r.motivo ?? "").toMatch(/hash|integridad|reintentos/i);
    expect(r.integro).toBe(false);
    expect(p.recibidos.size).toBe(0);
  }, 60_000);
});

/* ══════════════════════════ Pérdida 50 % en TODOS los mensajes (SIM1217A) ══════════════════════════ */

// Config con timeouts más realistas para pérdida 50 % en control: permite que los reintentos funcionen.
const CFG_50PCT_CONTROL: ConfigMotorArchivos = {
  ...CFG_RAPIDA,
  tamanoChunkBase64: 8192, // trozos más grandes = menos trozos
  esperaTrozosFaltantesMs: 3000,
  intervaloLatidoMs: 200,
  esperaSinNoticiasMs: 10000,
  esperaVerificacionMs: () => 20000,
  reintento: { maxIntentos: 10, esperaBaseMs: 10, jitterMs: 2, esperaMaximaMs: 1000 },
};

function conEnlaceConfig(cfg: ConfigMotorArchivos, f: FallosCable = {}, vuelta: FallosCable = {}, extra: { binario?: boolean; tamanoTrozo?: number; semilla?: number } = {}) {
  const enlace = crearEnlaceSim({ ida: f, vuelta, ...extra });
  return { enlace, p: pareja(enlace.a, enlace.b, cfg) };
}

describe("SIM1217A · pérdida 50 % en todos los mensajes (control + trozos): ambos extremos acaban en el mismo estado", () => {
  it("pérdida 50 % en todo (oferta, aceptar, trozos, fin, ok): ambos extremos terminan completada o ambos error, nunca estados distintos", async () => {
    const { p, enlace } = conEnlaceConfig(CFG_50PCT_CONTROL, { perdida: 0.5, soloTrozos: false, latenciaMs: 2 }, { perdida: 0.5, latenciaMs: 2 }, { semilla: 42 });
    const datos = bytesDePrueba(50_000, 30);
    const r = await p.enviar(datos, "prueba.bin", "application/octet-stream", 90_000);
    // Verificar que ambos extremos están en el mismo estado final
    const estadoA = p.motorA.estadoDe(r.id);
    const estadosB = p.motorB.listaTransferencias().filter((t) => t.id === r.id);
    const estadoB = estadosB[0];
    expect(estadoA).toBeDefined();
    expect(estadoB).toBeDefined();
    // Ambos deben estar en el mismo estado terminal
    const fasesTerminales = new Set(["completada", "error", "rechazada", "cancelada"]);
    expect(fasesTerminales.has(estadoA!.fase)).toBe(true);
    expect(fasesTerminales.has(estadoB!.fase)).toBe(true);
    expect(estadoA!.fase).toBe(estadoB!.fase);
  }, 150_000);

  it("pérdida 50 % en todo con archivo más grande: consistencia de estados", async () => {
    const { p, enlace } = conEnlaceConfig(CFG_50PCT_CONTROL, { perdida: 0.5, soloTrozos: false, latenciaMs: 3 }, { perdida: 0.5, latenciaMs: 3 }, { semilla: 43 });
    const datos = bytesDePrueba(100_000, 31);
    const r = await p.enviar(datos, "prueba.bin", "application/octet-stream", 150_000);
    const estadoA = p.motorA.estadoDe(r.id);
    const estadosB = p.motorB.listaTransferencias().filter((t) => t.id === r.id);
    const estadoB = estadosB[0];
    expect(estadoA).toBeDefined();
    expect(estadoB).toBeDefined();
    const fasesTerminales = new Set(["completada", "error", "rechazada", "cancelada"]);
    expect(fasesTerminales.has(estadoA!.fase)).toBe(true);
    expect(fasesTerminales.has(estadoB!.fase)).toBe(true);
    expect(estadoA!.fase).toBe(estadoB!.fase);
  }, 200_000);
});

/* ══════════════════════════ Corte del medio a mitad ══════════════════════════ */

describe("SIM1216 · corte de un medio a mitad de la transferencia", () => {
  it("cable único: se corta 300 ms y vuelve → el motor espera «listo» y termina íntegro", async () => {
    const { p, enlace } = conEnlace({ latenciaMs: 3, bytesPorMs: 400 });
    const datos = bytesDePrueba(400_000, 12);
    const prom = p.enviar(datos);
    await new Promise((r) => setTimeout(r, 120));
    enlace.cortar();
    await new Promise((r) => setTimeout(r, 300));
    enlace.restaurar();
    const r = await prom;
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
  }, 40_000);

  it("sin ningún medio (cable cortado desde el principio): error honesto con motivo y sin «esperando-aceptacion» eterno (SIM1216: arreglado)", async () => {
    const { p, enlace } = conEnlace();
    enlace.cortar();
    const r = await p.enviar(bytesDePrueba(30_000, 13));
    expect(r.fase).toBe("error");
    expect(r.motivo ?? "").toMatch(/canal|medio|oferta/i);
    expect(r.integro).toBe(false);
    expect(enlace.a.estadisticas().rechazados).toBeGreaterThan(0);
  }, 15_000);

  it("el medio vuelve a tiempo para la oferta: se reintenta y la transferencia sigue (no se rinde al primer false)", async () => {
    const { p, enlace } = conEnlace();
    enlace.cortar();
    const datos = bytesDePrueba(30_000, 14);
    const prom = p.enviar(datos);
    await new Promise((r) => setTimeout(r, 8));
    enlace.restaurar();
    const r = await prom;
    // El medio vuelve a los 8 ms y la oferta se reintenta a los 5 y 10 ms (CFG_RAPIDA): tiene que completar, no «o error».
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
  }, 15_000);
});

/* ══════════════════════════ Multitrayecto ══════════════════════════ */

function multitrayecto(a: EnlaceSim, b: EnlaceSim, capA = 20_000, capB = 20_000) {
  const multiA = crearCanalMultitrayecto([
    { id: "wifi-lan", canal: a.a, lana: "lan-tcp", capacidadKbps: capA },
    { id: "ble-l2cap", canal: b.a, lana: "ble-l2cap", capacidadKbps: capB },
  ]);
  const multiB = crearCanalMultitrayecto([
    { id: "wifi-lan", canal: a.b, lana: "lan-tcp", capacidadKbps: capA },
    { id: "ble-l2cap", canal: b.b, lana: "ble-l2cap", capacidadKbps: capB },
  ]);
  return { multiA, multiB };
}

describe("SIM1216 · multitrayecto: dos medios a la vez (Wi‑Fi LAN + BLE L2CAP)", () => {
  it("los trozos se reparten por capacidad, cada trozo por UN solo medio, y el archivo llega íntegro", async () => {
    const wifi = crearEnlaceSim({ ida: { latenciaMs: 2 }, semilla: 1 });
    const ble = crearEnlaceSim({ ida: { latenciaMs: 6 }, semilla: 2 });
    const { multiA, multiB } = multitrayecto(wifi, ble, 30_000, 3_000);
    const p = pareja(multiA, multiB);
    const datos = bytesDePrueba(500_000, 14);
    const r = await p.enviar(datos);
    expect(r.fase).toBe("completada");
    expect(r.integro).toBe(true);
    const rep = multiA.reparto();
    const total = Object.values(rep).reduce((s, n) => s + n, 0);
    expect(total).toBe(p.motorA.estadoDe(r.id)?.trozos);
    expect(rep["wifi-lan"]).toBeGreaterThan(rep["ble-l2cap"]);
    expect(rep["ble-l2cap"]).toBeGreaterThan(0);
  }, 40_000);

  it("el Wi‑Fi se cae a mitad y no vuelve: el BLE sigue con lo que queda («conmutación de medio sin cortar»)", async () => {
    const wifi = crearEnlaceSim({ ida: { latenciaMs: 2, bytesPorMs: 300 }, semilla: 3 });
    const ble = crearEnlaceSim({ ida: { latenciaMs: 4, bytesPorMs: 150 }, semilla: 4 });
    const { multiA, multiB } = multitrayecto(wifi, ble, 20_000, 10_000);
    const p = pareja(multiA, multiB);
    const datos = bytesDePrueba(350_000, 15);
    const prom = p.enviar(datos);
    await new Promise((r) => setTimeout(r, 150));
    wifi.cortar();
    const r = await prom;
    // Esperado: completa por el medio vivo. Los trozos que iban en vuelo por el Wi‑Fi cortado se pierden y se piden por huecos.
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
    expect(multiA.reparto()["ble-l2cap"]).toBeGreaterThan(0);
  }, 60_000);

  it("el Wi‑Fi sale 400 ms (en vez de 20 s, reloj de prueba) y vuelve: el archivo termina íntegro", async () => {
    const wifi = crearEnlaceSim({ ida: { latenciaMs: 2, bytesPorMs: 300 }, semilla: 5 });
    const ble = crearEnlaceSim({ ida: { latenciaMs: 4, bytesPorMs: 120 }, semilla: 6 });
    const { multiA, multiB } = multitrayecto(wifi, ble, 20_000, 10_000);
    const p = pareja(multiA, multiB);
    const prom = p.enviar(bytesDePrueba(300_000, 16));
    await new Promise((r) => setTimeout(r, 100));
    wifi.cortar();
    await new Promise((r) => setTimeout(r, 400));
    wifi.restaurar();
    const r = await prom;
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
  }, 60_000);

  it("los dos medios con pérdida 15 % de trozos: se recuperan por huecos", async () => {
    const wifi = crearEnlaceSim({ ida: { latenciaMs: 2, perdida: 0.15, soloTrozos: true }, semilla: 7 });
    const ble = crearEnlaceSim({ ida: { latenciaMs: 5, perdida: 0.15, soloTrozos: true }, semilla: 8 });
    const { multiA, multiB } = multitrayecto(wifi, ble);
    const p = pareja(multiA, multiB);
    const r = await p.enviar(bytesDePrueba(250_000, 17));
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
  }, 60_000);
});

/* ══════════════════════════ La oferta de reanudación se pierde ══════════════════════════ */

describe("SIM1216 · reanudación automática cuando la oferta que la pide también se pierde", () => {
  it("falta un trozo y la oferta de reanudación no llega: el remitente NO se queda «reanudando» para siempre, termina (entregado o error con motivo)", async () => {
    let trozosVistos = 0;
    let ofertas = 0;
    const texto = (d: string | ArrayBuffer) => (typeof d === "string" ? d : "");
    const { p } = conEnlace({
      descartar: (d) => {
        const t = texto(d);
        if (t.includes('"t":"archivo.chunk"') && ++trozosVistos === 4) return true; // se pierde el trozo 4 la primera vez
        if (t.includes('"t":"archivo.oferta"') && ++ofertas === 2) return true; // y se pierde la oferta de reanudación
        return false;
      },
    });
    const datos = bytesDePrueba(120_000, 99);
    const r = await p.enviar(datos);
    // Esperado: la oferta se vuelve a mandar y el archivo llega íntegro (y, si no pudiera, un error con motivo, nunca un «reanudando» eterno).
    expect(r.fase, `motivo: ${r.motivo}`).toBe("completada");
    expect(r.integro).toBe(true);
  }, 40_000);
});
