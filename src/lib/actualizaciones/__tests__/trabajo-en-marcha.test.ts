import { describe, expect, it } from "vitest";
import { hayTrabajoEnMarcha, marcarTrabajo, terminarTrabajo, TOPE_TRABAJO_MS } from "../trabajo-en-marcha";

describe("PSP0102A · trabajos que un cambio de versión cortaría", () => {
  it("cuenta mientras se renueva y deja de contar al terminar o si nadie lo renueva", () => {
    marcarTrabajo("a", 1000, 0);
    expect(hayTrabajoEnMarcha(999)).toBe(true);
    expect(hayTrabajoEnMarcha(1000)).toBe(false);
    marcarTrabajo("a", 1000, 1500);
    expect(hayTrabajoEnMarcha(2000)).toBe(true);
    terminarTrabajo("a");
    expect(hayTrabajoEnMarcha(2000)).toBe(false);
  });
  it("un trabajo que no acaba nunca no frena las versiones para siempre", () => {
    for (let t = 0; t <= TOPE_TRABAJO_MS + 5000; t += 1000) marcarTrabajo("b", 5000, t);
    expect(hayTrabajoEnMarcha(TOPE_TRABAJO_MS - 1)).toBe(true);
    expect(hayTrabajoEnMarcha(TOPE_TRABAJO_MS + 1)).toBe(false);
    terminarTrabajo("b");
  });
  it("con dos a la vez, acabar uno no suelta el otro", () => {
    marcarTrabajo("c", 1000, 0);
    marcarTrabajo("d", 1000, 0);
    terminarTrabajo("c");
    expect(hayTrabajoEnMarcha(500)).toBe(true);
    terminarTrabajo("d");
  });
});
