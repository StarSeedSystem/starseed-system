import { describe, it, expect } from "vitest";
import {
  crearRutina,
  puedeActivar,
  debeEjecutar,
  registrarResultado,
  MIN_MS,
  Rutina,
} from "../rutinas-bot";

describe("rutinas-bot", () => {
  it("impone un mínimo de 15 min en cadaMs", () => {
    const rutina = crearRutina("r1", "bot1", 5 * 60 * 1000);
    expect(rutina.cadaMs).toBe(MIN_MS);
  });

  it("permite activar rutinas si hay menos de 20 activas", () => {
    const rutinas: Rutina[] = [];
    for (let i = 0; i < 19; i++) {
      rutinas.push(crearRutina(`r${i}`, "bot", MIN_MS));
    }
    expect(puedeActivar(rutinas)).toBe(true);

    rutinas.push(crearRutina("r20", "bot", MIN_MS));
    expect(puedeActivar(rutinas)).toBe(false);
  });

  it("decide si ejecutar, esperar o saltar según el tiempo y retraso", () => {
    const ahora = 1000000;
    const rutina = crearRutina("r1", "bot1", MIN_MS);
    rutina.ultimaEjecucion = ahora - MIN_MS;

    // Justo a tiempo
    expect(debeEjecutar(rutina, ahora)).toBe("ejecutar");

    // Aún no toca
    expect(debeEjecutar(rutina, ahora - 1000)).toBe("esperar");

    // Demasiado retraso (> 15 min de retraso sobre la hora prevista)
    // Hora prevista = ultimaEjecucion + cadaMs = (ahora - MIN_MS) + MIN_MS = ahora.
    // Si ahora es 1000000, la hora prevista era 1000000.
    // Retraso = ahoraReal - horaPrevista > 15 min.
    const ahoraRetrasado = ahora + (16 * 60 * 1000);
    expect(debeEjecutar(rutina, ahoraRetrasado)).toBe("saltar");
  });

  it("pausa tras 3 fallos seguidos y da un único aviso", () => {
    let rutina = crearRutina("r1", "bot1", MIN_MS);

    const res1 = registrarResultado(rutina, { ok: false, necesitaPersona: false }, 1000);
    rutina = res1.rutina;
    expect(rutina.pausada).toBe(false);
    expect(res1.aviso).toBeNull();

    const res2 = registrarResultado(rutina, { ok: false, necesitaPersona: false }, 2000);
    rutina = res2.rutina;
    expect(rutina.pausada).toBe(false);
    expect(res2.aviso).toBeNull();

    const res3 = registrarResultado(rutina, { ok: false, necesitaPersona: false }, 3000);
    rutina = res3.rutina;
    expect(rutina.pausada).toBe(true);
    expect(res3.aviso).not.toBeNull();

    // Llamadas repetidas no dan nuevo aviso
    const res4 = registrarResultado(rutina, { ok: false, necesitaPersona: false }, 4000);
    expect(res4.aviso).toBeNull();
  });

  it("pausa de inmediato si necesitaPersona y reinicia fallos con éxito", () => {
    let rutina = crearRutina("r1", "bot1", MIN_MS);
    rutina.fallosSeguidos = 2;

    const resPersona = registrarResultado(rutina, { ok: false, necesitaPersona: true }, 1000);
    expect(resPersona.rutina.pausada).toBe(true);
    expect(resPersona.aviso).not.toBeNull();

    let rutinaOk = crearRutina("r2", "bot2", MIN_MS);
    rutinaOk.fallosSeguidos = 2;
    const resOk = registrarResultado(rutinaOk, { ok: true, necesitaPersona: false }, 1000);
    expect(resOk.rutina.fallosSeguidos).toBe(0);
    expect(resOk.rutina.pausada).toBe(false);
  });
});
