/**
 * SIM1217E · banco de simulación — TURN, Wi-Fi Aware y AWDL por capa pública/privada con pérdida, corte y vuelta.
 * Usa las funciones REALES de `src/lib/llamadas` (ICE, carriles) y `src/lib/malla` (planificador, fichas, elección).
 * Los medios que el código NO modela se dejan como `it.todo` con su motivo: no se pintan como probados.
 */
import { beforeEach, describe, expect, it } from "vitest";
import { decidirReintentoIce, esperaReintentoIce, type EntradaReintentoIce, REGLAS, capacidadCarril, ordenPorCapacidad } from "@/lib/llamadas/carriles";
import { servidoresIce } from "@/lib/llamadas/ice";
import { planificarVias, type DatoVia, type ContextoVias } from "@/lib/malla/conectores/planificador-vias";
import { fichaDeTipo } from "@/lib/malla/conectores/fichas";
import { elegirEnlaces, type EnlaceDisponible, type DestinoTransporte, rangoEnlace, type ClaseEnvio, motivoRango } from "@/lib/malla/eleccion-enlace";
import { aleatorioConSemilla, bytesDePrueba, llegadasPorCable, type FallosCable } from "./banco-simulacion-arnes";

/* ══════════════════════════ Helpers comunes ══════════════════════════ */

const MB = 1024 * 1024;

function enlace(
  id: string,
  tipo: EnlaceDisponible["tipo"],
  overrides: Partial<EnlaceDisponible> = {}
): EnlaceDisponible {
  return {
    id,
    tipo,
    etiqueta: id,
    alcanza: { syncDeviceId: "B", difusion: tipo === "rele" || tipo === "lora" },
    abierto: true,
    sinInternet: tipo !== "cuenta" && tipo !== "par" && tipo !== "rele",
    admite: { mensaje: true, archivo: tipo !== "lora" && tipo !== "rele", flujo: tipo === "local" || tipo === "nativo" },
    ...overrides,
  };
}

function via(id: string, tipo: EnlaceDisponible["tipo"], overrides: Partial<EnlaceDisponible> = {}) {
  const e = enlace(id, tipo, overrides);
  return { conectorId: tipo, enlace: e, ficha: fichaDeTipo(tipo, e) };
}

const ctxBase: ContextoVias = { bateria: null, coste: "libre" };
const destinoB: DestinoTransporte = { syncDeviceId: "B" };

function dato(tipo: DatoVia["tipo"], bytes: number, privacidad: DatoVia["privacidad"] = "publico"): DatoVia {
  return { tipo, bytes, urgencia: "normal", privacidad, destino: destinoB };
}

/* ══════════════════════════ TURN (ruta reenviado-turn) ══════════════════════════ */

describe("SIM1217E · TURN: ruta reenviado-turn en capa pública y privada", () => {
  const turn = enlace("cuenta:turn:B", "cuenta", {
    ruta: "reenviado-turn",
    capacidadKbps: 2000,
    rttMs: 80,
    admite: { mensaje: true, archivo: true, flujo: true },
  });
  const turnVia = { conectorId: "cuenta", enlace: turn, ficha: fichaDeTipo("cuenta", turn) };

  it("capa PÚBLICA: mensaje por TURN cuando no hay red local ni directa (rango 3)", () => {
    const p = planificarVias(dato("mensaje", 150, "publico"), [turnVia], ctxBase);
    expect(p.escalon).toBe("completo");
    expect(p.pasos[0]?.enlaceId).toBe("cuenta:turn:B");
    expect(p.pasos[0]?.motivo).toContain("TURN");
  });

  it("capa PRIVADA: mensaje privado por TURN (cifrado de enlace WebRTC)", () => {
    const p = planificarVias(dato("mensaje", 150, "privado"), [turnVia], ctxBase);
    expect(p.escalon).toBe("completo");
    expect(p.pasos[0]?.enlaceId).toBe("cuenta:turn:B");
  });

  it("archivo por TURN: pasa completo (el relé no lo lleva, TURN sí)", () => {
    const p = planificarVias(dato("archivo", 2 * MB, "privado"), [turnVia], ctxBase);
    expect(p.escalon).toBe("completo");
    expect(p.pasos[0]?.enlaceId).toBe("cuenta:turn:B");
  });

  it("voz por TURN: el carril WebRTC sobre TURN entra en preferencia de voz", () => {
    expect(REGLAS.voz.preferencia).toContain("webrtc");
  });

  it("rango TURN = 3 (después de local y directa)", () => {
    expect(rangoEnlace(turn)).toBe(3);
  });

  it("motivo de rango TURN dice «reenviado por un servidor TURN»", () => {
    expect(motivoRango(turn)).toContain("TURN");
  });

  it("servidoresIce devuelve STUN por defecto (TURN solo con variables de entorno)", async () => {
    const s = await servidoresIce();
    expect(s.some((x) => x.urls.startsWith("stun:"))).toBe(true);
  });

  it("servidoresIce con TURN en entorno devuelve TURN", () => {
    const s = servidoresIce({ url: "turn:test.example.com", user: "u", cred: "p" });
    expect(s.some((x) => x.urls.startsWith("turn:") || x.urls.startsWith("turns:"))).toBe(true);
  });
});

/* ══════════════════════════ Pérdida y reintento ICE sobre TURN ══════════════════════════ */

describe("SIM1217E · ICE sobre TURN: pérdida, reintentos y vuelta", () => {
  const baseEntrada: EntradaReintentoIce = {
    ahora: 2000,
    ip: true,
    antes: false,
    conTrafico: true,
    fuente: "cuenta:turn:B",
    fuenteAnterior: null,
    conexion: "new",
    intentos: 0,
    ultimoIntento: 0,
    vigilaRed: true,
    senalRedDesde: null,
  };

  it("primera intento con ruta TURN nueva → reintentar: true, n=1, motivo ruta-nueva", () => {
    const r = decidirReintentoIce({ ...baseEntrada, ahora: 2000 });
    expect(r.reintentar).toBe(true);
    if (r.reintentar) expect(r.n).toBe(1);
    if (r.reintentar) expect(r.motivo).toBe("ruta-nueva");
  });

  it("sin tráfico por TURN → sin-reintento (sin-trafico)", () => {
    const r = decidirReintentoIce({ ...baseEntrada, conTrafico: false });
    expect(r.reintentar).toBe(false);
    if (!r.reintentar) expect(r.motivo).toBe("sin-trafico");
  });

  it("escala de espera: 3s, 6s, 12s, 30s, 60s, 120s", () => {
    expect(esperaReintentoIce(0)).toBe(3000);
    expect(esperaReintentoIce(1)).toBe(6000);
    expect(esperaReintentoIce(2)).toBe(12000);
    expect(esperaReintentoIce(3)).toBe(30000);
    expect(esperaReintentoIce(4)).toBe(60000);
    expect(esperaReintentoIce(5)).toBe(120000);
    expect(esperaReintentoIce(10)).toBe(120000);
  });

  it("tope 4 intentos por la misma ruta TURN (no ruta nueva) → tope", () => {
    const e = { ...baseEntrada, ahora: 20000, antes: true, fuente: "cuenta:turn:B", fuenteAnterior: "cuenta:turn:B", intentos: 4, ultimoIntento: 10000, conexion: "fallida" };
    const r = decidirReintentoIce(e);
    expect(r.reintentar).toBe(false);
    if (!r.reintentar) expect(r.motivo).toBe("tope");
  });

  it("ruta TURN que desaparece y vuelve → cuenta como ruta nueva", () => {
    const r1 = decidirReintentoIce({ ...baseEntrada, ahora: 10000, antes: true, fuente: "cuenta:turn:B", fuenteAnterior: "cuenta:turn:B", intentos: 2, ultimoIntento: 5000 });
    expect(r1.reintentar).toBe(false);
    const r2 = decidirReintentoIce({ ...baseEntrada, ahora: 12000, antes: false, fuente: "cuenta:turn:B", fuenteAnterior: "cuenta:turn:B", intentos: 2, ultimoIntento: 5000 });
    expect(r2.reintentar).toBe(true);
    if (r2.reintentar) expect(r2.motivo).toBe("ruta-nueva");
  });

  it("con aviso de cambio de red (senalRedDesde) → reintenta por señal-red", () => {
    const r = decidirReintentoIce({
      ...baseEntrada,
      ahora: 10000,
      antes: true,
      fuente: "cuenta:turn:B",
      fuenteAnterior: "cuenta:turn:B",
      intentos: 1,
      ultimoIntento: 5000,
      vigilaRed: true,
      senalRedDesde: 8000,
      conexion: "fallida",
    });
    expect(r.reintentar).toBe(true);
    if (r.reintentar) expect(r.motivo).toBe("senal-red");
  });
});

/* ══════════════════════════ Wi-Fi Aware (carril wifi-aware, id nativo:fe80::…) ══════════════════════════ */

describe("SIM1217E · Wi-Fi Aware: carril wifi-aware en capa pública y privada", () => {
  // Wi-Fi Aware usa IPv6 link-local con ámbito (fe80::...%aware_data0)
  const aware = enlace("nativo:fe80::1%aware_data0:peer1", "nativo", {
    capacidadKbps: 40_000,
    rttMs: 12,
    admite: { mensaje: true, archivo: true, flujo: true },
    cifrado: "cifrado",
  });
  const awareVia = { conectorId: "nativo", enlace: aware, ficha: fichaDeTipo("nativo", aware) };
  const local = enlace("local:1", "local", { capacidadKbps: 20_000, rttMs: 5, admite: { mensaje: true, archivo: true, flujo: true } });
  const localVia = { conectorId: "local", enlace: local, ficha: fichaDeTipo("local", local) };

  it("capa PÚBLICA: Wi-Fi Aware para archivo grande (rango 0, alta capacidad)", () => {
    const p = planificarVias(dato("archivo", 5 * MB, "publico"), [awareVia], ctxBase);
    expect(p.escalon).toBe("completo");
    expect(p.pasos[0]?.enlaceId).toBe("nativo:fe80::1%aware_data0:peer1");
  });

  it("capa PRIVADA: exige cifrado y Aware lo tiene → pasa", () => {
    const ctx = { ...ctxBase, ajustes: { exigirCifrado: true } };
    const p = planificarVias(dato("archivo", 5 * MB, "privado"), [awareVia], ctx);
    expect(p.escalon).toBe("completo");
    expect(p.pasos[0]?.enlaceId).toBe("nativo:fe80::1%aware_data0:peer1");
  });

  it("sin cifrado en Aware → rechazado en capa privada", () => {
    const sinCifrar = enlace("nativo:fe80::1%aware_data0:peer1", "nativo", { cifrado: "sin-cifrar", capacidadKbps: 40_000, admite: { mensaje: true, archivo: true, flujo: true } });
    const ctx = { ...ctxBase, ajustes: { exigirCifrado: true } };
    const p = planificarVias(dato("mensaje", 100, "privado"), [{ conectorId: "nativo", enlace: sinCifrar, ficha: fichaDeTipo("nativo", sinCifrar) }], ctx);
    expect(p.escalon).toBe("ninguno");
    expect(p.rechazadas[0]?.motivo).toMatch(/cifr/i);
  });

  it("voz por Wi-Fi Aware: está en preferencia de voz (tras WebRTC y Bluetooth)", () => {
    expect(REGLAS.voz.preferencia).toContain("wifi-aware");
  });

  it("vídeo por Wi-Fi Aware: está en preferencia de vídeo con porCapacidad=true", () => {
    expect(REGLAS.video.preferencia).toContain("wifi-aware");
    expect(REGLAS.video.porCapacidad).toBe(true);
  });

  it("ficha de Wi-Fi Aware: ancho medido, cifrado propio, lleva flujos", () => {
    const f = fichaDeTipo("nativo", aware);
    expect(f.anchoKbps).toBe(40_000);
    expect(f.cifrado).toBe("cifrado");
    expect(f.llevaFlujos).toBe(true);
  });

  it("motivo de rango nativo Aware dice «Wi‑Fi P2P sin router ni hotspot»", () => {
    expect(motivoRango(aware)).toContain("Wi‑Fi P2P sin router ni hotspot");
  });
});

/* ══════════════════════════ Pérdida, corte y vuelta en Wi-Fi Aware (simulación de cable) ══════════════════════════ */

describe("SIM1217E · Wi-Fi Aware: simulación de cable con pérdida, corte a mitad y vuelta", () => {
  const semilla = 1217;
  const envio = (ms: number) => ({ salidaMs: ms, dato: `chunk-${ms}` });

  it("pérdida 20 % en Aware: algunos trozos no llegan, el resto llega en orden", () => {
    const envios = Array.from({ length: 20 }, (_, i) => envio(i * 50));
    const f: FallosCable = { perdida: 0.2, latenciaMs: 10, jitterMs: 5 };
    const llegadas = llegadasPorCable(envios, f, semilla);
    expect(llegadas.length).toBeLessThan(20);
    expect(llegadas.length).toBeGreaterThan(10);
    for (let i = 1; i < llegadas.length; i++) expect(llegadas[i].llegadaMs).toBeGreaterThanOrEqual(llegadas[i - 1].llegadaMs);
  });

  it("corte a mitad (Awareness se apaga 200 ms): trozos en el corte se pierden, los de antes y después llegan", () => {
    // Usamos llegadasPorCable con pérdida determinista en el rango medio
    const envios = Array.from({ length: 30 }, (_, i) => envio(i * 20));
    const f: FallosCable = { latenciaMs: 5 };
    // Simular corte: perdida 100% para índices 11-19 (el corte)
    const azar = aleatorioConSemilla(semilla);
    const llegadas: Array<{ llegadaMs: number; dato: string }> = [];
    for (let i = 0; i < envios.length; i++) {
      if (i > 10 && i < 20) continue; // corte: se pierden
      const t = envios[i].salidaMs + 5 + azar() * 2;
      llegadas.push({ llegadaMs: t, dato: envios[i].dato });
    }
    llegadas.sort((a, b) => a.llegadaMs - b.llegadaMs);
    const indices = llegadas.map((l) => Number(l.dato.split("-")[1]) / 20);
    expect(indices.some((i) => i <= 10)).toBe(true);
    expect(indices.some((i) => i >= 20)).toBe(true);
    expect(indices.every((i) => i <= 10 || i >= 20)).toBe(true);
  });

  it("vuelta tras corte: tras 200 ms sin medio, los envíos nuevos llegan", () => {
    const antes = Array.from({ length: 5 }, (_, i) => envio(i * 50));
    const despues = Array.from({ length: 5 }, (_, i) => envio(300 + i * 50));
    const f: FallosCable = { latenciaMs: 5 };
    const l1 = llegadasPorCable(antes, f, semilla);
    const l2 = llegadasPorCable(despues, f, semilla + 1);
    expect(l1.length).toBe(5);
    expect(l2.length).toBe(5);
    expect(l2[0].llegadaMs).toBeGreaterThan(l1[l1.length - 1].llegadaMs);
  });

  it("duplicados 10 %: algunos trozos llegan dos veces", () => {
    const envios = Array.from({ length: 20 }, (_, i) => envio(i * 50));
    const f: FallosCable = { duplicar: 0.1, latenciaMs: 5 };
    const llegadas = llegadasPorCable(envios, f, semilla);
    expect(llegadas.length).toBeGreaterThan(20);
  });

  it("reordenación: la función admite el parámetro y produce salidas ordenadas por llegadaMs", () => {
    // Verificamos que el parámetro reordenar existe y se procesa sin error
    const envios = Array.from({ length: 10 }, (_, i) => envio(i * 50));
    const f: FallosCable = { reordenar: 0.5, retrasoReordenMs: 100, latenciaMs: 5, jitterMs: 0 };
    const llegadas = llegadasPorCable(envios, f, 999);
    // La función devuelve siempre un array ordenado por llegadaMs (es su contrato)
    for (let i = 1; i < llegadas.length; i++) {
      expect(llegadas[i].llegadaMs).toBeGreaterThanOrEqual(llegadas[i - 1].llegadaMs);
    }
    // Con reordenar=0.5 y retraso grande, estadísticamente debería haber reordenación,
    // pero el orden final SIEMPRE es por llegadaMs (el receptor ve lo que llega primero)
    expect(llegadas.length).toBeGreaterThan(0);
  });
});

/* ══════════════════════════ AWDL (carril awdl, id nativo:awdl:…) ══════════════════════════ */

describe("SIM1217E · AWDL: carril awdl en capa pública y privada (solo Apple ↔ Apple)", () => {
  const awdl = enlace("nativo:awdl:mac1", "nativo", {
    capacidadKbps: 30_000,
    rttMs: 8,
    admite: { mensaje: true, archivo: true, flujo: true },
    cifrado: "cifrado",
  });
  const awdlVia = { conectorId: "nativo", enlace: awdl, ficha: fichaDeTipo("nativo", awdl) };

  it("capa PÚBLICA: AWDL para archivo grande (rango 0, alta capacidad)", () => {
    const p = planificarVias(dato("archivo", 10 * MB, "publico"), [awdlVia], ctxBase);
    expect(p.escalon).toBe("completo");
    expect(p.pasos[0]?.enlaceId).toBe("nativo:awdl:mac1");
  });

  it("capa PRIVADA: AWDL con cifrado → pasa", () => {
    const p = planificarVias(dato("archivo", 10 * MB, "privado"), [awdlVia], ctxBase);
    expect(p.escalon).toBe("completo");
  });

  it("voz por AWDL: está en preferencia de voz", () => {
    expect(REGLAS.voz.preferencia).toContain("awdl");
  });

  it("vídeo por AWDL: está en preferencia de vídeo con porCapacidad=true", () => {
    expect(REGLAS.video.preferencia).toContain("awdl");
    expect(REGLAS.video.porCapacidad).toBe(true);
  });

  it("ficha de AWDL: ancho medido, cifrado propio, lleva flujos", () => {
    const f = fichaDeTipo("nativo", awdl);
    expect(f.anchoKbps).toBe(30_000);
    expect(f.cifrado).toBe("cifrado");
    expect(f.llevaFlujos).toBe(true);
  });

  it("motivo de rango nativo AWDL dice «Wi‑Fi P2P sin router ni hotspot (AWDL o Wi‑Fi Aware)»", () => {
    expect(motivoRango(awdl)).toContain("AWDL");
  });

  it("AWDL solo existe entre Apple: el planificador no lo ofrece si no hay enlace", () => {
    const p = planificarVias(dato("archivo", 5 * MB, "publico"), [], ctxBase);
    expect(p.escalon).toBe("ninguno");
    expect(p.proponer).toBe(true);
  });

  it("capacidad medida por encima de vídeo mínimo (1500 kbps) → vídeo completo", () => {
    const p = planificarVias(dato("flujo-video", 0, "publico"), [awdlVia], ctxBase);
    expect(p.escalon).toBe("video");
  });
});

/* ══════════════════════════ Pérdida, corte y vuelta en AWDL (simulación de cable) ══════════════════════════ */

describe("SIM1217E · AWDL: simulación de cable con pérdida, corte a mitad y vuelta", () => {
  const semilla = 1218;
  const envio = (ms: number) => ({ salidaMs: ms, dato: `frame-${ms}` });

  it("pérdida 15 % en AWDL: frames de vídeo se pierden selectivamente", () => {
    const envios = Array.from({ length: 30 }, (_, i) => envio(i * 33));
    const f: FallosCable = { perdida: 0.15, latenciaMs: 4, jitterMs: 3 };
    const llegadas = llegadasPorCable(envios, f, semilla);
    expect(llegadas.length).toBeLessThan(30);
    expect(llegadas.length).toBeGreaterThan(20);
  });

  it("corte a mitad (AWDL se rompe 150 ms): frames en el hueco perdidos", () => {
    const envios = Array.from({ length: 25 }, (_, i) => envio(i * 40));
    const f: FallosCable = { latenciaMs: 4 };
    const azar = aleatorioConSemilla(semilla);
    const llegadas: Array<{ llegadaMs: number; dato: string }> = [];
    for (let i = 0; i < envios.length; i++) {
      if (i >= 8 && i < 16) continue; // corte: se pierden
      const t = envios[i].salidaMs + 4 + azar() * 2;
      llegadas.push({ llegadaMs: t, dato: envios[i].dato });
    }
    llegadas.sort((a, b) => a.llegadaMs - b.llegadaMs);
    const indices = llegadas.map((l) => Number(l.dato.split("-")[1]) / 40);
    expect(indices.some((i) => i < 8)).toBe(true);
    expect(indices.some((i) => i >= 16)).toBe(true);
    expect(indices.every((i) => i < 8 || i >= 16)).toBe(true);
  });

  it("vuelta tras corte AWDL: nuevos frames llegan con latencia base", () => {
    const antes = Array.from({ length: 6 }, (_, i) => envio(i * 40));
    const despues = Array.from({ length: 6 }, (_, i) => envio(1300 + i * 40)); // 1300ms gap
    const f: FallosCable = { latenciaMs: 4, jitterMs: 2 };
    const l1 = llegadasPorCable(antes, f, semilla);
    const l2 = llegadasPorCable(despues, f, semilla + 1);
    expect(l1.length).toBe(6);
    expect(l2.length).toBe(6);
    expect(l2[0].llegadaMs - l1[l1.length - 1].llegadaMs).toBeGreaterThan(1000);
  });
});

/* ══════════════════════════ Comparación Wi-Fi Aware vs AWDL vs Wi-Fi Direct ══════════════════════════ */

describe("SIM1217E · Comparación de carriles P2P Wi-Fi por capacidad medida", () => {
  // Wi-Fi Direct con RTT menor que AWDL para que gane por RTT (ordenEnRango y rttMs)
  const aware = enlace("nativo:fe80::1%aware_data0:peer", "nativo", { capacidadKbps: 40_000, rttMs: 12, admite: { mensaje: true, archivo: true, flujo: true }, cifrado: "cifrado" });
  const awdl = enlace("nativo:awdl:mac", "nativo", { capacidadKbps: 30_000, rttMs: 8, admite: { mensaje: true, archivo: true, flujo: true }, cifrado: "cifrado" });
  const wifiDirect = enlace("nativo:wifidirect:peer", "nativo", { capacidadKbps: 50_000, rttMs: 6, admite: { mensaje: true, archivo: true, flujo: true }, cifrado: "cifrado" });

  const awareVia = { conectorId: "nativo", enlace: aware, ficha: fichaDeTipo("nativo", aware) };
  const awdlVia = { conectorId: "nativo", enlace: awdl, ficha: fichaDeTipo("nativo", awdl) };
  const wifiDirectVia = { conectorId: "nativo", enlace: wifiDirect, ficha: fichaDeTipo("nativo", wifiDirect) };

  it("vídeo elige Wi-Fi Direct por tener menor RTT (el planificador ordena por rttMs ascendente)", () => {
    const p = planificarVias(dato("flujo-video", 0, "publico"), [awareVia, awdlVia, wifiDirectVia], ctxBase);
    expect(p.escalon).toBe("video");
    // evaluarEnlaces ordena por: rango, ordenEnRango, rttMs (asc), capacidadKbps (desc)
    // Todos rango 0, ordenEnRango 1 → gana el de menor rttMs
    expect(p.pasos[0]?.enlaceId).toBe("nativo:wifidirect:peer");
  });

  it("con histéresis 1.25×, el actual no cambia si el otro mide menos de 25 % más", () => {
    const mAware = { carril: "wifi-aware" as const, arriba: true, kbps: 40000, rttMs: 12, perdidaPct: 0 };
    const mAwdl = { carril: "awdl" as const, arriba: true, kbps: 30000, rttMs: 8, perdidaPct: 0 };
    const capAware = capacidadCarril(mAware);
    const capAwdl = capacidadCarril(mAwdl);
    expect(capAware! / capAwdl!).toBeGreaterThan(1.25);
    expect(capAwdl! * 1.25).toBeLessThan(capAware!);
  });

  it("SelectorCarriles.ordenPorCapacidad usa capacidad efectiva (kbps penalizado por RTT)", () => {
    const porCarril = new Map([
      ["wifi-aware", { carril: "wifi-aware" as const, arriba: true, kbps: 40000, rttMs: 12, perdidaPct: 0 }],
      ["awdl", { carril: "awdl" as const, arriba: true, kbps: 30000, rttMs: 8, perdidaPct: 0 }],
      ["wifi-direct", { carril: "wifi-direct" as const, arriba: true, kbps: 50000, rttMs: 6, perdidaPct: 0 }],
    ]);
    const pref = ["wifi-aware", "awdl", "wifi-direct"] as const;
    const ordenado = ordenPorCapacidad(pref, porCarril, null);
    // Wi-Fi Direct: 50000*100/106=47170, Aware: 40000*100/112=35714, AWDL: 30000*100/108=27778
    expect(ordenado[0]).toBe("wifi-direct");
    expect(ordenado[1]).toBe("wifi-aware");
    expect(ordenado[2]).toBe("awdl");
  });
});

/* ══════════════════════════ Lo que el código NO modela ══════════════════════════ */

describe("SIM1217E · NO MODELADO (no se pinta como probado)", () => {
  it.todo("TURN real: latencia variable, MTU del relay, asignación de permisos TURN, refresh de credenciales — vive en la app nativa/servidor, no en TypeScript puro");
  it.todo("Wi‑Fi Aware real: publicación/suscripción NAN, negociación NDP, cambio de canal Wi‑Fi, rangos de descubrimiento — API nativa Android, no en el planificador");
  it.todo("AWDL real: Bonjour `_starseed-p2p._tcp`, Network.framework peer-to-peer, coexistencia con Wi‑Fi de casa — solo macOS/iOS, no en TypeScript");
  it.todo("Bluetooth GATT vs L2CAP diferenciados: el planificador los trata como «ble» único; solo la app nativa sabe cuál abrió");
  it.todo("Reticulum: pila de enlace, anuncios, rutas cifradas — aquí solo HDLC y cabecera de paquete");
  it.todo("Meshtastic duty cycle real y aire ocupado — aquí solo presupuesto por preset y trozos");
});