import { describe, it, expect } from "vitest";
import { decidirCompilacion, type CommitMain } from "../decidir-compilacion";

const commit = (
  sha: string,
  fecha: string,
  tocaNativo: boolean,
  ci: CommitMain["ci"],
): CommitMain => ({ sha, fecha, tocaNativo, ci });

describe("decidirCompilacion", () => {
  it("lista vacía: no compila y lo dice sin rodeos", () => {
    const decision = decidirCompilacion([], null);

    expect(decision).toEqual({
      compilar: false,
      sha: null,
      motivo: "sin commits",
    });
  });

  it("sin commits nativos nuevos: no compila", () => {
    const commits = [
      commit("a1", "2026-12-01T10:00:00Z", false, "verde"),
      commit("a2", "2026-12-01T11:00:00Z", false, "verde"),
    ];

    const decision = decidirCompilacion(commits, null);

    expect(decision.compilar).toBe(false);
    expect(decision.sha).toBeNull();
    expect(decision.motivo).toBe("sin arreglos nativos nuevos");
  });

  it("nativo nuevo con la última versión en rojo: no compila", () => {
    const commits = [
      commit("b1", "2026-12-01T10:00:00Z", true, "verde"),
      commit("b2", "2026-12-01T11:00:00Z", false, "rojo"),
    ];

    const decision = decidirCompilacion(commits, null);

    expect(decision.compilar).toBe(false);
    expect(decision.motivo).toBe("la última versión no tiene CI verde");
  });

  it("nativo nuevo con la CI de la última versión pendiente: motivo distinto del rojo", () => {
    const commits = [
      commit("c1", "2026-12-01T10:00:00Z", true, "verde"),
      commit("c2", "2026-12-01T11:00:00Z", false, "pendiente"),
    ];

    const decision = decidirCompilacion(commits, null);

    expect(decision.compilar).toBe(false);
    expect(decision.motivo).toBe("la CI de la última versión está pendiente");
    expect(decision.motivo).not.toBe("la última versión no tiene CI verde");
  });

  it("nativo intermedio con la última versión en verde: compila el ÚLTIMO, no el intermedio", () => {
    const commits = [
      commit("d1", "2026-12-01T10:00:00Z", true, "verde"),
      commit("d2", "2026-12-01T11:00:00Z", false, "verde"),
    ];

    const decision = decidirCompilacion(commits, null);

    expect(decision.compilar).toBe(true);
    expect(decision.sha).toBe("d2");
  });

  it("ultimoShaCompilado que no aparece en la lista cuenta como null", () => {
    const commits = [commit("e1", "2026-12-01T10:00:00Z", true, "verde")];

    const decision = decidirCompilacion(commits, "sha-desconocido");

    expect(decision.compilar).toBe(true);
    expect(decision.sha).toBe("e1");
  });

  it("entrada desordenada: ordena por fecha y decide sobre la más reciente", () => {
    const commits = [
      commit("f2", "2026-12-01T12:00:00Z", false, "verde"),
      commit("f1", "2026-12-01T10:00:00Z", true, "rojo"),
      commit("f3", "2026-12-01T11:00:00Z", false, "verde"),
    ];

    const decision = decidirCompilacion(commits, null);

    expect(decision.compilar).toBe(true);
    expect(decision.sha).toBe("f2");
  });

  it("no muta la entrada", () => {
    const commits = [
      commit("g2", "2026-12-01T12:00:00Z", false, "verde"),
      commit("g1", "2026-12-01T10:00:00Z", true, "verde"),
    ];
    const copia = [...commits];

    decidirCompilacion(commits, null);

    expect(commits).toEqual(copia);
    expect(commits[0]?.sha).toBe("g2");
  });

  it("todo lo posterior ya está compilado: nada nuevo que compilar", () => {
    const commits = [
      commit("h1", "2026-12-01T10:00:00Z", true, "verde"),
      commit("h2", "2026-12-01T11:00:00Z", true, "verde"),
    ];

    const decision = decidirCompilacion(commits, "h2");

    expect(decision.compilar).toBe(false);
    expect(decision.motivo).toBe("sin arreglos nativos nuevos");
  });
});
