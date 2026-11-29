import { describe, expect, it, beforeEach, vi } from "vitest";
import {
  iniciarGestoSeleccion,
  terminarGestoSeleccion,
  limpiarGestosSeleccion,
  hayGestoActivo,
} from "../gestos-seleccion";

describe("gestos-seleccion", () => {
  beforeEach(() => {
    limpiarGestosSeleccion();
    vi.useFakeTimers();
  });

  it("inicia y termina un gesto de ventana", () => {
    expect(hayGestoActivo()).toBe(false);
    iniciarGestoSeleccion("ventana");
    expect(hayGestoActivo()).toBe(true);
    terminarGestoSeleccion("ventana");
    expect(hayGestoActivo()).toBe(false);
  });

  it("inicia y termina un gesto de mosaico", () => {
    expect(hayGestoActivo()).toBe(false);
    iniciarGestoSeleccion("mosaico");
    expect(hayGestoActivo()).toBe(true);
    terminarGestoSeleccion("mosaico");
    expect(hayGestoActivo()).toBe(false);
  });

  it("mantiene ss-gesto si hay múltiples orígenes activos", () => {
    iniciarGestoSeleccion("ventana");
    iniciarGestoSeleccion("mosaico");
    expect(hayGestoActivo()).toBe(true);
    terminarGestoSeleccion("ventana");
    expect(hayGestoActivo()).toBe(true); // mosaico sigue activo
    terminarGestoSeleccion("mosaico");
    expect(hayGestoActivo()).toBe(false);
  });

  it("limpiarGestosSeleccion restablece todos los contadores", () => {
    iniciarGestoSeleccion("ventana");
    iniciarGestoSeleccion("mosaico");
    iniciarGestoSeleccion("otro");
    expect(hayGestoActivo()).toBe(true);
    limpiarGestosSeleccion();
    expect(hayGestoActivo()).toBe(false);
  });

  it("terminarGestoSeleccion no baja de cero", () => {
    terminarGestoSeleccion("ventana"); // sin haber iniciado
    expect(hayGestoActivo()).toBe(false);
    iniciarGestoSeleccion("ventana");
    terminarGestoSeleccion("ventana");
    terminarGestoSeleccion("ventana"); // llamada extra
    expect(hayGestoActivo()).toBe(false);
  });
});