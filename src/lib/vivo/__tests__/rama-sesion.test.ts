import { describe, it, expect } from "vitest";
import {
  ramificar,
  esRamaDe,
  puedeRamificar,
  nombreDeCopia,
  type SesionBase,
} from "../rama-sesion";

const base = (): SesionBase => ({
  id: "s1",
  nombre: "Pizarra",
  anfitrion: "ana",
  miembros: ["ana", "beto", "caro"],
  contenido: { trazos: [{ x: 1 }] },
  version: 7,
});

describe("ramificar", () => {
  it("copia profunda: tocar la rama no cambia el original", () => {
    const s = base();
    const r = ramificar(s, "s2", "beto", "mismos-miembros");
    (r.contenido as { trazos: { x: number }[] }).trazos.push({ x: 2 });
    expect((s.contenido as { trazos: unknown[] }).trazos).toHaveLength(1);
    expect(s.miembros).toEqual(["ana", "beto", "caro"]);
  });

  it("solo-yo deja un miembro y quien es anfitrión", () => {
    const r = ramificar(base(), "s2", "beto", "solo-yo");
    expect(r.miembros).toEqual(["beto"]);
    expect(r.anfitrion).toBe("beto");
    expect(r.version).toBe(1);
    expect(r.nombre).toBe("Pizarra (copia)");
  });

  it("mismos-miembros pone a quien primero, sin duplicados", () => {
    const r = ramificar(base(), "s2", "beto", "mismos-miembros");
    expect(r.miembros).toEqual(["beto", "ana", "caro"]);
  });

  it("ramaDe apunta al original y su versión", () => {
    const s = base();
    const r = ramificar(s, "s2", "ana", "solo-yo");
    expect(r.ramaDe).toEqual({ sesionId: "s1", versionOrigen: 7 });
    expect(esRamaDe(r, s)).toBe(true);
    expect(esRamaDe(s, r)).toBe(false);
  });

  it("lanza si el contenido no se puede copiar", () => {
    const s = { ...base(), contenido: () => 1 };
    expect(() => ramificar(s, "s2", "ana", "solo-yo")).toThrow(
      "Contenido no copiable",
    );
  });
});

describe("puedeRamificar", () => {
  it("miembro con lectura puede", () => {
    expect(
      puedeRamificar(base(), "ana", { lectura: true, copiar: false }).ok,
    ).toBe(true);
  });
  it("no miembro con permiso de copiar puede", () => {
    expect(
      puedeRamificar(base(), "zoe", { lectura: true, copiar: true }).ok,
    ).toBe(true);
  });
  it("sin lectura devuelve el motivo", () => {
    expect(
      puedeRamificar(base(), "ana", { lectura: false, copiar: true }),
    ).toEqual({ ok: false, motivo: "No tienes acceso a esta sesión." });
  });
  it("ajeno sin permiso de copiar no puede", () => {
    const r = puedeRamificar(base(), "zoe", { lectura: true, copiar: false });
    expect(r.ok).toBe(false);
    expect(r.motivo).toBeTruthy();
  });
});

describe("nombreDeCopia", () => {
  it("incrementa el número", () => {
    expect(nombreDeCopia("X", [])).toBe("X (copia)");
    expect(nombreDeCopia("X", ["X (copia)"])).toBe("X (copia 2)");
    expect(nombreDeCopia("X", ["X (copia)", "X (copia 2)"])).toBe("X (copia 3)");
  });
});
