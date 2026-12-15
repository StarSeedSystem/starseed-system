// Pruebas de las rutinas programadas de bots con límites y pausa (BKL1214).
import { describe, expect, it } from "vitest";
import type { Bot } from "../tipos";
import { crearRutina, debeEjecutar, puedeActivar, registrarResultado, type Rutina } from "../rutinas-bot";

const MIN_CADA_MS = 15 * 60 * 1000;
const MAX_RUTINAS_ACTIVAS = 20;
const MARGEN_SALTO_MS = 15 * 60 * 1000;
const MAX_FALLOS_SEGUIDOS = 3;

const AHORA = 1_800_000_000_000;
const bot = (o: Partial<Pick<Bot, "id" | "dueno">> = {}): Pick<Bot, "id" | "dueno"> => ({
  id: "bot-1",
  dueno: { tipo: "perfil", id: "perfil-1", cuentaId: "cuenta-A" },
  ...o,
});

const rutinaBase = (o: Partial<Rutina> = {}): Rutina => ({
  id: "rutina-1",
  bot: bot(),
  cadaMs: MIN_CADA_MS,
  ultimaEjecucion: AHORA,
  fallosSeguidos: 0,
  pausada: false,
  avisoEmitido: false,
  ...o,
});

describe("crearRutina", () => {
  it("impone mínimo de 15 min en cadaMs", () => {
    const r = crearRutina({ id: "r1", bot: bot(), cadaMs: MIN_CADA_MS - 1, ahora: AHORA });
    expect("problemas" in r && r.problemas.join(" ")).toMatch(/15 min/);
    const ok = crearRutina({ id: "r1", bot: bot(), cadaMs: MIN_CADA_MS, ahora: AHORA });
    expect("problemas" in ok).toBe(false);
    if (!("problemas" in ok)) expect(ok.rutina.cadaMs).toBe(MIN_CADA_MS);
  });
  it("rechaza id vacío y bot sin id", () => {
    expect("problemas" in crearRutina({ id: "", bot: bot(), cadaMs: MIN_CADA_MS, ahora: AHORA })).toBe(true);
    expect("problemas" in crearRutina({ id: "r1", bot: { id: "", dueno: bot().dueno }, cadaMs: MIN_CADA_MS, ahora: AHORA })).toBe(true);
  });
  it("inicializa contadores a cero y avisoEmitido en false", () => {
    const resultado = crearRutina({ id: "r1", bot: bot(), cadaMs: MIN_CADA_MS, ahora: AHORA });
    expect("problemas" in resultado).toBe(false);
    if (!("problemas" in resultado)) {
      expect(resultado.rutina).toMatchObject({
        fallosSeguidos: 0,
        pausada: false,
        avisoEmitido: false,
        ultimaEjecucion: AHORA,
      });
    }
  });
});

describe("puedeActivar", () => {
  it("permite hasta 20 rutinas activas por cuenta", () => {
    const rutinas = Array.from({ length: 20 }, (_, i) => rutinaBase({ id: `r${i}` }));
    expect(puedeActivar(rutinas, "cuenta-A")).toBe(true);
    const unaMas = [...rutinas, rutinaBase({ id: "r20" })];
    expect(puedeActivar(unaMas, "cuenta-A")).toBe(false);
  });
  it("cuenta solo rutinas no pausadas de la misma cuenta", () => {
    const activas = Array.from({ length: 20 }, (_, i) => rutinaBase({ id: `r${i}` }));
    const pausada = rutinaBase({ id: "rp", pausada: true });
    const otraCuenta = rutinaBase({ id: "ro", bot: bot({ dueno: { tipo: "perfil", id: "p2", cuentaId: "cuenta-B" } }) });
    expect(puedeActivar([...activas, pausada], "cuenta-A")).toBe(true);
    expect(puedeActivar([...activas, otraCuenta], "cuenta-A")).toBe(true);
  });
});

describe("debeEjecutar", () => {
  it("devuelve false si la rutina está pausada", () => {
    expect(debeEjecutar(rutinaBase({ pausada: true }), AHORA + MIN_CADA_MS * 2)).toBe(false);
  });
  it("devuelve false si aún no pasó el intervalo", () => {
    expect(debeEjecutar(rutinaBase(), AHORA + MIN_CADA_MS - 1)).toBe(false);
  });
  it("devuelve true cuando pasó el intervalo exacto", () => {
    expect(debeEjecutar(rutinaBase(), AHORA + MIN_CADA_MS)).toBe(true);
  });
  it("devuelve 'saltar' si el retraso supera 15 min sobre la hora prevista", () => {
    const r = rutinaBase({ cadaMs: MIN_CADA_MS });
    expect(debeEjecutar(r, AHORA + MIN_CADA_MS + MARGEN_SALTO_MS - 1)).toBe(true);
    expect(debeEjecutar(r, AHORA + MIN_CADA_MS + MARGEN_SALTO_MS)).toBe(true);
    expect(debeEjecutar(r, AHORA + MIN_CADA_MS + MARGEN_SALTO_MS + 1)).toBe("saltar");
  });
  it("con intervalo mayor, el salto se calcula sobre esa hora prevista", () => {
    const cada = 60 * 60 * 1000; // 1 h
    const r = rutinaBase({ cadaMs: cada });
    const prevista = AHORA + cada;
    expect(debeEjecutar(r, prevista + MARGEN_SALTO_MS)).toBe(true);
    expect(debeEjecutar(r, prevista + MARGEN_SALTO_MS + 1)).toBe("saltar");
  });
});

describe("registrarResultado", () => {
  it("éxito reinicia fallosSeguidos a 0", () => {
    const r = rutinaBase({ fallosSeguidos: 2 });
    const { rutina } = registrarResultado(r, { ok: true }, AHORA);
    expect(rutina.fallosSeguidos).toBe(0);
    expect(rutina.pausada).toBe(false);
  });
  it("fallo incrementa fallosSeguidos", () => {
    const { rutina } = registrarResultado(rutinaBase(), { ok: false }, AHORA);
    expect(rutina.fallosSeguidos).toBe(1);
  });
  it("3 fallos seguidos pausan la rutina y emiten un solo aviso", () => {
    let r = rutinaBase();
    r = registrarResultado(r, { ok: false }, AHORA).rutina;
    r = registrarResultado(r, { ok: false }, AHORA).rutina;
    const tercerFallo = registrarResultado(r, { ok: false }, AHORA);
    expect(tercerFallo.rutina.pausada).toBe(true);
    expect(tercerFallo.rutina.fallosSeguidos).toBe(3);
    expect(tercerFallo.aviso).toMatch(/pausada tras 3 fallos/);
    // llamadas repetidas no emiten otro aviso
    const cuarto = registrarResultado(tercerFallo.rutina, { ok: false }, AHORA);
    expect(cuarto.aviso).toBeUndefined();
  });
  it("necesitaPersona pausa de inmediato y emite aviso", () => {
    const { rutina, aviso } = registrarResultado(rutinaBase(), { ok: false, necesitaPersona: true }, AHORA);
    expect(rutina.pausada).toBe(true);
    expect(rutina.fallosSeguidos).toBe(1);
    expect(aviso).toMatch(/necesita a la persona/);
    // sin repetir aviso
    expect(registrarResultado(rutina, { ok: false, necesitaPersona: true }, AHORA).aviso).toBeUndefined();
  });
  it("un éxito tras fallos reinicia el contador y no pausa", () => {
    let r = rutinaBase({ fallosSeguidos: 2 });
    r = registrarResultado(r, { ok: false }, AHORA).rutina; // 3 fallos → pausa
    expect(r.pausada).toBe(true);
    // pero si en vez del 3.er fallo hay un éxito:
    r = rutinaBase({ fallosSeguidos: 2 });
    r = registrarResultado(r, { ok: true }, AHORA).rutina;
    expect(r.fallosSeguidos).toBe(0);
    expect(r.pausada).toBe(false);
  });
  it("actualiza ultimaEjecucion en cada registro", () => {
    const nuevoAhora = AHORA + 1000;
    const { rutina } = registrarResultado(rutinaBase(), { ok: true }, nuevoAhora);
    expect(rutina.ultimaEjecucion).toBe(nuevoAhora);
  });
});
