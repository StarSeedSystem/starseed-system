/**
 * FON1129 · La bienvenida le REAPARECIÓ a una cuenta que ya la había completado al abrir la app con la
 * nube en pausa. Regla: se muestra SOLO si se SABE que no está completada; desconocido ≠ cuenta nueva.
 */
import { describe, expect, it } from "vitest";
import { debeAbrirseSola, finalizadaEnEsteAparato, recordarFinalizacionLocal, CLAVE_FINALIZADA_LOCAL } from "@/lib/onboarding/cerrar-bienvenida";

const almacen = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) }; };
const sinEmpezar = { completed: false, skipped: false };

describe("¿se abre sola la bienvenida? (nube desconocida)", () => {
  it("nube en pausa / sin respuesta y sin marca local: NO se muestra hasta saberlo", () => {
    for (const tienePerfil of [true, false, null]) for (const rito of [true, false])
      expect(debeAbrirseSola({ tienePerfil, estado: null, ritoEnBienvenida: rito })).toBe(false);
    expect(debeAbrirseSola({ tienePerfil: false, estado: undefined, ritoEnBienvenida: true })).toBe(false);
  });

  it("perfil ilegible + estado sabido sin empezar: solo si el rito de esta pestaña está en bienvenida", () => {
    expect(debeAbrirseSola({ tienePerfil: null, estado: sinEmpezar, ritoEnBienvenida: false })).toBe(false);
    expect(debeAbrirseSola({ tienePerfil: null, estado: sinEmpezar, ritoEnBienvenida: true })).toBe(true);
  });

  it("la marca local de COMPLETADA manda aunque la nube no conteste o diga lo contrario", () => {
    expect(debeAbrirseSola({ tienePerfil: false, estado: null, ritoEnBienvenida: true, completadaLocal: true })).toBe(false);
    expect(debeAbrirseSola({ tienePerfil: false, estado: sinEmpezar, ritoEnBienvenida: true, completadaLocal: true })).toBe(false);
  });

  it("una cuenta que SE SABE nueva sigue viéndola; completada o pospuesta en la nube, no", () => {
    expect(debeAbrirseSola({ tienePerfil: false, estado: sinEmpezar, ritoEnBienvenida: false })).toBe(true);
    expect(debeAbrirseSola({ tienePerfil: false, estado: { completed: true, skipped: false }, ritoEnBienvenida: true })).toBe(false);
    expect(debeAbrirseSola({ tienePerfil: true, estado: { completed: false, skipped: true }, ritoEnBienvenida: true })).toBe(false);
  });
});

describe("marca local de bienvenida completada, por cuenta", () => {
  it("se guarda por cuenta y otra cuenta del mismo aparato no la hereda", () => {
    const a = almacen();
    expect(finalizadaEnEsteAparato("u1", a)).toBe(false);
    recordarFinalizacionLocal("u1", a, new Date("2026-11-29T10:00:00Z"));
    expect(finalizadaEnEsteAparato("u1", a)).toBe(true);
    expect(finalizadaEnEsteAparato("u2", a)).toBe(false);
    expect(JSON.parse(a.getItem(CLAVE_FINALIZADA_LOCAL)!)).toEqual({ u1: "2026-11-29T10:00:00.000Z" });
  });

  it("sin cuenta, sin almacén, con JSON roto o con almacén que lanza: no falla y no inventa", () => {
    expect(finalizadaEnEsteAparato(null, almacen())).toBe(false);
    expect(finalizadaEnEsteAparato("u1", null)).toBe(false);
    const roto = { getItem: () => "{no json", setItem: () => {} };
    expect(finalizadaEnEsteAparato("u1", roto)).toBe(false);
    expect(() => recordarFinalizacionLocal("u1", { getItem: () => { throw new Error("x"); }, setItem: () => { throw new Error("x"); } })).not.toThrow();
    expect(() => recordarFinalizacionLocal(null, almacen())).not.toThrow();
  });
});
