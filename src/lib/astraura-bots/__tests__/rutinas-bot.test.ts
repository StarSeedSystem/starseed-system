// Pruebas de las rutinas programadas de bots con límites y pausa (BKL1214).
import { describe, expect, it } from "vitest";
import type { Bot } from "../tipos";
import {
  MAX_RUTINAS_ACTIVAS,
  MIN_CADA_MS,
  UMBRAL_SALTAR_MS,
  crearRutina,
  debeEjecutar,
  registrarResultado,
  type ResultadoRutina,
  type Rutina,
} from "../rutinas-bot";

const AHORA = 1_800_000_000_000;
const bot = (cuentaId = "cuenta-A"): Pick<Bot, "id" | "dueno"> => ({
  id: "bot-1",
  dueno: { tipo: "perfil" as const, id: "perfil-1", cuentaId },
});

function sin<T>(r: T | { problemas: string[] }): T {
  if ("problemas" in r) throw new Error(r.problemas.join(" "));
  return r;
}

describe("crearRutina", () => {
  it("impone el mínimo de 15 min (900000 ms)", () => {
    const r = crearRutina("r1", bot(), MIN_CADA_MS);
    expect("problemas" in r).toBe(false);
    expect(r.cadaMs).toBe(MIN_CADA_MS);
  });
  it("rechaza intervalos por debajo del mínimo", () => {
    const r = crearRutina("r1", bot(), MIN_CADA_MS - 1);
    expect("problemas" in r && r.problemas.join(" ")).toMatch(/mínimo/);
  });
  it("rechaza id vacío", () => {
    const r = crearRutina("  ", bot(), MIN_CADA_MS);
    expect("problemas" in r && r.problemas.join(" ")).toMatch(/id/);
  });
  it("inicializa campos correctamente", () => {
    const r = sin(crearRutina("r1", bot(), MIN_CADA_MS));
    expect(r).toMatchObject({
      id: "r1",
      cadaMs: MIN_CADA_MS,
      ultimaEjecucion: null,
      fallosSeguidos: 0,
      pausada: false,
      aviso: false,
    });
  });
});

describe("puedeActivar", () => {
  it("permite hasta 20 rutinas activas por cuenta", () => {
    const rutinas: Rutina[] = Array.from({ length: 20 }, (_, i) =>
      sin(crearRutina(`r${i}`, bot(), MIN_CADA_MS)),
    );
    expect(puedeActivar(rutinas, "cuenta-A")).toBe(true);
  });
  it("rechaza la rutina 21 para la misma cuenta", () => {
    const rutinas: Rutina[] = Array.from({ length: 21 }, (_, i) =>
      sin(crearRutina(`r${i}`, bot(), MIN_CADA_MS)),
    );
    expect(puedeActivar(rutinas, "cuenta-A")).toBe(false);
  });
  it("cuenta por separado rutinas de otras cuentas", () => {
    const rutinas: Rutina[] = [
      ...Array.from({ length: 20 }, (_, i) => sin(crearRutina(`r${i}`, bot("cuenta-A"), MIN_CADA_MS))),
      sin(crearRutina("r-otra", bot("cuenta-B"), MIN_CADA_MS)),
    ];
    expect(puedeActivar(rutinas, "cuenta-B")).toBe(true);
  });
  it("no cuenta las rutinas pausadas", () => {
    const activas = Array.from({ length: 20 }, (_, i) =>
      sin(crearRutina(`r${i}`, bot(), MIN_CADA_MS)),
    );
    const pausada = { ...sin(crearRutina("rp", bot(), MIN_CADA_MS)), pausada: true };
    expect(puedeActivar([...activas, pausada], "cuenta-A")).toBe(true);
  });
});

describe("debeEjecutar", () => {
  it("devuelve true en la primera ejecución (ultimaEjecucion null)", () => {
    const r = sin(crearRutina("r1", bot(), MIN_CADA_MS));
    expect(debeEjecutar(r, AHORA)).toBe(true);
  });
  it("devuelve false si la rutina está pausada", () => {
    const r = { ...sin(crearRutina("r1", bot(), MIN_CADA_MS)), pausada: true };
    expect(debeEjecutar(r, AHORA)).toBe(false);
  });
  it("devuelve true cuando ha pasado el intervalo", () => {
    const r = { ...sin(crearRutina("r1", bot(), MIN_CADA_MS)), ultimaEjecucion: AHORA - MIN_CADA_MS };
    expect(debeEjecutar(r, AHORA)).toBe(true);
  });
  it("devuelve false cuando no ha pasado el intervalo", () => {
    const r = { ...sin(crearRutina("r1", bot(), MIN_CADA_MS)), ultimaEjecucion: AHORA - 1000 };
    expect(debeEjecutar(r, AHORA)).toBe(false);
  });
  it("devuelve 'saltar' si el retraso supera 15 min sobre la hora prevista", () => {
    const r = { ...sin(crearRutina("r1", bot(), MIN_CADA_MS)), ultimaEjecucion: AHORA - MIN_CADA_MS - UMBRAL_SALTAR_MS - 1000 };
    expect(debeEjecutar(r, AHORA)).toBe("saltar");
  });
  it("NO devuelve 'saltar' si el retraso es exactamente 15 min (umbral no estricto)", () => {
    const r = { ...sin(crearRutina("r1", bot(), MIN_CADA_MS)), ultimaEjecucion: AHORA - MIN_CADA_MS - UMBRAL_SALTAR_MS };
    expect(debeEjecutar(r, AHORA)).toBe(true);
  });
});

describe("registrarResultado", () => {
  const baseRutina = sin(crearRutina("r1", bot(), MIN_CADA_MS));

  it("éxito pone fallosSeguidos en 0 y actualiza ultimaEjecucion", () => {
    const r = registrarResultado(baseRutina, { ok: true }, AHORA);
    expect(r.fallosSeguidos).toBe(0);
    expect(r.ultimaEjecucion).toBe(AHORA);
    expect(r.pausada).toBe(false);
  });
  it("fallo incrementa fallosSeguidos y NO actualiza ultimaEjecucion", () => {
    const r = registrarResultado(baseRutina, { ok: false }, AHORA);
    expect(r.fallosSeguidos).toBe(1);
    expect(r.ultimaEjecucion).toBeNull();
    expect(r.pausada).toBe(false);
  });
  it("3 fallos seguidos pausan la rutina y ponen aviso = true", () => {
    let r = baseRutina;
    for (let i = 0; i < 3; i++) r = registrarResultado(r, { ok: false }, AHORA + i * 1000);
    expect(r.fallosSeguidos).toBe(3);
    expect(r.pausada).toBe(true);
    expect(r.aviso).toBe(true);
  });
  it("necesitaPersona pausa de inmediato y pone aviso = true", () => {
    const r = registrarResultado(baseRutina, { ok: false, necesitaPersona: true }, AHORA);
    expect(r.pausada).toBe(true);
    expect(r.aviso).toBe(true);
    expect(r.fallosSeguidos).toBe(1);
  });
  it("aviso solo la primera vez: llamadas repetidas no lo cambian", () => {
    let r = baseRutina;
    for (let i = 0; i < 3; i++) r = registrarResultado(r, { ok: false }, AHORA + i * 1000);
    const avisoPrimero = r.aviso;
    r = registrarResultado(r, { ok: false }, AHORA + 4000);
    expect(r.aviso).toBe(avisoPrimero);
    expect(r.aviso).toBe(true);
  });
  it("éxito tras fallos reinicia el contador y no pausa", () => {
    let r = baseRutina;
    r = registrarResultado(r, { ok: false }, AHORA);
    r = registrarResultado(r, { ok: false }, AHORA + 1000);
    r = registrarResultado(r, { ok: true }, AHORA + 2000);
    expect(r.fallosSeguidos).toBe(0);
    expect(r.pausada).toBe(false);
    expect(r.ultimaEjecucion).toBe(AHORA + 2000);
  });
  it("si ya está pausada, no cambia nada", () => {
    const pausada = { ...baseRutina, pausada: true, aviso: true };
    const r = registrarResultado(pausada, { ok: true }, AHORA);
    expect(r).toEqual(pausada);
  });
});
