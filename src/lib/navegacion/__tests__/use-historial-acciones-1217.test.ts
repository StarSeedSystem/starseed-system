import { describe, it, expect, beforeEach, vi } from "vitest";
import { act } from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { useHistorialAcciones } from "../use-historial-acciones";

describe("useHistorialAcciones - hook que conecta router y eventos de ventana", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // Limpiar event listeners
    window.removeEventListener("starseed:accion", () => {});
  });

  it("inicializa el historial y expone funciones", () => {
    const { result } = renderHook(() => useHistorialAcciones());

    expect(result.current.historial).toBeDefined();
    expect(typeof result.current.atras).toBe("function");
    expect(typeof result.current.deshacer).toBe("function");
    expect(typeof result.current.rehacer).toBe("function");
    expect(typeof result.current.registrar).toBe("function");
    expect(typeof result.current.puedeAtras).toBe("boolean");
    expect(typeof result.current.puedeDeshacer).toBe("boolean");
    expect(typeof result.current.puedeRehacer).toBe("boolean");
  });

  it("registra acción via evento starseed:accion", async () => {
    const { result } = renderHook(() => useHistorialAcciones());

    act(() => {
      window.dispatchEvent(
        new CustomEvent("starseed:accion", {
          detail: {
            tipo: "navegacion",
            etiqueta: "Ir a Perfil",
            estado: { ruta: "/perfil" },
          },
        })
      );
    });

    await waitFor(() => {
      expect(result.current.puedeAtras).toBe(false); // primera entrada
      const estado = result.current.historial.entradas[0]?.accion.estado;
      expect(estado).toEqual({ ruta: "/perfil" });
    });
  });

  it("registra acción reversible via evento con deshacer/rehacer", async () => {
    let valor = 0;
    const { result } = renderHook(() => useHistorialAcciones());

    act(() => {
      window.dispatchEvent(
        new CustomEvent("starseed:accion", {
          detail: {
            tipo: "accion",
            etiqueta: "Incrementar",
            estado: { valor: 1 },
            deshacer: () => { valor = 0; },
            rehacer: () => { valor = 1; },
          },
        })
      );
    });

    await waitFor(() => {
      expect(result.current.puedeDeshacer).toBe(true);
    });

    act(() => {
      result.current.deshacer();
    });

    await waitFor(() => {
      expect(valor).toBe(0);
      expect(result.current.puedeRehacer).toBe(true);
    });
  });

  it("función registrar expone API para registrar programáticamente", async () => {
    const { result } = renderHook(() => useHistorialAcciones());

    act(() => {
      result.current.registrar({
        tipo: "ventana",
        etiqueta: "Abrir modal",
        estado: { modalId: "confirmar", abierta: true },
      });
    });

    await waitFor(() => {
      const estado = result.current.historial.entradas[0]?.accion.estado;
      expect(estado).toEqual({ modalId: "confirmar", abierta: true });
    });
  });

  it("atrás navega al estado anterior", async () => {
    const { result } = renderHook(() => useHistorialAcciones());

    act(() => {
      result.current.registrar({ tipo: "navegacion", etiqueta: "A", estado: { x: 1 } });
      result.current.registrar({ tipo: "navegacion", etiqueta: "B", estado: { x: 2 } });
    });

    await waitFor(() => expect(result.current.puedeAtras).toBe(true));

    let estadoAnterior: Record<string, unknown> | null = null;
    act(() => {
      estadoAnterior = result.current.atras();
    });

    expect(estadoAnterior).toEqual({ x: 1 });
  });
});
