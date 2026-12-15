// Pruebas de las rutinas programadas de bots (BKL1214).
import { describe, expect, it } from "vitest";
import type { Bot } from "../tipos";
import {
  MIN_CADA_MS,
  MAX_RUTINAS_ACTIVAS,
  MARGEN_RETRASO_MS,
  FALLOS_PAUSA,
  crearRutina,
  puedeActivar,
  debeEjecutar,
  registrarResultado,
  type Rutina,
} from "../rutinas-bot";

const AHORA = 1_800_000_000_000;
const MINUTO = 60 * 1000;
const HORA = 60 * MINUTO;

function bot(cuentaId = "cuenta-A"): Bot {
  return {
    id: "b1",
    nombre: "Astraura",
    origen: "astraura",
    gobierno: "jerarquico",
    activo: true,
    dueno: { tipo: "perfil", id: "perfil-1", cuentaId },
    personalidad: { calidez: 0.7, energia: 0.5, formalidad: 0.4, curiosidad: 0.6, humor: 0.4, concision: 0.5 },
    cuerpo: { forma: "orbe", tono: 200, escala: 1 },
    sentidosHabilitados: [],
  };
}

function rutinaValida(cuentaId = "cuenta-A", sobreescritura: Partial<Rutina> = {}): Rutina {
  return crearRutina({
    id: "r1",
    bot: bot(cuentaId),
    cadaMs: 30 * MINUTO,
    ...sobreescritura,
  }) as Rutina;
}

describe("constantes", () => {
  it("MIN_CADA_MS = 15 minutos", () => {
    expect(MIN_CADA_MS).toBe(15 * MINUTO);
  });
  it("MAX_RUTINAS_ACTIVAS = 20", () => {
    expect(MAX_RUTINAS_ACTIVAS).toBe(20);
  });
  it("MARGEN_RETRASO_MS = 15 minutos", () => {
    expect(MARGEN_RETRASO_MS).toBe(15 * MINUTO);
  });
  it("FALLOS_PAUSA = 3", () => {
    expect(FALLOS_PAUSA).toBe(3);
  });
});

describe("crearRutina", () => {
  it("impone el mínimo de 15 min: menos rechaza, igual o más acepta", () => {
    expect("problemas" in crearRutina({ id: "r", bot: bot(), cadaMs: 14 * MINUTO })).toBe(true);
    expect("problemas" in crearRutina({ id: "r", bot: bot(), cadaMs: MIN_CADA_MS })).toBe(false);
    expect("problemas" in crearRutina({ id: "r", bot: bot(), cadaMs: 30 * MINUTO })).toBe(false);
  });
  it("valores por defecto: ultimaEjecucion=0, fallosSeguidos=0, pausada=false, aviso=false", () => {
    const r = crearRutina({ id: "r", bot: bot(), cadaMs: 30 * MINUTO }) as Rutina;
    expect(r.ultimaEjecucion).toBe(0);
    expect(r.fallosSeguidos).toBe(0);
    expect(r.pausada).toBe(false);
    expect(r.aviso).toBe(false);
  });
  it("permite sobrescribir ultimaEjecucion, fallosSeguidos y pausada", () => {
    const r = crearRutina({
      id: "r",
      bot: bot(),
      cadaMs: 30 * MINUTO,
      ultimaEjecucion: AHORA - HORA,
      fallosSeguidos: 2,
      pausada: true,
    }) as Rutina;
    expect(r.ultimaEjecucion).toBe(AHORA - HORA);
    expect(r.fallosSeguidos).toBe(2);
    expect(r.pausada).toBe(true);
  });
});

describe("puedeActivar", () => {
  it("cuenta solo rutinas no pausadas de la misma cuenta", () => {
    const r1 = rutinaValida("cuenta-A", { id: "r1", pausada: false });
    const r2 = rutinaValida("cuenta-A", { id: "r2", pausada: true });
    const r3 = rutinaValida("cuenta-B", { id: "r3", pausada: false });
    expect(puedeActivar([r1, r2, r3], "cuenta-A")).toBe(true); // solo r1 activa en cuenta-A
    expect(puedeActivar([r1, r2, r3], "cuenta-B")).toBe(true); // solo r3 activa en cuenta-B
  });
  it("rechaza la rutina 21 activa de la misma cuenta", () => {
    const rutinas: Rutina[] = [];
    for (let i = 0; i < MAX_RUTINAS_ACTIVAS; i++) {
      rutinas.push(rutinaValida("cuenta-A", { id: `r${i}`, pausada: false }));
    }
    expect(puedeActivar(rutinas, "cuenta-A")).toBe(false);
    // una pausada no cuenta
    rutinas.push(rutinaValida("cuenta-A", { id: "extra", pausada: true }));
    expect(puedeActivar(rutinas, "cuenta-A")).toBe(false);
  });
});

describe("debeEjecutar", () => {
  it("false si está pausada", () => {
    const r = rutinaValida("cuenta-A", { pausada: true });
    expect(debeEjecutar(r, AHORA)).toBe(false);
  });
  it("true si nunca se ejecutó (ultimaEjecucion = 0)", () => {
    const r = rutinaValida("cuenta-A", { ultimaEjecucion: 0 });
    expect(debeEjecutar(r, AHORA)).toBe(true);
  });
  it("true si pasó el intervalo exacto", () => {
    const r = rutinaValida("cuenta-A", { cadaMs: 30 * MINUTO, ultimaEjecucion: AHORA - 30 * MINUTO });
    expect(debeEjecutar(r, AHORA)).toBe(true);
  });
  it("true si pasó más del intervalo pero dentro del margen de 15 min", () => {
    const r = rutinaValida("cuenta-A", { cadaMs: 30 * MINUTO, ultimaEjecucion: AHORA - 40 * MINUTO });
    expect(debeEjecutar(r, AHORA)).toBe(true);
  });
  it("'saltar' si pasó más de 15 min de retraso sobre la hora prevista", () => {
    const r = rutinaValida("cuenta-A", { cadaMs: 30 * MINUTO, ultimaEjecucion: AHORA - 46 * MINUTO });
    expect(debeEjecutar(r, AHORA)).toBe("saltar");
  });
  it("false si aún no toca (dentro del intervalo)", () => {
    const r = rutinaValida("cuenta-A", { cadaMs: 30 * MINUTO, ultimaEjecucion: AHORA - 10 * MINUTO });
    expect(debeEjecutar(r, AHORA)).toBe(false);
  });
});

describe("registrarResultado", () => {
  it("éxito: pone fallosSeguidos a 0 y actualiza ultimaEjecucion", () => {
    const r = rutinaValida("cuenta-A", { fallosSeguidos: 2, ultimaEjecucion: AHORA - HORA });
    const r2 = registrarResultado(r, { ok: true }, AHORA);
    expect(r2.fallosSeguidos).toBe(0);
    expect(r2.ultimaEjecucion).toBe(AHORA);
    expect(r2.pausada).toBe(false);
  });
  it("fallo: incrementa fallosSeguidos, no pausa hasta 3", () => {
    let r = rutinaValida("cuenta-A", { fallosSeguidos: 0 });
    r = registrarResultado(r, { ok: false }, AHORA);
    expect(r.fallosSeguidos).toBe(1);
    expect(r.pausada).toBe(false);
    r = registrarResultado(r, { ok: false }, AHORA);
    expect(r.fallosSeguidos).toBe(2);
    expect(r.pausada).toBe(false);
    r = registrarResultado(r, { ok: false }, AHORA);
    expect(r.fallosSeguidos).toBe(3);
    expect(r.pausada).toBe(true);
    expect(r.aviso).toBe(true); // aviso la primera vez
  });
  it("necesitaPersona: pausa de inmediato y avisa una vez", () => {
    let r = rutinaValida("cuenta-A", { fallosSeguidos: 0 });
    r = registrarResultado(r, { ok: false, necesitaPersona: true }, AHORA);
    expect(r.pausada).toBe(true);
    expect(r.aviso).toBe(true);
    expect(r.fallosSeguidos).toBe(1);
    // segunda vez: no vuelve a avisar (aviso sigue true)
    r = registrarResultado(r, { ok: false, necesitaPersona: true }, AHORA);
    expect(r.pausada).toBe(true);
    expect(r.aviso).toBe(true);
    expect(r.fallosSeguidos).toBe(2);
  });
  it("tras 3 fallos el aviso no se repite en llamadas sucesivas", () => {
    let r = rutinaValida("cuenta-A", { fallosSeguidos: 2 });
    r = registrarResultado(r, { ok: false }, AHORA); // llega a 3 → pausa + aviso
    expect(r.aviso).toBe(true);
    r = registrarResultado(r, { ok: false }, AHORA); // 4 fallos, ya pausada
    expect(r.aviso).toBe(true);
    expect(r.fallosSeguidos).toBe(4);
  });
  it("éxito tras fallos reinicia el contador y quita la pausa si estaba", () => {
    let r = rutinaValida("cuenta-A", { fallosSeguidos: 3, pausada: true, aviso: true });
    r = registrarResultado(r, { ok: true }, AHORA);
    expect(r.fallosSeguidos).toBe(0);
    expect(r.pausada).toBe(false); // éxito reactiva
    expect(r.aviso).toBe(true); // aviso se queda (histórico)
  });
});
