import { describe, expect, it } from "vitest";
import {
  ESPERA_DEFECTO_MS,
  ESPERA_MAX_MS,
  crearPregunta,
  estadoActual,
  registro,
  responder,
  type PreguntaPermiso,
} from "../pregunta-permiso";

const AHORA = 1_800_000_000_000;

function preguntaBase(sobre: Partial<PreguntaPermiso> = {}): PreguntaPermiso {
  return crearPregunta({
    id: "preg-1",
    cuenta: "cuenta-A",
    bot: "bot-1",
    accion: "mensaje.enviar",
    ahora: AHORA,
    ...sobre,
  });
}

describe("crearPregunta", () => {
  it("crea una pregunta pendiente con venceEn = ahora + espera por defecto", () => {
    const p = preguntaBase();
    expect(p.estado).toBe("pendiente");
    expect(p.venceEn).toBe(AHORA + ESPERA_DEFECTO_MS);
    expect(p.esperaMs).toBe(ESPERA_DEFECTO_MS);
    expect(p.creadoEn).toBe(AHORA);
  });

  it("respeta esperaMs personalizada y la acota a ESPERA_MAX_MS", () => {
    const p1 = crearPregunta({ id: "p1", cuenta: "c", bot: "b", accion: "a", ahora: AHORA, esperaMs: 50_000 });
    expect(p1.esperaMs).toBe(50_000);
    expect(p1.venceEn).toBe(AHORA + 50_000);

    const p2 = crearPregunta({ id: "p2", cuenta: "c", bot: "b", accion: "a", ahora: AHORA, esperaMs: 200_000 });
    expect(p2.esperaMs).toBe(ESPERA_MAX_MS);
    expect(p2.venceEn).toBe(AHORA + ESPERA_MAX_MS);

    const p3 = crearPregunta({ id: "p3", cuenta: "c", bot: "b", accion: "a", ahora: AHORA, esperaMs: -10 });
    expect(p3.esperaMs).toBe(0);
    expect(p3.venceEn).toBe(AHORA);
  });

  it("guarda todos los campos de identificación sin el nombre de la cuenta", () => {
    const p = preguntaBase({ id: "xyz", bot: "mi-bot", accion: "widget.mover" });
    expect(p.id).toBe("xyz");
    expect(p.bot).toBe("mi-bot");
    expect(p.accion).toBe("widget.mover");
  });
});

describe("responder", () => {
  it("solo la misma cuenta puede responder; otra cuenta devuelve la pregunta intacta (mismo objeto)", () => {
    const p = preguntaBase();
    const r = responder(p, { quien: "alex", cuenta: "cuenta-B", decision: "permitir", ahora: AHORA + 1000 });
    expect(r).toBe(p);
    expect(r.estado).toBe("pendiente");
  });

  it("responder 'permitir' antes de vencer cambia el estado a 'permitida'", () => {
    const p = preguntaBase();
    const r = responder(p, { quien: "alex", cuenta: "cuenta-A", decision: "permitir", ahora: AHORA + 1000 });
    expect(r.estado).toBe("permitida");
  });

  it("responder 'denegar' antes de vencer cambia el estado a 'denegada'", () => {
    const p = preguntaBase();
    const r = responder(p, { quien: "alex", cuenta: "cuenta-A", decision: "denegar", ahora: AHORA + 1000 });
    expect(r.estado).toBe("denegada");
  });

  it("responder tras vencer no cambia el estado (se ignora)", () => {
    const p = preguntaBase();
    const r = responder(p, { quien: "alex", cuenta: "cuenta-A", decision: "permitir", ahora: p.venceEn + 1 });
    expect(r.estado).toBe("pendiente");
  });

  it("responder a una pregunta ya resuelta no cambia el estado", () => {
    const p = preguntaBase();
    const permitida = responder(p, { quien: "alex", cuenta: "cuenta-A", decision: "permitir", ahora: AHORA + 1000 });
    const denegada = responder(permitida, { quien: "alex", cuenta: "cuenta-A", decision: "denegar", ahora: AHORA + 2000 });
    expect(denegada.estado).toBe("permitida");
  });

  it("devuelve una NUEVA pregunta (inmutabilidad), no muta la original", () => {
    const p = preguntaBase();
    const r = responder(p, { quien: "alex", cuenta: "cuenta-A", decision: "permitir", ahora: AHORA + 1000 });
    expect(r).not.toBe(p);
    expect(p.estado).toBe("pendiente");
  });
});

describe("estadoActual", () => {
  it("una pregunta pendiente no vencida sigue pendiente", () => {
    const p = preguntaBase();
    const r = estadoActual(p, AHORA + 10_000);
    expect(r.estado).toBe("pendiente");
  });

  it("una pregunta pendiente vencida pasa a 'denegada' (nunca 'permitida' por silencio)", () => {
    const p = preguntaBase();
    const r = estadoActual(p, p.venceEn);
    expect(r.estado).toBe("denegada");
    const r2 = estadoActual(p, p.venceEn + 1);
    expect(r2.estado).toBe("denegada");
  });

  it("una pregunta ya 'permitida' o 'denegada' no cambia", () => {
    const permitida = responder(preguntaBase(), { quien: "a", cuenta: "cuenta-A", decision: "permitir", ahora: AHORA + 1000 });
    expect(estadoActual(permitida, permitida.venceEn + 1000).estado).toBe("permitida");

    const denegada = responder(preguntaBase(), { quien: "a", cuenta: "cuenta-A", decision: "denegar", ahora: AHORA + 1000 });
    expect(estadoActual(denegada, denegada.venceEn + 1000).estado).toBe("denegada");
  });

  it("devuelve una NUEVA pregunta si cambia el estado, la misma si no", () => {
    const p = preguntaBase();
    const r1 = estadoActual(p, AHORA + 10_000);
    expect(r1).toBe(p);

    const r2 = estadoActual(p, p.venceEn + 1);
    expect(r2).not.toBe(p);
    expect(r2.estado).toBe("denegada");
  });
});

describe("registro", () => {
  it("devuelve una línea sin datos personales (sin nombre de cuenta)", () => {
    const p = preguntaBase({ id: "preg-42", bot: "bot-xyz", accion: "publicacion.borrador" });
    const r = registro(p);
    expect(r).toEqual({
      id: "preg-42",
      bot: "bot-xyz",
      accion: "publicacion.borrador",
      estado: "pendiente",
      esperaMs: ESPERA_DEFECTO_MS,
    });
    expect("cuenta" in r).toBe(false);
  });

  it("refleja el estado actual (incluyendo 'denegada' por caducidad)", () => {
    const p = preguntaBase();
    const r1 = registro(p);
    expect(r1.estado).toBe("pendiente");

    const pVencida = estadoActual(p, p.venceEn + 1);
    const r2 = registro(pVencida);
    expect(r2.estado).toBe("denegada");
  });

  it("incluye esperaMs real (acotada si se pasó)", () => {
    const p1 = crearPregunta({ id: "p1", cuenta: "c", bot: "b", accion: "a", ahora: AHORA, esperaMs: 50_000 });
    expect(registro(p1).esperaMs).toBe(50_000);

    const p2 = crearPregunta({ id: "p2", cuenta: "c", bot: "b", accion: "a", ahora: AHORA, esperaMs: 200_000 });
    expect(registro(p2).esperaMs).toBe(ESPERA_MAX_MS);
  });
});