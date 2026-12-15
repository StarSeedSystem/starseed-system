import { describe, it, expect } from "vitest";
import { crearRutina, puedeActivar, debeEjecutar, registrarResultado, MIN_CADA_MS, type Rutina } from "../rutinas-bot";

describe("rutinas-bot", () => {
  it("crearRutina impone minimo cadaMs = 15 min", () => {
    const res = crearRutina({ id: "r1", bot: "b1", cadaMs: 5000 }, []);
    expect(res).toHaveProperty("problemas");
    
    const ok = crearRutina({ id: "r1", bot: "b1", cadaMs: MIN_CADA_MS }, []);
    expect(ok).not.toHaveProperty("problemas");
    if (!("problemas" in ok)) {
      expect(ok.cadaMs).toBe(MIN_CADA_MS);
    }
  });

  it("puedeActivar impide mas de 20 rutinas activas", () => {
    const rutinas = Array.from({ length: 20 }, (_, i) => ({
      id: `r${i}`,
      bot: "b1",
      cadaMs: MIN_CADA_MS,
      ultimaEjecucion: 0,
      fallosSeguidos: 0,
      pausada: false,
    }));
    expect(puedeActivar(rutinas)).toBe(false);

    const conPausadas = [
      ...rutinas.slice(0, 19),
      { id: "r20", bot: "b1", cadaMs: MIN_CADA_MS, ultimaEjecucion: 0, fallosSeguidos: 0, pausada: true },
    ];
    expect(puedeActivar(conPausadas)).toBe(true);
    
    const nueva = crearRutina({ id: "r21", bot: "b1", cadaMs: MIN_CADA_MS }, rutinas);
    expect(nueva).toHaveProperty("problemas");
  });

  it("debeEjecutar salta si retraso > 15 min", () => {
    const rutina = {
      id: "r1",
      bot: "b1",
      cadaMs: MIN_CADA_MS,
      ultimaEjecucion: 1000,
      fallosSeguidos: 0,
      pausada: false,
    };
    const ahoraPrevisto = 1000 + MIN_CADA_MS;
    expect(debeEjecutar(rutina, ahoraPrevisto)).toBe(true);

    const ahoraTarde = ahoraPrevisto + MIN_CADA_MS + 1000;
    expect(debeEjecutar(rutina, ahoraTarde)).toBe("saltar");
  });

  it("registrarResultado maneja 3 fallos y necesitaPersona con aviso unico", () => {
    let rutina: Rutina = {
      id: "r1",
      bot: "b1",
      cadaMs: MIN_CADA_MS,
      ultimaEjecucion: 0,
      fallosSeguidos: 0,
      pausada: false,
      avisoDado: false,
    };

    const res1 = registrarResultado(rutina, { ok: false }, 1000);
    expect(res1.rutina.fallosSeguidos).toBe(1);
    expect(res1.rutina.pausada).toBe(false);
    expect(res1.aviso).toBeUndefined();
    rutina = res1.rutina;

    const res2 = registrarResultado(rutina, { ok: false }, 2000);
    expect(res2.rutina.fallosSeguidos).toBe(2);
    rutina = res2.rutina;

    const res3 = registrarResultado(rutina, { ok: false }, 3000);
    expect(res3.rutina.fallosSeguidos).toBe(3);
    expect(res3.rutina.pausada).toBe(true);
    expect(res3.aviso).toBeDefined();
    rutina = res3.rutina;

    const res4 = registrarResultado(rutina, { ok: false }, 4000);
    expect(res4.aviso).toBeUndefined(); // aviso unico

    // Exito reinicia fallos
    let rExito: Rutina = {
      id: "r2",
      bot: "b1",
      cadaMs: MIN_CADA_MS,
      ultimaEjecucion: 0,
      fallosSeguidos: 2,
      pausada: false,
      avisoDado: false,
    };
    const resOk = registrarResultado(rExito, { ok: true }, 5000);
    expect(resOk.rutina.fallosSeguidos).toBe(0);
    expect(resOk.rutina.pausada).toBe(false);

    // necesitaPersona pausa de inmediato
    let rPersona: Rutina = {
      id: "r3",
      bot: "b1",
      cadaMs: MIN_CADA_MS,
      ultimaEjecucion: 0,
      fallosSeguidos: 0,
      pausada: false,
      avisoDado: false,
    };
    const resP = registrarResultado(rPersona, { ok: false, necesitaPersona: true }, 6000);
    expect(resP.rutina.pausada).toBe(true);
    expect(resP.aviso).toBeDefined();
  });
});
